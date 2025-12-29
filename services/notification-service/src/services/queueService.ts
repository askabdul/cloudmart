import { EventEmitter } from "events";
import * as amqp from "amqplib";
import config from "../config/config";
import logger, { queueLogger } from "../utils/logger";
import { QueueMessage, NotificationMessage, Priority } from "../types";

export class QueueService extends EventEmitter {
  private connection: any = null;
  private channel: any = null;
  private isConnected = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = config.rabbitmq.options.maxReconnectAttempts;
  private reconnectBackoffTime = config.rabbitmq.options.reconnectBackoffTime;
  private consumers: Map<
    string,
    { handler: (message: QueueMessage) => Promise<void>; active: boolean }
  > = new Map();
  private queues: Map<string, QueueMessage[]> = new Map(); // Fallback for offline mode

  constructor() {
    super();
    this.setupEventHandlers();
  }

  private setupEventHandlers(): void {
    this.on("connected", () => {
      this.isConnected = true;
      this.reconnectAttempts = 0;
      logger.info("Queue service connected successfully to RabbitMQ");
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
   * Connect to RabbitMQ queue service
   */
  public async connect(): Promise<void> {
    try {
      logger.info("Connecting to RabbitMQ queue service...", {
        url: config.rabbitmq.url.replace(/\/\/.*@/, "//***@"),
      });

      // Try to connect to RabbitMQ
      this.connection = await amqp.connect(config.rabbitmq.url);
      this.channel = await this.connection.createChannel();

      // Set up connection event listeners
      this.setupConnectionEventListeners();

      // Declare exchanges and queues
      await this.declareQueues();

      this.emit("connected");
    } catch (error) {
      logger.warn(
        "Failed to connect to RabbitMQ, falling back to in-memory mode",
        {
          error: error instanceof Error ? error.message : error,
        },
      );

      // Initialize in-memory fallback
      await this.initializeInMemoryQueues();
      this.isConnected = true; // Set as connected for in-memory mode
      this.emit("connected");
    }
  }

  private setupConnectionEventListeners(): void {
    if (!this.connection) return;

    this.connection.on("error", (error) => {
      logger.error("RabbitMQ connection error", { error: error.message });
      this.isConnected = false;
      this.handleReconnection();
    });

    this.connection.on("close", () => {
      logger.warn("RabbitMQ connection closed");
      this.isConnected = false;
      this.handleReconnection();
    });

    if (this.channel) {
      this.channel.on("error", (error) => {
        logger.error("RabbitMQ channel error", { error: error.message });
      });

      this.channel.on("close", () => {
        logger.warn("RabbitMQ channel closed");
      });
    }
  }

  /**
   * Declare RabbitMQ exchanges and queues
   */
  private async declareQueues(): Promise<void> {
    if (!this.channel) {
      throw new Error("RabbitMQ channel not available");
    }

    try {
      // Declare main exchange
      await this.channel.assertExchange(config.rabbitmq.exchange, "topic", {
        durable: true,
      });

      const queues = Object.values(config.rabbitmq.queues);
      const priorityLevels = Object.values(Priority);

      for (const queueName of queues) {
        // Declare main queue
        await this.channel.assertQueue(queueName, {
          durable: true,
          arguments: {
            "x-message-ttl": 24 * 60 * 60 * 1000, // 24 hours
          },
        });

        // Bind queue to exchange
        await this.channel.bindQueue(
          queueName,
          config.rabbitmq.exchange,
          `${queueName}.*`,
        );

        // Declare priority-specific queues
        for (const priority of priorityLevels) {
          const priorityQueueName = `${queueName}.${priority}`;
          await this.channel.assertQueue(priorityQueueName, {
            durable: true,
            arguments: {
              "x-message-ttl": 24 * 60 * 60 * 1000,
              "x-max-priority": 10,
            },
          });

          await this.channel.bindQueue(
            priorityQueueName,
            config.rabbitmq.exchange,
            `${queueName}.${priority}`,
          );
        }

        // Declare dead letter queue
        const dlqName = `${queueName}.dlq`;
        await this.channel.assertQueue(dlqName, {
          durable: true,
        });

        queueLogger.connected(queueName);
      }

      logger.info("All RabbitMQ exchanges and queues declared successfully");
    } catch (error) {
      logger.error("Failed to declare RabbitMQ queues", {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  /**
   * Initialize in-memory queues as fallback
   */
  private async initializeInMemoryQueues(): Promise<void> {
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

    logger.info("In-memory queues initialized as RabbitMQ fallback");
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
      if (this.channel && this.connection) {
        // Use RabbitMQ
        await this.publishToRabbitMQ(queueName, message);
      } else {
        // Use in-memory fallback
        await this.publishToMemory(queueName, message);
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
   * Publish message to RabbitMQ
   */
  private async publishToRabbitMQ(
    queueName: string,
    message: QueueMessage,
  ): Promise<void> {
    if (!this.channel) {
      throw new Error("RabbitMQ channel not available");
    }

    const routingKey = `${queueName}.${message.priority}`;
    const messageBuffer = Buffer.from(JSON.stringify(message));

    const publishOptions = {
      persistent: true,
      priority: this.getPriorityNumber(message.priority),
      messageId: message.messageId,
      timestamp: Date.now(),
      headers: {
        "content-type": "application/json",
        "x-source-service": "notification-service",
      },
    };

    const published = this.channel.publish(
      config.rabbitmq.exchange,
      routingKey,
      messageBuffer,
      publishOptions,
    );

    if (!published) {
      throw new Error("Failed to publish message to RabbitMQ");
    }

    queueLogger.messageReceived(
      queueName,
      message.messageId,
      messageBuffer.length,
    );

    logger.debug("Message published to RabbitMQ", {
      queue: queueName,
      messageId: message.messageId,
      priority: message.priority,
      routingKey,
    });
  }

  /**
   * Publish message to in-memory queue (fallback)
   */
  private async publishToMemory(
    queueName: string,
    message: QueueMessage,
  ): Promise<void> {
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
        this.getPriorityNumber(b.priority) - this.getPriorityNumber(a.priority),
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

      if (this.channel && this.connection) {
        // Use RabbitMQ consumer
        await this.consumeFromRabbitMQ(queueName, handler);
      } else {
        // Use in-memory consumer
        await this.consumeFromMemory(queueName, handler);
      }

      queueLogger.connected(queueName);
    } catch (error) {
      queueLogger.error(
        queueName,
        error instanceof Error ? error.message : "Unknown error",
      );
      throw error;
    }
  }

  /**
   * Set up RabbitMQ consumer
   */
  private async consumeFromRabbitMQ(
    queueName: string,
    handler: (message: QueueMessage) => Promise<void>,
  ): Promise<void> {
    if (!this.channel) {
      throw new Error("RabbitMQ channel not available");
    }

    await this.channel.consume(
      queueName,
      async (msg) => {
        if (!msg) return;

        try {
          const content = JSON.parse(msg.content.toString());
          const queueMessage: QueueMessage = content;

          logger.debug("Message received from RabbitMQ", {
            queue: queueName,
            messageId: queueMessage.messageId,
            priority: queueMessage.priority,
          });

          await handler(queueMessage);

          // Acknowledge successful processing
          this.channel?.ack(msg);

          queueLogger.messageProcessed(
            queueName,
            queueMessage.messageId,
            0,
            true,
          );
        } catch (error) {
          logger.error("Error processing RabbitMQ message", {
            queue: queueName,
            error: error instanceof Error ? error.message : error,
          });

          // Reject and requeue (let RabbitMQ handle retry logic)
          this.channel?.nack(msg, false, false);
        }
      },
      {
        noAck: false,
      },
    );

    logger.info("Started consuming from RabbitMQ", {
      queue: queueName,
    });
  }

  /**
   * Set up in-memory consumer (fallback)
   */
  private async consumeFromMemory(
    queueName: string,
    handler: (message: QueueMessage) => Promise<void>,
  ): Promise<void> {
    // Process any existing messages in the queue
    const queue = this.queues.get(queueName);
    if (queue && queue.length > 0) {
      const messages = [...queue];
      queue.length = 0; // Clear the queue

      for (const message of messages) {
        setImmediate(() => this.processMessage(queueName, message, handler));
      }
    }

    logger.info("Started consuming from queue (in-memory)", {
      queue: queueName,
    });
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

      // Close RabbitMQ connection
      if (this.channel) {
        await this.channel.close();
        this.channel = null;
      }

      if (this.connection) {
        await this.connection.close();
        this.connection = null;
      }

      // Clear all queues
      this.queues.clear();

      this.isConnected = false;
      this.emit("disconnected");
      logger.info("Queue service disconnected cleanly");
    } catch (error) {
      logger.error("Error during disconnect", {
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  /**
   * Handle reconnection logic
   */
  private async handleReconnection(): Promise<void> {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      logger.error(
        "Max RabbitMQ reconnection attempts reached, falling back to in-memory mode",
        {
          attempts: this.reconnectAttempts,
          maxAttempts: this.maxReconnectAttempts,
        },
      );

      // Fall back to in-memory mode
      await this.initializeInMemoryQueues();
      this.isConnected = true;
      this.emit("connected");
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectBackoffTime * this.reconnectAttempts;

    logger.info("Attempting to reconnect to RabbitMQ", {
      attempt: this.reconnectAttempts,
      maxAttempts: this.maxReconnectAttempts,
      delayMs: delay,
    });

    setTimeout(async () => {
      try {
        // Clean up existing connections
        this.connection = null;
        this.channel = null;

        await this.connect();
      } catch (error) {
        logger.error("RabbitMQ reconnection attempt failed", {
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
