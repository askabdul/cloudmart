import { EventEmitter } from "events";
import config from "../config/config";
import logger, { queueLogger } from "../utils/logger";
import { QueueMessage, NotificationMessage, Priority } from "../types";

export class QueueService extends EventEmitter {
  private isConnected = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = config.rabbitmq.options.maxReconnectAttempts;
  private reconnectBackoffTime = config.rabbitmq.options.reconnectBackoffTime;
  private consumers: Map<
    string,
    { handler: (message: QueueMessage) => Promise<void>; active: boolean }
  > = new Map();
  private queues: Map<string, QueueMessage[]> = new Map();

  constructor() {
    super();
    this.setupEventHandlers();
  }

  private setupEventHandlers(): void {
    this.on("connected", () => {
      this.isConnected = true;
      this.reconnectAttempts = 0;
      logger.info("Queue service connected successfully (in-memory mode)");
    });

    this.on("disconnected", (error?: Error) => {
      this.isConnected = false;
      if (error) {
        logger.error("Queue service disconnected with error", {
          error: error.message,
        });
      } else {
        logger.info("Queue service disconnected");
      }
    });

    this.on("error", (error: Error) => {
      logger.error("Queue service error", { error: error.message });
    });
  }

  /**
   * Connect to queue service (placeholder implementation)
   */
  public async connect(): Promise<void> {
    try {
      logger.info("Connecting to queue service...", {
        mode: "in-memory",
        url: config.rabbitmq.url,
      });

      // Initialize in-memory queues
      await this.declareQueues();

      // Simulate connection delay
      await new Promise((resolve) => setTimeout(resolve, 100));

      this.emit("connected");
    } catch (error) {
      logger.error("Failed to connect to queue service", {
        error: error instanceof Error ? error.message : error,
      });
      this.handleReconnection();
      throw error;
    }
  }

  /**
   * Declare all notification queues in memory
   */
  private async declareQueues(): Promise<void> {
    const queues = Object.values(config.rabbitmq.queues);
    const priorityLevels = Object.values(Priority);

    for (const queueName of queues) {
      // Initialize main queue
      this.queues.set(queueName, []);

      // Initialize priority-specific queues
      for (const priority of priorityLevels) {
        const priorityQueueName = `${queueName}.${priority}`;
        this.queues.set(priorityQueueName, []);
      }

      // Initialize dead letter queue
      const dlqName = `${queueName}.dlq`;
      this.queues.set(dlqName, []);

      queueLogger.connected(queueName);
    }

    logger.info("All notification queues declared successfully (in-memory)");
  }

  /**
   * Publish a notification message to the appropriate queue
   */
  public async publish(
    queueName: string,
    message: QueueMessage,
  ): Promise<void> {
    if (!this.isConnected) {
      throw new Error("Queue service not connected");
    }

    try {
      const routingKey = `${queueName}.${message.priority}`;

      // Get or create queue
      let queue = this.queues.get(queueName);
      if (!queue) {
        queue = [];
        this.queues.set(queueName, queue);
      }

      // Add message to queue with priority sorting
      queue.push(message);
      queue.sort(
        (a, b) =>
          this.getPriorityNumber(b.priority) -
          this.getPriorityNumber(a.priority),
      );

      queueLogger.messageReceived(
        queueName,
        message.messageId,
        JSON.stringify(message).length,
      );

      logger.debug("Message published to queue (in-memory)", {
        queue: queueName,
        messageId: message.messageId,
        priority: message.priority,
      });

      // Process message immediately if there's a consumer
      const consumer = this.consumers.get(queueName);
      if (consumer && consumer.active) {
        // Process asynchronously
        setImmediate(() =>
          this.processMessage(queueName, message, consumer.handler),
        );
      }
    } catch (error) {
      queueLogger.error(
        queueName,
        error instanceof Error ? error.message : "Unknown error",
      );
      throw error;
    }
  }

  /**
   * Process a message with the consumer handler
   */
  private async processMessage(
    queueName: string,
    message: QueueMessage,
    handler: (message: QueueMessage) => Promise<void>,
  ): Promise<void> {
    const startTime = Date.now();

    try {
      await handler(message);

      const processingTime = Date.now() - startTime;
      queueLogger.messageProcessed(
        queueName,
        message.messageId,
        processingTime,
        true,
      );
    } catch (error) {
      logger.error("Error processing message (in-memory)", {
        queue: queueName,
        messageId: message.messageId,
        error: error instanceof Error ? error.message : error,
      });

      // Handle retry logic
      message.attempts = (message.attempts || 0) + 1;
      const maxRetries = 3;

      if (message.attempts < maxRetries) {
        // Retry with backoff
        await this.retryMessage(queueName, message, message.attempts);
      } else {
        // Send to dead letter queue
        await this.sendToDeadLetterQueue(queueName, message);
      }

      const processingTime = Date.now() - startTime;
      queueLogger.messageProcessed(
        queueName,
        message.messageId,
        processingTime,
        false,
      );
    }
  }

  /**
   * Publish multiple messages in batch
   */
  public async publishBatch(
    queueName: string,
    messages: QueueMessage[],
  ): Promise<void> {
    if (!this.isConnected) {
      throw new Error("Queue service not connected");
    }

    for (const message of messages) {
      await this.publish(queueName, message);
    }

    logger.info("Batch messages published (in-memory)", {
      queue: queueName,
      count: messages.length,
    });
  }

  /**
   * Consume messages from a queue
   */
  public async consume(
    queueName: string,
    handler: (message: QueueMessage) => Promise<void>,
  ): Promise<void> {
    if (!this.isConnected) {
      throw new Error("Queue service not connected");
    }

    try {
      // Store consumer
      this.consumers.set(queueName, { handler, active: true });

      // Process any existing messages in the queue
      const queue = this.queues.get(queueName);
      if (queue && queue.length > 0) {
        const messages = [...queue];
        queue.length = 0; // Clear the queue

        for (const message of messages) {
          setImmediate(() => this.processMessage(queueName, message, handler));
        }
      }

      queueLogger.connected(queueName);
      logger.info("Started consuming from queue (in-memory)", {
        queue: queueName,
      });
    } catch (error) {
      queueLogger.error(
        queueName,
        error instanceof Error ? error.message : "Unknown error",
      );
      throw error;
    }
  }

  /**
   * Stop consuming from a queue
   */
  public async stopConsuming(queueName: string): Promise<void> {
    const consumer = this.consumers.get(queueName);
    if (consumer) {
      consumer.active = false;
      this.consumers.delete(queueName);
      logger.info("Stopped consuming from queue (in-memory)", {
        queue: queueName,
      });
    }
  }

  /**
   * Retry a failed message
   */
  private async retryMessage(
    queueName: string,
    message: QueueMessage,
    retryCount: number,
  ): Promise<void> {
    const delay = Math.min(1000 * Math.pow(2, retryCount - 1), 30000); // Exponential backoff, max 30s

    setTimeout(async () => {
      try {
        await this.publish(queueName, {
          ...message,
          attempts: retryCount,
        });

        logger.info("Message scheduled for retry (in-memory)", {
          queue: queueName,
          messageId: message.messageId,
          retryCount,
          delay,
        });
      } catch (error) {
        logger.error("Failed to retry message (in-memory)", {
          queue: queueName,
          messageId: message.messageId,
          error: error instanceof Error ? error.message : error,
        });
      }
    }, delay);
  }

  /**
   * Send message to dead letter queue
   */
  private async sendToDeadLetterQueue(
    queueName: string,
    message: QueueMessage,
  ): Promise<void> {
    const dlqName = `${queueName}.dlq`;

    try {
      let dlq = this.queues.get(dlqName);
      if (!dlq) {
        dlq = [];
        this.queues.set(dlqName, dlq);
      }

      dlq.push({
        ...message,
        notification: {
          ...message.notification,
          metadata: {
            ...message.notification.metadata,
            originalQueue: queueName,
            failedAt: new Date().toISOString(),
          },
        },
      });

      logger.warn("Message sent to dead letter queue (in-memory)", {
        queue: queueName,
        dlq: dlqName,
        messageId: message.messageId,
      });
    } catch (error) {
      logger.error("Failed to send message to DLQ (in-memory)", {
        queue: queueName,
        messageId: message.messageId,
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  /**
   * Get queue statistics
   */
  public async getQueueStats(queueName: string): Promise<{
    messages: number;
    consumers: number;
  }> {
    try {
      const queue = this.queues.get(queueName);
      const consumer = this.consumers.get(queueName);

      return {
        messages: queue ? queue.length : 0,
        consumers: consumer && consumer.active ? 1 : 0,
      };
    } catch (error) {
      logger.error("Failed to get queue stats (in-memory)", {
        queue: queueName,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  /**
   * Purge all messages from a queue
   */
  public async purgeQueue(queueName: string): Promise<number> {
    try {
      const queue = this.queues.get(queueName);
      if (!queue) {
        return 0;
      }

      const messageCount = queue.length;
      queue.length = 0; // Clear the queue

      logger.info("Queue purged (in-memory)", {
        queue: queueName,
        messagesPurged: messageCount,
      });

      return messageCount;
    } catch (error) {
      logger.error("Failed to purge queue (in-memory)", {
        queue: queueName,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  /**
   * Close connection and cleanup
   */
  public async disconnect(): Promise<void> {
    try {
      // Stop all consumers
      for (const queueName of this.consumers.keys()) {
        await this.stopConsuming(queueName);
      }

      // Clear all queues
      this.queues.clear();

      this.isConnected = false;
      this.emit("disconnected");
      logger.info("Queue service disconnected cleanly (in-memory)");
    } catch (error) {
      logger.error("Error during disconnect (in-memory)", {
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  /**
   * Handle reconnection logic
   */
  private async handleReconnection(): Promise<void> {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      logger.error("Max reconnection attempts reached (in-memory)", {
        attempts: this.reconnectAttempts,
        maxAttempts: this.maxReconnectAttempts,
      });
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectBackoffTime * this.reconnectAttempts;

    logger.info("Attempting to reconnect to queue service (in-memory)", {
      attempt: this.reconnectAttempts,
      maxAttempts: this.maxReconnectAttempts,
      delayMs: delay,
    });

    setTimeout(async () => {
      try {
        await this.connect();
      } catch (error) {
        logger.error("Reconnection attempt failed (in-memory)", {
          attempt: this.reconnectAttempts,
          error: error instanceof Error ? error.message : error,
        });
      }
    }, delay);
  }

  /**
   * Convert priority enum to number
   */
  private getPriorityNumber(priority: Priority): number {
    switch (priority) {
      case Priority.URGENT:
        return 10;
      case Priority.HIGH:
        return 7;
      case Priority.NORMAL:
        return 5;
      case Priority.LOW:
        return 1;
      default:
        return 5;
    }
  }

  /**
   * Health check
   */
  public async healthCheck(): Promise<{
    connected: boolean;
    queues: Record<string, { messages: number; consumers: number }>;
  }> {
    const health: any = {
      connected: this.isConnected,
      queues: {},
    };

    if (this.isConnected) {
      try {
        for (const queueName of Object.values(config.rabbitmq.queues)) {
          health.queues[queueName] = await this.getQueueStats(queueName);
        }
      } catch (error) {
        logger.error("Health check failed (in-memory)", {
          error: error instanceof Error ? error.message : error,
        });
      }
    }

    return health;
  }

  /**
   * Get connection status
   */
  public isConnectionActive(): boolean {
    return this.isConnected;
  }
}

export default QueueService;
