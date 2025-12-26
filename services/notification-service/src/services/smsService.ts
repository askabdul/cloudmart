import config from "../config/config";
import logger, { notificationLogger, providerLogger } from "../utils/logger";
import {
  SMSNotification,
  NotificationResult,
  NotificationStatus,
  SMSProviderResponse,
  NotificationError,
  ProviderError,
} from "../types";

export class SMSService {
  private isConnected = false;
  private sentSMS = 0;
  private lastReset = Date.now();

  constructor() {
    this.initializeClient();
  }

  /**
   * Initialize the SMS client (placeholder)
   */
  private initializeClient(): void {
    try {
      if (!config.sms.twilioAccountSid || !config.sms.twilioAuthToken) {
        logger.warn(
          "SMS credentials not provided, SMS service will be disabled",
        );
        this.isConnected = false;
        return;
      }

      // Placeholder initialization - in production, initialize actual SMS client
      this.isConnected = true;
      logger.info("SMS client initialized successfully (placeholder)");
    } catch (error) {
      logger.error("Failed to initialize SMS client", {
        error: error instanceof Error ? error.message : error,
      });
      this.isConnected = false;
    }
  }

  /**
   * Send an SMS notification (placeholder implementation)
   */
  public async send(
    notification: SMSNotification,
  ): Promise<NotificationResult> {
    const startTime = Date.now();

    try {
      // Check if SMS service is enabled
      if (!config.features.smsEnabled) {
        throw new NotificationError(
          "SMS service is disabled",
          "SERVICE_DISABLED",
          notification.type,
          false,
        );
      }

      // Check if client is available
      if (!this.isConnected) {
        throw new ProviderError(
          "SMS client not available",
          "placeholder",
          notification.type,
          false,
        );
      }

      // Check rate limit
      await this.checkRateLimit();

      // Validate notification
      this.validateSMSNotification(notification);

      // Log the attempt
      providerLogger.request("placeholder-sms", "sms", "api.placeholder.com", {
        notificationId: notification.id,
        recipient: this.maskPhoneNumber(notification.recipient.phone),
      });

      // Placeholder SMS sending - in production, integrate with actual SMS provider
      const mockResponse = await this.sendSMSPlaceholder(notification);

      // Update rate limit counter
      this.sentSMS++;

      // Log success
      const responseTime = Date.now() - startTime;
      providerLogger.response("placeholder-sms", "sms", 200, responseTime, {
        messageSid: mockResponse.sid,
      });

      notificationLogger.sent(
        notification.id,
        notification.type,
        this.maskPhoneNumber(notification.recipient.phone),
        {
          messageSid: mockResponse.sid,
          responseTime,
        },
      );

      return {
        id: notification.id,
        status: NotificationStatus.SENT,
        sentAt: new Date(),
        providerResponse: mockResponse,
        attempts: notification.retryCount || 1,
      };
    } catch (error) {
      const responseTime = Date.now() - startTime;
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";

      // Log failure
      providerLogger.error("placeholder-sms", "sms", errorMessage, true, {
        notificationId: notification.id,
        recipient: this.maskPhoneNumber(notification.recipient.phone),
      });

      notificationLogger.failed(
        notification.id,
        notification.type,
        this.maskPhoneNumber(notification.recipient.phone),
        errorMessage,
        {
          responseTime,
        },
      );

      return {
        id: notification.id,
        status: NotificationStatus.FAILED,
        error: errorMessage,
        attempts: notification.retryCount || 1,
      };
    }
  }

  /**
   * Send SMS using placeholder implementation
   */
  private async sendSMSPlaceholder(
    notification: SMSNotification,
  ): Promise<SMSProviderResponse> {
    // Simulate API call delay
    await new Promise((resolve) => setTimeout(resolve, 100));

    // In production, this would make actual API calls to SMS providers like:
    // - Twilio
    // - AWS SNS
    // - Vonage (Nexmo)
    // - Azure Communication Services

    logger.info("SMS would be sent (placeholder)", {
      to: this.maskPhoneNumber(notification.recipient.phone),
      content: notification.content.substring(0, 50) + "...",
      notificationId: notification.id,
    });

    return {
      sid: `sms_${notification.id}_${Date.now()}`,
      status: "sent",
    };
  }

  /**
   * Validate SMS notification
   */
  private validateSMSNotification(notification: SMSNotification): void {
    if (!notification.recipient.phone) {
      throw new NotificationError(
        "Recipient phone number is required",
        "INVALID_RECIPIENT",
        notification.type,
        false,
      );
    }

    if (!notification.content) {
      throw new NotificationError(
        "SMS content is required",
        "INVALID_CONTENT",
        notification.type,
        false,
      );
    }

    // Validate phone number format (basic E.164 validation)
    const phoneRegex = /^\+[1-9]\d{1,14}$/;
    if (!phoneRegex.test(notification.recipient.phone)) {
      throw new NotificationError(
        "Invalid phone number format. Must be in E.164 format (+1234567890)",
        "INVALID_PHONE_FORMAT",
        notification.type,
        false,
      );
    }

    // Check content length (SMS limit is 160 characters for GSM, 70 for Unicode)
    if (notification.content.length > 1600) {
      // Allow for concatenated SMS
      throw new NotificationError(
        "SMS content too long. Maximum 1600 characters allowed",
        "CONTENT_TOO_LONG",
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
      this.sentSMS = 0;
      this.lastReset = now;
    }

    if (this.sentSMS >= config.sms.rateLimit.maxSMS) {
      const resetTime = new Date(this.lastReset + 60 * 60 * 1000);

      providerLogger.rateLimit("placeholder-sms", "sms", resetTime);

      throw new NotificationError(
        "SMS rate limit exceeded",
        "RATE_LIMIT_EXCEEDED",
        "sms" as any,
        true,
        { resetTime },
      );
    }
  }

  /**
   * Mask phone number for logging (privacy)
   */
  private maskPhoneNumber(phone: string): string {
    if (phone.length <= 4) {
      return phone;
    }
    const visiblePart = phone.slice(-4);
    const maskedPart = "*".repeat(phone.length - 4);
    return maskedPart + visiblePart;
  }

  /**
   * Send batch SMS notifications
   */
  public async sendBatch(
    notifications: SMSNotification[],
  ): Promise<NotificationResult[]> {
    const results: NotificationResult[] = [];
    const batchSize = 5; // Process in smaller batches for SMS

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
        logger.error("Batch SMS processing failed", {
          batchSize: batch.length,
          error: error instanceof Error ? error.message : error,
        });
      }

      // Add delay between batches to respect rate limits
      if (i + batchSize < notifications.length) {
        await new Promise((resolve) => setTimeout(resolve, 2000)); // 2 second delay
      }
    }

    logger.info("SMS batch processing completed", {
      total: notifications.length,
      successful: results.filter((r) => r.status === NotificationStatus.SENT)
        .length,
      failed: results.filter((r) => r.status === NotificationStatus.FAILED)
        .length,
    });

    return results;
  }

  /**
   * Get message status (placeholder)
   */
  public async getMessageStatus(messageSid: string): Promise<{
    status: NotificationStatus;
    twilioStatus: string;
    errorCode?: string;
    errorMessage?: string;
  }> {
    // In production, this would query the actual SMS provider's API
    logger.info("SMS status check (placeholder)", { messageSid });

    return {
      status: NotificationStatus.DELIVERED,
      twilioStatus: "delivered",
    };
  }

  /**
   * Health check for SMS service
   */
  public async healthCheck(): Promise<{
    connected: boolean;
    accountInfo?: {
      accountSid: string;
      friendlyName: string;
      status: string;
    };
    rateLimit: {
      current: number;
      max: number;
      resetTime: Date;
    };
  }> {
    let connected = this.isConnected;
    let accountInfo;

    if (this.isConnected) {
      try {
        // In production, this would verify connection with actual SMS provider
        accountInfo = {
          accountSid: "placeholder_account_sid",
          friendlyName: "Placeholder SMS Account",
          status: "active",
        };
        connected = true;
      } catch (error) {
        logger.error("SMS service health check failed", {
          error: error instanceof Error ? error.message : error,
        });
        connected = false;
      }
    }

    return {
      connected,
      accountInfo,
      rateLimit: {
        current: this.sentSMS,
        max: config.sms.rateLimit.maxSMS,
        resetTime: new Date(this.lastReset + 60 * 60 * 1000),
      },
    };
  }

  /**
   * Close SMS service and cleanup
   */
  public async close(): Promise<void> {
    this.isConnected = false;
    logger.info("SMS service closed");
  }
}

export default SMSService;
