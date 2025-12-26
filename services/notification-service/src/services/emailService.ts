import * as nodemailer from "nodemailer";
import * as fs from "fs";
import * as path from "path";
import config from "../config/config";
import logger, { notificationLogger, providerLogger } from "../utils/logger";
import {
  EmailNotification,
  NotificationResult,
  NotificationStatus,
  EmailProviderResponse,
  NotificationError,
  ProviderError,
} from "../types";

export class EmailService {
  private transporter: nodemailer.Transporter | null = null;
  private isConnected = false;
  private sentEmails = 0;
  private lastReset = Date.now();

  constructor() {
    this.initializeTransporter();
  }

  /**
   * Initialize the email transporter
   */
  private initializeTransporter(): void {
    try {
      this.transporter = nodemailer.createTransport({
        host: config.email.host,
        port: config.email.port,
        secure: config.email.secure,
        auth: {
          user: config.email.auth.user,
          pass: config.email.auth.pass,
        },
        pool: true,
        maxConnections: 5,
        maxMessages: 100,
        rateLimit: config.email.rateLimit.maxEmails,
        rateDelta: 60 * 60 * 1000, // 1 hour in milliseconds
      });

      // Verify connection
      this.transporter.verify((error, success) => {
        if (error) {
          logger.error("Email transporter verification failed", {
            error: error.message,
          });
          this.isConnected = false;
        } else {
          logger.info("Email transporter verified successfully");
          this.isConnected = true;
        }
      });
    } catch (error) {
      logger.error("Failed to initialize email transporter", {
        error: error instanceof Error ? error.message : error,
      });
      this.isConnected = false;
    }
  }

  /**
   * Send an email notification
   */
  public async send(
    notification: EmailNotification,
  ): Promise<NotificationResult> {
    const startTime = Date.now();

    try {
      // Check if email service is enabled
      if (!config.features.emailEnabled) {
        throw new NotificationError(
          "Email service is disabled",
          "SERVICE_DISABLED",
          notification.type,
          false,
        );
      }

      // Check rate limit
      await this.checkRateLimit();

      // Validate notification
      this.validateEmailNotification(notification);

      // Prepare email content
      const mailOptions = await this.prepareMailOptions(notification);

      // Log the attempt
      providerLogger.request("nodemailer", "email", config.email.host, {
        notificationId: notification.id,
        recipient: notification.recipient.email,
      });

      // Send email
      const info = await this.sendMail(mailOptions);

      // Update rate limit counter
      this.sentEmails++;

      // Log success
      const responseTime = Date.now() - startTime;
      providerLogger.response("nodemailer", "email", 200, responseTime, {
        messageId: info.messageId,
      });

      notificationLogger.sent(
        notification.id,
        notification.type,
        notification.recipient.email,
        {
          messageId: info.messageId,
          responseTime,
        },
      );

      return {
        id: notification.id,
        status: NotificationStatus.SENT,
        sentAt: new Date(),
        providerResponse: info,
        attempts: notification.retryCount || 1,
      };
    } catch (error) {
      const responseTime = Date.now() - startTime;
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";

      // Log failure
      providerLogger.error("nodemailer", "email", errorMessage, true, {
        notificationId: notification.id,
        recipient: notification.recipient.email,
      });

      notificationLogger.failed(
        notification.id,
        notification.type,
        notification.recipient.email,
        errorMessage,
        {
          responseTime,
        },
      );

      // Determine if error is retryable
      const retryable = this.isRetryableError(error);

      return {
        id: notification.id,
        status: NotificationStatus.FAILED,
        error: errorMessage,
        attempts: notification.retryCount || 1,
      };
    }
  }

  /**
   * Send email using transporter
   */
  private async sendMail(
    mailOptions: nodemailer.SendMailOptions,
  ): Promise<EmailProviderResponse> {
    if (!this.transporter || !this.isConnected) {
      throw new ProviderError(
        "Email transporter not available",
        "nodemailer",
        "email" as any,
        false,
      );
    }

    try {
      const info = await this.transporter.sendMail(mailOptions);

      return {
        messageId: info.messageId,
        accepted: info.accepted as string[],
        rejected: info.rejected as string[],
        pending: info.pending as string[],
        response: info.response,
      };
    } catch (error) {
      if (error instanceof Error) {
        throw new ProviderError(
          error.message,
          "nodemailer",
          "email" as any,
          this.isRetryableError(error),
        );
      }
      throw error;
    }
  }

  /**
   * Prepare mail options for nodemailer
   */
  private async prepareMailOptions(
    notification: EmailNotification,
  ): Promise<nodemailer.SendMailOptions> {
    const mailOptions: nodemailer.SendMailOptions = {
      from: {
        name: config.email.from.name,
        address: config.email.from.address,
      },
      to: {
        name: notification.recipient.name || "",
        address: notification.recipient.email,
      },
      subject: notification.subject,
      messageId: `<${notification.id}@${config.email.from.address.split("@")[1]}>`,
      headers: {
        "X-Notification-ID": notification.id,
        "X-Priority": this.getPriorityHeader(notification.priority),
      },
    };

    // Add content
    if (notification.html) {
      mailOptions.html = notification.html;
    }

    if (notification.text) {
      mailOptions.text = notification.text;
    } else if (!notification.html) {
      // If no text and no HTML, use content as text
      mailOptions.text = notification.content;
    }

    // If we have a template, process it
    if (notification.templateId && notification.templateData) {
      const processedContent = await this.processTemplate(
        notification.templateId,
        notification.templateData,
      );
      mailOptions.html = processedContent.html;
      mailOptions.text = processedContent.text;
    }

    // Add attachments
    if (notification.attachments && notification.attachments.length > 0) {
      mailOptions.attachments = notification.attachments.map((att) => ({
        filename: att.filename,
        content: att.content,
        contentType: att.contentType,
        encoding: att.encoding as any,
        cid: att.cid,
      }));
    }

    // Add CC and BCC
    if (notification.cc && notification.cc.length > 0) {
      mailOptions.cc = notification.cc;
    }

    if (notification.bcc && notification.bcc.length > 0) {
      mailOptions.bcc = notification.bcc;
    }

    // Add reply-to
    if (notification.replyTo) {
      mailOptions.replyTo = notification.replyTo;
    }

    return mailOptions;
  }

  /**
   * Process email template
   */
  private async processTemplate(
    templateId: string,
    data: Record<string, any>,
  ): Promise<{
    html: string;
    text: string;
  }> {
    try {
      const templatePath = path.join(
        config.email.templates.path,
        `${templateId}.html`,
      );

      if (!fs.existsSync(templatePath)) {
        throw new Error(`Email template not found: ${templateId}`);
      }

      let htmlContent = fs.readFileSync(templatePath, "utf-8");

      // Simple template variable replacement
      // In production, you might want to use a proper template engine like Handlebars
      Object.entries(data).forEach(([key, value]) => {
        const regex = new RegExp(`{{${key}}}`, "g");
        htmlContent = htmlContent.replace(regex, String(value));
      });

      // Generate text version by stripping HTML tags
      const textContent = htmlContent
        .replace(/<style[^>]*>.*?<\/style>/gi, "")
        .replace(/<script[^>]*>.*?<\/script>/gi, "")
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim();

      return {
        html: htmlContent,
        text: textContent,
      };
    } catch (error) {
      logger.error("Template processing failed", {
        templateId,
        error: error instanceof Error ? error.message : error,
      });

      // Fallback to simple content
      return {
        html: data.content || "",
        text: data.content || "",
      };
    }
  }

  /**
   * Validate email notification
   */
  private validateEmailNotification(notification: EmailNotification): void {
    if (!notification.recipient.email) {
      throw new NotificationError(
        "Recipient email is required",
        "INVALID_RECIPIENT",
        notification.type,
        false,
      );
    }

    if (!notification.subject) {
      throw new NotificationError(
        "Email subject is required",
        "INVALID_SUBJECT",
        notification.type,
        false,
      );
    }

    if (
      !notification.content &&
      !notification.html &&
      !notification.templateId
    ) {
      throw new NotificationError(
        "Email content, HTML, or template is required",
        "INVALID_CONTENT",
        notification.type,
        false,
      );
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(notification.recipient.email)) {
      throw new NotificationError(
        "Invalid email format",
        "INVALID_EMAIL_FORMAT",
        notification.type,
        false,
      );
    }
  }

  /**
   * Check rate limit
   */
  private async checkRateLimit(): Promise<void> {
    const now = Date.now();
    const hoursPassed = (now - this.lastReset) / (60 * 60 * 1000);

    // Reset counter if an hour has passed
    if (hoursPassed >= 1) {
      this.sentEmails = 0;
      this.lastReset = now;
    }

    if (this.sentEmails >= config.email.rateLimit.maxEmails) {
      const resetTime = new Date(this.lastReset + 60 * 60 * 1000);

      providerLogger.rateLimit("nodemailer", "email", resetTime);

      throw new NotificationError(
        "Email rate limit exceeded",
        "RATE_LIMIT_EXCEEDED",
        "email" as any,
        true,
        { resetTime },
      );
    }
  }

  /**
   * Get priority header value
   */
  private getPriorityHeader(priority: string): string {
    switch (priority.toLowerCase()) {
      case "urgent":
        return "1 (Highest)";
      case "high":
        return "2 (High)";
      case "normal":
        return "3 (Normal)";
      case "low":
        return "4 (Low)";
      default:
        return "3 (Normal)";
    }
  }

  /**
   * Determine if an error is retryable
   */
  private isRetryableError(error: any): boolean {
    if (error instanceof NotificationError) {
      return error.retryable;
    }

    // Common retryable errors
    const retryableCodes = [
      "ECONNRESET",
      "ETIMEDOUT",
      "ENOTFOUND",
      "ECONNREFUSED",
      "EMSGSIZE",
    ];

    const retryableMessages = [
      "timeout",
      "network",
      "connection",
      "temporary",
      "rate limit",
    ];

    if (error.code && retryableCodes.includes(error.code)) {
      return true;
    }

    if (error.message) {
      const message = error.message.toLowerCase();
      return retryableMessages.some((keyword) => message.includes(keyword));
    }

    return false;
  }

  /**
   * Send batch emails
   */
  public async sendBatch(
    notifications: EmailNotification[],
  ): Promise<NotificationResult[]> {
    const results: NotificationResult[] = [];
    const batchSize = 10; // Process in batches to avoid overwhelming the SMTP server

    for (let i = 0; i < notifications.length; i += batchSize) {
      const batch = notifications.slice(i, i + batchSize);
      const batchPromises = batch.map((notification) =>
        this.send(notification),
      );

      try {
        const batchResults = await Promise.allSettled(batchPromises);

        batchResults.forEach((result, index) => {
          if (result.status === "fulfilled") {
            results.push(result.value);
          } else {
            const notification = batch[index];
            results.push({
              id: notification.id,
              status: NotificationStatus.FAILED,
              error:
                result.reason instanceof Error
                  ? result.reason.message
                  : "Unknown error",
              attempts: notification.retryCount || 1,
            });
          }
        });
      } catch (error) {
        logger.error("Batch email processing failed", {
          batchSize: batch.length,
          error: error instanceof Error ? error.message : error,
        });
      }

      // Add delay between batches to respect rate limits
      if (i + batchSize < notifications.length) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    logger.info("Email batch processing completed", {
      total: notifications.length,
      successful: results.filter((r) => r.status === NotificationStatus.SENT)
        .length,
      failed: results.filter((r) => r.status === NotificationStatus.FAILED)
        .length,
    });

    return results;
  }

  /**
   * Health check for email service
   */
  public async healthCheck(): Promise<{
    connected: boolean;
    rateLimit: {
      current: number;
      max: number;
      resetTime: Date;
    };
  }> {
    let connected = this.isConnected;

    // Try to verify connection if not connected
    if (!connected && this.transporter) {
      try {
        await new Promise<void>((resolve, reject) => {
          this.transporter!.verify((error, success) => {
            if (error) {
              reject(error);
            } else {
              resolve();
            }
          });
        });
        connected = true;
        this.isConnected = true;
      } catch (error) {
        connected = false;
        this.isConnected = false;
      }
    }

    return {
      connected,
      rateLimit: {
        current: this.sentEmails,
        max: config.email.rateLimit.maxEmails,
        resetTime: new Date(this.lastReset + 60 * 60 * 1000),
      },
    };
  }

  /**
   * Close email service and cleanup
   */
  public async close(): Promise<void> {
    if (this.transporter) {
      this.transporter.close();
      this.transporter = null;
      this.isConnected = false;
      logger.info("Email service closed");
    }
  }
}

export default EmailService;
