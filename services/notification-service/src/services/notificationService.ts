import { v4 as uuidv4 } from "uuid";
import config from "../config/config";
import logger, { notificationLogger } from "../utils/logger";
import EmailService from "./emailService";
import SMSService from "./smsService";
import QueueService from "./queueService";
import {
  NotificationMessage,
  NotificationResult,
  NotificationStatus,
  NotificationType,
  Priority,
  QueueMessage,
  BatchNotification,
  EmailNotification,
  SMSNotification,
  PushNotification,
  WebhookNotification,
  NotificationError,
} from "../types";

export class NotificationService {
  private emailService: EmailService;
  private smsService: SMSService;
  private queueService: QueueService;
  private isInitialized = false;
  private processing = new Map<string, Promise<NotificationResult>>();
  private stats = {
    totalProcessed: 0,
    totalSent: 0,
    totalFailed: 0,
    byType: {
      email: { sent: 0, failed: 0 },
      sms: { sent: 0, failed: 0 },
      push: { sent: 0, failed: 0 },
      webhook: { sent: 0, failed: 0 },
    },
  };

  constructor() {
    this.emailService = new EmailService();
    this.smsService = new SMSService();
    this.queueService = new QueueService();
  }

  /**
   * Initialize the notification service
   */
  public async initialize(): Promise<void> {
    try {
      logger.info("Initializing notification service...");

      // Connect to RabbitMQ
      await this.queueService.connect();

      // Set up queue consumers
      await this.setupQueueConsumers();

      this.isInitialized = true;
      logger.info("Notification service initialized successfully");
    } catch (error) {
      logger.error("Failed to initialize notification service", {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  /**
   * Set up queue consumers for different notification types
   */
  private async setupQueueConsumers(): Promise<void> {
    // Email queue consumer
    if (config.features.emailEnabled) {
      await this.queueService.consume(
        config.rabbitmq.queues.email,
        this.processEmailNotification.bind(this),
      );
      logger.info("Email queue consumer started");
    }

    // SMS queue consumer
    if (config.features.smsEnabled) {
      await this.queueService.consume(
        config.rabbitmq.queues.sms,
        this.processSMSNotification.bind(this),
      );
      logger.info("SMS queue consumer started");
    }

    // Push notification queue consumer
    if (config.features.pushEnabled) {
      await this.queueService.consume(
        config.rabbitmq.queues.push,
        this.processPushNotification.bind(this),
      );
      logger.info("Push notification queue consumer started");
    }

    // Webhook queue consumer
    if (config.features.webhookEnabled) {
      await this.queueService.consume(
        config.rabbitmq.queues.webhook,
        this.processWebhookNotification.bind(this),
      );
      logger.info("Webhook queue consumer started");
    }
  }

  /**
   * Send a notification (queued processing)
   */
  public async send(
    notification: NotificationMessage,
  ): Promise<NotificationResult> {
    if (!this.isInitialized) {
      throw new Error("Notification service not initialized");
    }

    try {
      // Validate notification
      this.validateNotification(notification);

      // Generate ID if not provided
      if (!notification.id) {
        notification.id = uuidv4();
      }

      // Set timestamps
      notification.createdAt = notification.createdAt || new Date();
      notification.updatedAt = new Date();

      // Determine queue based on notification type
      const queueName = this.getQueueName(notification.type);

      // Create queue message
      const queueMessage: QueueMessage = {
        messageId: uuidv4(),
        notification,
        attempts: 0,
        timestamp: new Date(),
        priority: notification.priority || Priority.NORMAL,
      };

      // Publish to queue
      await this.queueService.publish(queueName, queueMessage);

      notificationLogger.queued(notification.id, notification.type, queueName);

      return {
        id: notification.id,
        status: NotificationStatus.PENDING,
        attempts: 0,
      };
    } catch (error) {
      logger.error("Failed to send notification", {
        notificationId: notification.id,
        type: notification.type,
        error: error instanceof Error ? error.message : error,
      });

      return {
        id: notification.id,
        status: NotificationStatus.FAILED,
        error: error instanceof Error ? error.message : "Unknown error",
        attempts: 0,
      };
    }
  }

  /**
   * Send immediate notification (bypass queue)
   */
  public async sendImmediate(
    notification: NotificationMessage,
  ): Promise<NotificationResult> {
    if (!this.isInitialized) {
      throw new Error("Notification service not initialized");
    }

    const startTime = Date.now();

    try {
      // Validate notification
      this.validateNotification(notification);

      // Generate ID if not provided
      if (!notification.id) {
        notification.id = uuidv4();
      }

      // Set timestamps
      notification.createdAt = notification.createdAt || new Date();
      notification.updatedAt = new Date();

      let result: NotificationResult;

      switch (notification.type) {
        case NotificationType.EMAIL:
          result = await this.emailService.send(
            notification as EmailNotification,
          );
          break;
        case NotificationType.SMS:
          result = await this.smsService.send(notification as SMSNotification);
          break;
        case NotificationType.PUSH:
          result = await this.processPushNotificationDirect(
            notification as PushNotification,
          );
          break;
        case NotificationType.WEBHOOK:
          result = await this.processWebhookNotificationDirect(
            notification as WebhookNotification,
          );
          break;
        default:
          throw new NotificationError(
            `Unsupported notification type: ${notification.type}`,
            "UNSUPPORTED_TYPE",
            notification.type,
            false,
          );
      }

      // Update stats
      this.updateStats(
        notification.type,
        result.status === NotificationStatus.SENT,
      );

      const processingTime = Date.now() - startTime;
      notificationLogger.processed(
        notification.id,
        notification.type,
        processingTime,
      );

      return result;
    } catch (error) {
      const processingTime = Date.now() - startTime;
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";

      notificationLogger.failed(
        notification.id,
        notification.type,
        "",
        errorMessage,
        {
          processingTime,
        },
      );

      this.updateStats(notification.type, false);

      return {
        id: notification.id,
        status: NotificationStatus.FAILED,
        error: errorMessage,
        attempts: 1,
      };
    }
  }

  /**
   * Send batch notifications
   */
  public async sendBatch(
    notifications: NotificationMessage[],
  ): Promise<BatchNotification> {
    const batchId = uuidv4();
    const startTime = Date.now();

    logger.info("Processing notification batch", {
      batchId,
      count: notifications.length,
    });

    const results: NotificationResult[] = [];
    let successCount = 0;
    let failureCount = 0;

    // Process notifications concurrently with limit
    const concurrencyLimit = 10;
    for (let i = 0; i < notifications.length; i += concurrencyLimit) {
      const batch = notifications.slice(i, i + concurrencyLimit);
      const batchPromises = batch.map((notification) =>
        this.send(notification),
      );

      const batchResults = await Promise.allSettled(batchPromises);

      batchResults.forEach((result, index) => {
        if (result.status === "fulfilled") {
          results.push(result.value);
          if (
            result.value.status === NotificationStatus.SENT ||
            result.value.status === NotificationStatus.PENDING
          ) {
            successCount++;
          } else {
            failureCount++;
          }
        } else {
          const notification = batch[index];
          results.push({
            id: notification.id,
            status: NotificationStatus.FAILED,
            error:
              result.reason instanceof Error
                ? result.reason.message
                : "Unknown error",
            attempts: 0,
          });
          failureCount++;
        }
      });
    }

    const batchResult: BatchNotification = {
      batchId,
      notifications,
      totalCount: notifications.length,
      processedCount: results.length,
      successCount,
      failureCount,
      createdAt: new Date(),
      completedAt: new Date(),
    };

    logger.info("Batch processing completed", {
      batchId,
      totalCount: batchResult.totalCount,
      successCount: batchResult.successCount,
      failureCount: batchResult.failureCount,
      processingTime: Date.now() - startTime,
    });

    return batchResult;
  }

  /**
   * Process email notification from queue
   */
  private async processEmailNotification(
    queueMessage: QueueMessage,
  ): Promise<void> {
    const { notification } = queueMessage;
    const startTime = Date.now();

    try {
      notificationLogger.processed(notification.id, notification.type, 0);

      const result = await this.emailService.send(
        notification as EmailNotification,
      );

      this.updateStats(
        notification.type,
        result.status === NotificationStatus.SENT,
      );

      const processingTime = Date.now() - startTime;
      notificationLogger.processed(
        notification.id,
        notification.type,
        processingTime,
      );
    } catch (error) {
      const processingTime = Date.now() - startTime;
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";

      notificationLogger.failed(
        notification.id,
        notification.type,
        "",
        errorMessage,
        {
          processingTime,
        },
      );

      this.updateStats(notification.type, false);

      // Check if we should retry
      if (queueMessage.attempts < (notification.maxRetries || 3)) {
        throw error; // This will cause the queue to retry
      }
    }
  }

  /**
   * Process SMS notification from queue
   */
  private async processSMSNotification(
    queueMessage: QueueMessage,
  ): Promise<void> {
    const { notification } = queueMessage;
    const startTime = Date.now();

    try {
      notificationLogger.processed(notification.id, notification.type, 0);

      const result = await this.smsService.send(
        notification as SMSNotification,
      );

      this.updateStats(
        notification.type,
        result.status === NotificationStatus.SENT,
      );

      const processingTime = Date.now() - startTime;
      notificationLogger.processed(
        notification.id,
        notification.type,
        processingTime,
      );
    } catch (error) {
      const processingTime = Date.now() - startTime;
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";

      notificationLogger.failed(
        notification.id,
        notification.type,
        "",
        errorMessage,
        {
          processingTime,
        },
      );

      this.updateStats(notification.type, false);

      // Check if we should retry
      if (queueMessage.attempts < (notification.maxRetries || 3)) {
        throw error; // This will cause the queue to retry
      }
    }
  }

  /**
   * Process push notification from queue
   */
  private async processPushNotification(
    queueMessage: QueueMessage,
  ): Promise<void> {
    const { notification } = queueMessage;
    const startTime = Date.now();

    try {
      notificationLogger.processed(notification.id, notification.type, 0);

      const result = await this.processPushNotificationDirect(
        notification as PushNotification,
      );

      this.updateStats(
        notification.type,
        result.status === NotificationStatus.SENT,
      );

      const processingTime = Date.now() - startTime;
      notificationLogger.processed(
        notification.id,
        notification.type,
        processingTime,
      );
    } catch (error) {
      const processingTime = Date.now() - startTime;
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";

      notificationLogger.failed(
        notification.id,
        notification.type,
        "",
        errorMessage,
        {
          processingTime,
        },
      );

      this.updateStats(notification.type, false);

      // Check if we should retry
      if (queueMessage.attempts < (notification.maxRetries || 3)) {
        throw error; // This will cause the queue to retry
      }
    }
  }

  /**
   * Process webhook notification from queue
   */
  private async processWebhookNotification(
    queueMessage: QueueMessage,
  ): Promise<void> {
    const { notification } = queueMessage;
    const startTime = Date.now();

    try {
      notificationLogger.processed(notification.id, notification.type, 0);

      const result = await this.processWebhookNotificationDirect(
        notification as WebhookNotification,
      );

      this.updateStats(
        notification.type,
        result.status === NotificationStatus.SENT,
      );

      const processingTime = Date.now() - startTime;
      notificationLogger.processed(
        notification.id,
        notification.type,
        processingTime,
      );
    } catch (error) {
      const processingTime = Date.now() - startTime;
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";

      notificationLogger.failed(
        notification.id,
        notification.type,
        "",
        errorMessage,
        {
          processingTime,
        },
      );

      this.updateStats(notification.type, false);

      // Check if we should retry
      if (queueMessage.attempts < (notification.maxRetries || 3)) {
        throw error; // This will cause the queue to retry
      }
    }
  }

  /**
   * Process push notification directly (placeholder)
   */
  private async processPushNotificationDirect(
    notification: PushNotification,
  ): Promise<NotificationResult> {
    // Placeholder implementation for push notifications
    // In a real implementation, this would integrate with FCM/APNS
    logger.info("Push notification would be sent", {
      notificationId: notification.id,
      recipient: notification.recipient.deviceToken,
      title: notification.title,
    });

    return {
      id: notification.id,
      status: NotificationStatus.SENT,
      sentAt: new Date(),
      attempts: 1,
      providerResponse: {
        success: true,
        messageId: `push_${notification.id}`,
      },
    };
  }

  /**
   * Process webhook notification directly
   */
  private async processWebhookNotificationDirect(
    notification: WebhookNotification,
  ): Promise<NotificationResult> {
    try {
      const response = await fetch(notification.recipient.webhookUrl, {
        method: notification.method || "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "CloudMart-Notification-Service/1.0",
          ...notification.headers,
        },
        body: JSON.stringify(notification.payload),
        signal: AbortSignal.timeout(config.webhook.timeout),
      });

      const responseBody = await response.text();

      return {
        id: notification.id,
        status: response.ok
          ? NotificationStatus.SENT
          : NotificationStatus.FAILED,
        sentAt: new Date(),
        attempts: 1,
        providerResponse: {
          statusCode: response.status,
          headers: Object.fromEntries(response.headers.entries()),
          body: responseBody,
          responseTime: 0, // Would be calculated in real implementation
        },
      };
    } catch (error) {
      return {
        id: notification.id,
        status: NotificationStatus.FAILED,
        error: error instanceof Error ? error.message : "Unknown error",
        attempts: 1,
      };
    }
  }

  /**
   * Get notification status
   */
  public async getStatus(
    notificationId: string,
  ): Promise<NotificationResult | null> {
    // Check if notification is currently being processed
    const processing = this.processing.get(notificationId);
    if (processing) {
      return await processing;
    }

    // In a real implementation, this would query a database or cache
    // For now, return null indicating status not found
    return null;
  }

  /**
   * Cancel a pending notification
   */
  public async cancel(notificationId: string): Promise<boolean> {
    // In a real implementation, this would remove from queue or mark as cancelled
    logger.info("Notification cancellation requested", { notificationId });
    return true;
  }

  /**
   * Retry a failed notification
   */
  public async retry(notificationId: string): Promise<NotificationResult> {
    // In a real implementation, this would reload from storage and retry
    throw new Error("Retry functionality not implemented");
  }

  /**
   * Get service statistics
   */
  public getStats() {
    return { ...this.stats };
  }

  /**
   * Health check for the notification service
   */
  public async healthCheck(): Promise<{
    status: "healthy" | "unhealthy" | "degraded";
    services: {
      email: any;
      sms: any;
      queue: any;
    };
    stats: any;
  }> {
    const [emailHealth, smsHealth, queueHealth] = await Promise.all([
      this.emailService.healthCheck(),
      this.smsService.healthCheck(),
      this.queueService.healthCheck(),
    ]);

    const allHealthy =
      emailHealth.connected && smsHealth.connected && queueHealth.connected;
    const anyHealthy =
      emailHealth.connected || smsHealth.connected || queueHealth.connected;

    return {
      status: allHealthy ? "healthy" : anyHealthy ? "degraded" : "unhealthy",
      services: {
        email: emailHealth,
        sms: smsHealth,
        queue: queueHealth,
      },
      stats: this.getStats(),
    };
  }

  /**
   * Shutdown the notification service
   */
  public async shutdown(): Promise<void> {
    try {
      logger.info("Shutting down notification service...");

      // Close all services
      await Promise.all([
        this.emailService.close(),
        this.smsService.close(),
        this.queueService.disconnect(),
      ]);

      this.isInitialized = false;
      logger.info("Notification service shutdown complete");
    } catch (error) {
      logger.error("Error during notification service shutdown", {
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  /**
   * Validate notification message
   */
  private validateNotification(notification: NotificationMessage): void {
    if (!notification.type) {
      throw new NotificationError(
        "Notification type is required",
        "INVALID_TYPE",
        notification.type,
        false,
      );
    }

    if (!notification.recipient) {
      throw new NotificationError(
        "Notification recipient is required",
        "INVALID_RECIPIENT",
        notification.type,
        false,
      );
    }

    if (!notification.content && !notification.templateId) {
      throw new NotificationError(
        "Notification content or template is required",
        "INVALID_CONTENT",
        notification.type,
        false,
      );
    }

    // Validate expiry
    if (notification.expiresAt && notification.expiresAt < new Date()) {
      throw new NotificationError(
        "Notification has expired",
        "EXPIRED",
        notification.type,
        false,
      );
    }
  }

  /**
   * Get queue name for notification type
   */
  private getQueueName(type: NotificationType): string {
    switch (type) {
      case NotificationType.EMAIL:
        return config.rabbitmq.queues.email;
      case NotificationType.SMS:
        return config.rabbitmq.queues.sms;
      case NotificationType.PUSH:
        return config.rabbitmq.queues.push;
      case NotificationType.WEBHOOK:
        return config.rabbitmq.queues.webhook;
      default:
        throw new Error(`Unknown notification type: ${type}`);
    }
  }

  /**
   * Update service statistics
   */
  private updateStats(type: NotificationType, success: boolean): void {
    this.stats.totalProcessed++;

    if (success) {
      this.stats.totalSent++;
      this.stats.byType[type].sent++;
    } else {
      this.stats.totalFailed++;
      this.stats.byType[type].failed++;
    }
  }
}

export default NotificationService;
