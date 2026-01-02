import nodemailer from "nodemailer";
import { config } from "../config/config";
import { logger } from "./logger";
import { redisService } from "./redis";

export interface EmailTemplate {
  subject: string;
  html: string;
  text: string;
}

export interface EmailOptions {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  template?: string;
  templateData?: Record<string, any>;
  attachments?: Array<{
    filename: string;
    content: Buffer | string;
    contentType?: string;
  }>;
}

export interface EmailVerificationData {
  firstName: string;
  verificationUrl: string;
  expiresIn: string;
}

export interface PasswordResetData {
  firstName: string;
  resetUrl: string;
  expiresIn: string;
}

export interface WelcomeEmailData {
  firstName: string;
  lastName: string;
  loginUrl: string;
}

class EmailService {
  private transporter: nodemailer.Transporter | null = null;
  private templates: Map<string, EmailTemplate> = new Map();

  constructor() {
    this.initializeTransporter();
    this.loadTemplates();
  }

  /**
   * Initialize email transporter
   */
  private initializeTransporter(): void {
    try {
      this.transporter = nodemailer.createTransport({
        host: config.email.smtp.host,
        port: config.email.smtp.port,
        secure: config.email.smtp.secure,
        auth: {
          user: config.email.smtp.user,
          pass: config.email.smtp.pass,
        },
        pool: true,
        maxConnections: 5,
        maxMessages: 100,
        rateLimit: 10, // messages per second
      });

      // Verify connection
      this.transporter.verify((error, success) => {
        if (error) {
          logger.error("Email transporter verification failed", {
            error: error.message,
          });
        } else {
          logger.info("Email transporter ready");
        }
      });
    } catch (error) {
      logger.error("Failed to initialize email transporter", {
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  /**
   * Load email templates
   */
  private loadTemplates(): void {
    // Email verification template
    this.templates.set("email-verification", {
      subject: "Verify Your Email Address - CloudMart",
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Verify Your Email</title>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; margin: 0; padding: 0; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background-color: #007bff; color: white; padding: 20px; text-align: center; }
            .content { padding: 20px; background-color: #f8f9fa; }
            .button { display: inline-block; padding: 12px 24px; background-color: #007bff; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
            .footer { padding: 20px; font-size: 12px; color: #6c757d; text-align: center; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>CloudMart</h1>
            </div>
            <div class="content">
              <h2>Hi {{firstName}},</h2>
              <p>Thank you for signing up with CloudMart! Please verify your email address by clicking the button below:</p>
              <a href="{{verificationUrl}}" class="button">Verify Email Address</a>
              <p>This link will expire in {{expiresIn}}.</p>
              <p>If you didn't create an account with us, please ignore this email.</p>
            </div>
            <div class="footer">
              <p>&copy; 2024 CloudMart. All rights reserved.</p>
            </div>
          </div>
        </body>
        </html>
      `,
      text: `
        Hi {{firstName}},

        Thank you for signing up with CloudMart! Please verify your email address by visiting the following link:

        {{verificationUrl}}

        This link will expire in {{expiresIn}}.

        If you didn't create an account with us, please ignore this email.

        Best regards,
        CloudMart Team
      `,
    });

    // Password reset template
    this.templates.set("password-reset", {
      subject: "Reset Your Password - CloudMart",
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Reset Your Password</title>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; margin: 0; padding: 0; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background-color: #dc3545; color: white; padding: 20px; text-align: center; }
            .content { padding: 20px; background-color: #f8f9fa; }
            .button { display: inline-block; padding: 12px 24px; background-color: #dc3545; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
            .footer { padding: 20px; font-size: 12px; color: #6c757d; text-align: center; }
            .warning { background-color: #fff3cd; border: 1px solid #ffeeba; color: #856404; padding: 15px; border-radius: 5px; margin: 15px 0; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>CloudMart</h1>
            </div>
            <div class="content">
              <h2>Hi {{firstName}},</h2>
              <p>We received a request to reset your password. Click the button below to create a new password:</p>
              <a href="{{resetUrl}}" class="button">Reset Password</a>
              <div class="warning">
                <strong>Security Notice:</strong> This link will expire in {{expiresIn}}. If you didn't request this password reset, please ignore this email or contact our support team.
              </div>
              <p>For your security, this link can only be used once.</p>
            </div>
            <div class="footer">
              <p>&copy; 2024 CloudMart. All rights reserved.</p>
            </div>
          </div>
        </body>
        </html>
      `,
      text: `
        Hi {{firstName}},

        We received a request to reset your password. Visit the following link to create a new password:

        {{resetUrl}}

        This link will expire in {{expiresIn}}.

        If you didn't request this password reset, please ignore this email or contact our support team.

        For your security, this link can only be used once.

        Best regards,
        CloudMart Team
      `,
    });

    // Welcome email template
    this.templates.set("welcome", {
      subject: "Welcome to CloudMart!",
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Welcome to CloudMart</title>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; margin: 0; padding: 0; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background-color: #28a745; color: white; padding: 20px; text-align: center; }
            .content { padding: 20px; background-color: #f8f9fa; }
            .button { display: inline-block; padding: 12px 24px; background-color: #28a745; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
            .footer { padding: 20px; font-size: 12px; color: #6c757d; text-align: center; }
            .features { margin: 20px 0; }
            .feature { margin: 10px 0; padding-left: 20px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Welcome to CloudMart!</h1>
            </div>
            <div class="content">
              <h2>Hi {{firstName}} {{lastName}},</h2>
              <p>Welcome to CloudMart! Your email has been successfully verified and your account is now active.</p>

              <div class="features">
                <h3>What's next?</h3>
                <div class="feature">🛍️ Browse thousands of products</div>
                <div class="feature">💳 Secure checkout and payments</div>
                <div class="feature">🚚 Fast and reliable shipping</div>
                <div class="feature">🔒 Account security and privacy protection</div>
              </div>

              <a href="{{loginUrl}}" class="button">Start Shopping</a>

              <p>If you have any questions, don't hesitate to contact our customer support team.</p>
            </div>
            <div class="footer">
              <p>&copy; 2024 CloudMart. All rights reserved.</p>
            </div>
          </div>
        </body>
        </html>
      `,
      text: `
        Hi {{firstName}} {{lastName}},

        Welcome to CloudMart! Your email has been successfully verified and your account is now active.

        What's next?
        • Browse thousands of products
        • Secure checkout and payments
        • Fast and reliable shipping
        • Account security and privacy protection

        Start shopping: {{loginUrl}}

        If you have any questions, don't hesitate to contact our customer support team.

        Best regards,
        CloudMart Team
      `,
    });

    // Login alert template
    this.templates.set("login-alert", {
      subject: "New Login to Your CloudMart Account",
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Login Alert</title>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; margin: 0; padding: 0; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background-color: #17a2b8; color: white; padding: 20px; text-align: center; }
            .content { padding: 20px; background-color: #f8f9fa; }
            .info-box { background-color: #d1ecf1; border: 1px solid #bee5eb; color: #0c5460; padding: 15px; border-radius: 5px; margin: 15px 0; }
            .footer { padding: 20px; font-size: 12px; color: #6c757d; text-align: center; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>CloudMart Security Alert</h1>
            </div>
            <div class="content">
              <h2>New Login Detected</h2>
              <p>We detected a new login to your CloudMart account:</p>

              <div class="info-box">
                <strong>Login Details:</strong><br>
                Time: {{loginTime}}<br>
                Location: {{location}}<br>
                Device: {{device}}<br>
                IP Address: {{ipAddress}}
              </div>

              <p>If this was you, no action is needed. If you don't recognize this activity, please:</p>
              <ul>
                <li>Change your password immediately</li>
                <li>Review your recent account activity</li>
                <li>Contact our security team</li>
              </ul>
            </div>
            <div class="footer">
              <p>&copy; 2024 CloudMart. All rights reserved.</p>
            </div>
          </div>
        </body>
        </html>
      `,
      text: `
        New Login Detected

        We detected a new login to your CloudMart account:

        Login Details:
        Time: {{loginTime}}
        Location: {{location}}
        Device: {{device}}
        IP Address: {{ipAddress}}

        If this was you, no action is needed. If you don't recognize this activity, please:
        • Change your password immediately
        • Review your recent account activity
        • Contact our security team

        Best regards,
        CloudMart Security Team
      `,
    });

    logger.info("Email templates loaded", {
      templatesCount: this.templates.size,
    });
  }

  /**
   * Send email
   */
  public async sendEmail(options: EmailOptions): Promise<boolean> {
    try {
      if (!this.transporter) {
        throw new Error("Email transporter not initialized");
      }

      // Check rate limiting
      const canSend = await this.checkRateLimit(options.to);
      if (!canSend) {
        throw new Error("Email rate limit exceeded");
      }

      let { subject, html, text } = options;

      // Use template if specified
      if (options.template && options.templateData) {
        const template = this.templates.get(options.template);
        if (!template) {
          throw new Error(`Template '${options.template}' not found`);
        }

        subject = this.processTemplate(template.subject, options.templateData);
        html = this.processTemplate(template.html, options.templateData);
        text = this.processTemplate(template.text, options.templateData);
      }

      const mailOptions = {
        from: `${config.email.from.name} <${config.email.from.address}>`,
        to: Array.isArray(options.to) ? options.to.join(", ") : options.to,
        subject,
        html,
        text,
        attachments: options.attachments,
      };

      const info = await this.transporter.sendMail(mailOptions);

      // Update rate limiting counter
      await this.updateRateLimit(options.to);

      logger.info("Email sent successfully", {
        messageId: info.messageId,
        to: options.to,
        subject,
      });

      return true;
    } catch (error) {
      logger.error("Failed to send email", {
        to: options.to,
        subject: options.subject,
        error: error instanceof Error ? error.message : error,
      });

      return false;
    }
  }

  /**
   * Send email verification email
   */
  public async sendEmailVerification(
    to: string,
    data: EmailVerificationData,
  ): Promise<boolean> {
    return this.sendEmail({
      to,
      template: "email-verification",
      templateData: data,
    });
  }

  /**
   * Send password reset email
   */
  public async sendPasswordReset(
    to: string,
    data: PasswordResetData,
  ): Promise<boolean> {
    return this.sendEmail({
      to,
      template: "password-reset",
      templateData: data,
    });
  }

  /**
   * Send welcome email
   */
  public async sendWelcomeEmail(
    to: string,
    data: WelcomeEmailData,
  ): Promise<boolean> {
    return this.sendEmail({
      to,
      template: "welcome",
      templateData: data,
    });
  }

  /**
   * Send login alert email
   */
  public async sendLoginAlert(
    to: string,
    data: {
      loginTime: string;
      location: string;
      device: string;
      ipAddress: string;
    },
  ): Promise<boolean> {
    return this.sendEmail({
      to,
      template: "login-alert",
      templateData: data,
    });
  }

  /**
   * Send batch emails
   */
  public async sendBatchEmails(emails: EmailOptions[]): Promise<{
    successful: number;
    failed: number;
    errors: Array<{ email: string; error: string }>;
  }> {
    const results = {
      successful: 0,
      failed: 0,
      errors: [] as Array<{ email: string; error: string }>,
    };

    for (const email of emails) {
      try {
        const success = await this.sendEmail(email);
        if (success) {
          results.successful++;
        } else {
          results.failed++;
          results.errors.push({
            email: Array.isArray(email.to) ? email.to.join(", ") : email.to,
            error: "Send failed",
          });
        }
      } catch (error) {
        results.failed++;
        results.errors.push({
          email: Array.isArray(email.to) ? email.to.join(", ") : email.to,
          error: error instanceof Error ? error.message : "Unknown error",
        });
      }

      // Small delay between emails to avoid overwhelming the SMTP server
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    logger.info("Batch email sending completed", results);
    return results;
  }

  /**
   * Process template with data
   */
  private processTemplate(template: string, data: Record<string, any>): string {
    let processed = template;

    Object.keys(data).forEach((key) => {
      const placeholder = `{{${key}}}`;
      const value = String(data[key]);
      processed = processed.replace(new RegExp(placeholder, "g"), value);
    });

    return processed;
  }

  /**
   * Check email rate limiting
   */
  private async checkRateLimit(to: string | string[]): Promise<boolean> {
    try {
      const redis = redisService.getClient();
      const emails = Array.isArray(to) ? to : [to];

      for (const email of emails) {
        const key = `${config.redis.keyPrefix}email_rate:${email}`;
        const count = await redis.get(key);

        // Allow 10 emails per hour per email address
        if (count && parseInt(count) >= 10) {
          logger.warn("Email rate limit exceeded", { email });
          return false;
        }
      }

      return true;
    } catch (error) {
      logger.error("Failed to check email rate limit", {
        error: error instanceof Error ? error.message : error,
      });
      // Allow email if rate limit check fails
      return true;
    }
  }

  /**
   * Update email rate limiting counter
   */
  private async updateRateLimit(to: string | string[]): Promise<void> {
    try {
      const redis = redisService.getClient();
      const emails = Array.isArray(to) ? to : [to];

      for (const email of emails) {
        const key = `${config.redis.keyPrefix}email_rate:${email}`;
        const ttl = 3600; // 1 hour

        await redis.incr(key);
        await redis.expire(key, ttl);
      }
    } catch (error) {
      logger.error("Failed to update email rate limit", {
        error: error instanceof Error ? error.message : error,
      });
      // Don't throw error for rate limiting updates
    }
  }

  /**
   * Validate email address
   */
  public validateEmailAddress(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  /**
   * Get email template
   */
  public getTemplate(name: string): EmailTemplate | null {
    return this.templates.get(name) || null;
  }

  /**
   * Add or update email template
   */
  public setTemplate(name: string, template: EmailTemplate): void {
    this.templates.set(name, template);
    logger.info("Email template updated", { templateName: name });
  }

  /**
   * Test email configuration
   */
  public async testConfiguration(): Promise<boolean> {
    try {
      if (!this.transporter) {
        return false;
      }

      await this.transporter.verify();
      return true;
    } catch (error) {
      logger.error("Email configuration test failed", {
        error: error instanceof Error ? error.message : error,
      });
      return false;
    }
  }

  /**
   * Get email sending statistics
   */
  public async getEmailStats(): Promise<{
    totalSent: number;
    recentActivity: Array<{ email: string; count: number }>;
  }> {
    try {
      const redis = redisService.getClient();
      const pattern = `${config.redis.keyPrefix}email_rate:*`;
      const keys = await redis.keys(pattern);

      const recentActivity: Array<{ email: string; count: number }> = [];
      let totalSent = 0;

      for (const key of keys) {
        const email = key.replace(`${config.redis.keyPrefix}email_rate:`, "");
        const count = parseInt((await redis.get(key)) || "0");

        recentActivity.push({ email, count });
        totalSent += count;
      }

      return {
        totalSent,
        recentActivity: recentActivity.sort((a, b) => b.count - a.count),
      };
    } catch (error) {
      logger.error("Failed to get email stats", {
        error: error instanceof Error ? error.message : error,
      });
      return { totalSent: 0, recentActivity: [] };
    }
  }

  /**
   * Send password changed notification email
   */
  public async sendPasswordChangedEmail(
    to: string,
    data: { firstName: string },
  ): Promise<boolean> {
    return this.sendEmail({
      to,
      subject: "Password Changed - CloudMart",
      html: `
        <h2>Password Changed Successfully</h2>
        <p>Hi ${data.firstName},</p>
        <p>Your CloudMart account password has been changed successfully.</p>
        <p>If you didn't make this change, please contact our support team immediately.</p>
        <p>Best regards,<br>CloudMart Team</p>
      `,
      text: `Hi ${data.firstName}, your CloudMart account password has been changed successfully. If you didn't make this change, please contact our support team immediately.`,
    });
  }

  /**
   * Send account suspended notification email
   */
  public async sendAccountSuspendedEmail(
    to: string,
    data: { firstName: string; reason: string },
  ): Promise<boolean> {
    return this.sendEmail({
      to,
      subject: "Account Suspended - CloudMart",
      html: `
        <h2>Account Suspended</h2>
        <p>Hi ${data.firstName},</p>
        <p>Your CloudMart account has been suspended.</p>
        <p><strong>Reason:</strong> ${data.reason}</p>
        <p>If you believe this is an error, please contact our support team.</p>
        <p>Best regards,<br>CloudMart Team</p>
      `,
      text: `Hi ${data.firstName}, your CloudMart account has been suspended. Reason: ${data.reason}. If you believe this is an error, please contact our support team.`,
    });
  }

  /**
   * Send account deleted notification email
   */
  public async sendAccountDeletedEmail(
    to: string,
    data: { firstName: string; reason: string },
  ): Promise<boolean> {
    return this.sendEmail({
      to,
      subject: "Account Deleted - CloudMart",
      html: `
        <h2>Account Deleted</h2>
        <p>Hi ${data.firstName},</p>
        <p>Your CloudMart account has been deleted.</p>
        <p><strong>Reason:</strong> ${data.reason}</p>
        <p>If you believe this is an error, please contact our support team within 30 days.</p>
        <p>Best regards,<br>CloudMart Team</p>
      `,
      text: `Hi ${data.firstName}, your CloudMart account has been deleted. Reason: ${data.reason}. If you believe this is an error, please contact our support team within 30 days.`,
    });
  }

  /**
   * Send custom email with template
   */
  public async sendCustomEmail(
    to: string,
    data: { firstName: string; template: string },
  ): Promise<boolean> {
    return this.sendEmail({
      to,
      subject: "Message from CloudMart",
      html: `
        <h2>Message from CloudMart</h2>
        <p>Hi ${data.firstName},</p>
        <div>${data.template}</div>
        <p>Best regards,<br>CloudMart Team</p>
      `,
      text: `Hi ${data.firstName}, ${data.template} - CloudMart Team`,
    });
  }
}

// Export singleton instance
export const emailService = new EmailService();
export default emailService;
