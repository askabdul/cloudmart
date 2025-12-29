import amqp, { Connection, Channel, ConsumeMessage } from "amqplib";
import { config } from "../config/config";
import { logger } from "./logger";

export interface MessageHandler {
  (message: any, originalMessage: ConsumeMessage): Promise<void>;
}

export interface PublishOptions {
  persistent?: boolean;
  priority?: number;
  expiration?: string;
  timestamp?: number;
  correlationId?: string;
  replyTo?: string;
}

class RabbitMQService {
  private static instance: RabbitMQService;
  private connection: Connection | null = null;
  private channel: Channel | null = null;
  private isConnected: boolean = false;
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 10;
  private reconnectDelay: number = 5000;

  private constructor() {}

  public static getInstance(): RabbitMQService {
    if (!RabbitMQService.instance) {
      RabbitMQService.instance = new RabbitMQService();
    }
    return RabbitMQService.instance;
  }

  public async connect(): Promise<void> {
    try {
      if (this.isConnected && this.connection && this.channel) {
        return;
      }

      logger.info("Connecting to RabbitMQ...", {
        url: config.rabbitmq.url.replace(/\/\/.*@/, "//***@"),
      });

      this.connection = await amqp.connect(config.rabbitmq.url);
      this.channel = await this.connection.createChannel();

      this.setupEventListeners();
      this.isConnected = true;
      this.reconnectAttempts = 0;

      logger.info("Connected to RabbitMQ successfully");
    } catch (error) {
      logger.error("Failed to connect to RabbitMQ", {
        error: error instanceof Error ? error.message : error,
        attempt: this.reconnectAttempts + 1,
      });

      if (this.reconnectAttempts < this.maxReconnectAttempts) {
        this.reconnectAttempts++;
        logger.info(
          `Retrying RabbitMQ connection in ${this.reconnectDelay}ms...`,
        );
        setTimeout(() => this.connect(), this.reconnectDelay);
      } else {
        logger.warn(
          "Max RabbitMQ reconnection attempts reached - operating without message queue",
          {
            maxAttempts: this.maxReconnectAttempts,
            error: error instanceof Error ? error.message : error,
          },
        );
        // Don't throw error - allow service to continue without RabbitMQ
      }
    }
  }

  private setupEventListeners(): void {
    if (!this.connection) return;

    this.connection.on("error", (error) => {
      logger.error("RabbitMQ connection error", { error: error.message });
      this.isConnected = false;
      this.handleReconnect();
    });

    this.connection.on("close", () => {
      logger.warn("RabbitMQ connection closed");
      this.isConnected = false;
      this.handleReconnect();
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

  private async handleReconnect(): Promise<void> {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      logger.info("Attempting to reconnect to RabbitMQ...");
      setTimeout(() => this.connect(), this.reconnectDelay);
    }
  }

  public async disconnect(): Promise<void> {
    try {
      if (this.channel) {
        await this.channel.close();
        this.channel = null;
      }

      if (this.connection) {
        await this.connection.close();
        this.connection = null;
      }

      this.isConnected = false;
      logger.info("Disconnected from RabbitMQ successfully");
    } catch (error) {
      logger.error("Error disconnecting from RabbitMQ", {
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  public async healthCheck(): Promise<boolean> {
    try {
      return (
        this.isConnected && this.connection !== null && this.channel !== null
      );
    } catch {
      return false;
    }
  }

  public async setupExchangesAndQueues(): Promise<void> {
    if (!this.channel) {
      throw new Error("RabbitMQ channel not available");
    }

    try {
      // Declare exchanges
      await this.channel.assertExchange(
        config.rabbitmq.exchanges.userEvents,
        "topic",
        {
          durable: true,
        },
      );

      await this.channel.assertExchange(
        config.rabbitmq.exchanges.notifications,
        "topic",
        {
          durable: true,
        },
      );

      // Declare queues
      await this.channel.assertQueue(config.rabbitmq.queues.emailVerification, {
        durable: true,
        arguments: {
          "x-message-ttl": 24 * 60 * 60 * 1000, // 24 hours
        },
      });

      await this.channel.assertQueue(config.rabbitmq.queues.passwordReset, {
        durable: true,
        arguments: {
          "x-message-ttl": 60 * 60 * 1000, // 1 hour
        },
      });

      await this.channel.assertQueue(config.rabbitmq.queues.userRegistered, {
        durable: true,
      });

      await this.channel.assertQueue(config.rabbitmq.queues.userUpdated, {
        durable: true,
      });

      await this.channel.assertQueue(config.rabbitmq.queues.userDeleted, {
        durable: true,
      });

      // Bind queues to exchanges
      await this.channel.bindQueue(
        config.rabbitmq.queues.emailVerification,
        config.rabbitmq.exchanges.notifications,
        "email.verification",
      );

      await this.channel.bindQueue(
        config.rabbitmq.queues.passwordReset,
        config.rabbitmq.exchanges.notifications,
        "email.password_reset",
      );

      await this.channel.bindQueue(
        config.rabbitmq.queues.userRegistered,
        config.rabbitmq.exchanges.userEvents,
        "user.registered",
      );

      await this.channel.bindQueue(
        config.rabbitmq.queues.userUpdated,
        config.rabbitmq.exchanges.userEvents,
        "user.updated",
      );

      await this.channel.bindQueue(
        config.rabbitmq.queues.userDeleted,
        config.rabbitmq.exchanges.userEvents,
        "user.deleted",
      );

      logger.info("RabbitMQ exchanges and queues configured successfully");
    } catch (error) {
      logger.error("Failed to setup RabbitMQ exchanges and queues", {
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async publish(
    exchange: string,
    routingKey: string,
    message: any,
    options: PublishOptions = {},
  ): Promise<boolean> {
    if (!this.channel || !this.isConnected) {
      logger.warn("RabbitMQ not available, skipping message publish", {
        exchange,
        routingKey,
        messageType: message.eventType || "unknown",
      });
      return false;
    }

    try {
      const messageBuffer = Buffer.from(
        JSON.stringify({
          ...message,
          timestamp: options.timestamp || Date.now(),
          service: "user-service",
        }),
      );

      const publishOptions = {
        persistent: options.persistent !== false, // Default to true
        priority: options.priority || 0,
        timestamp: options.timestamp || Date.now(),
        correlationId: options.correlationId || this.generateCorrelationId(),
        replyTo: options.replyTo,
        expiration: options.expiration,
        headers: {
          "content-type": "application/json",
          "x-source-service": "user-service",
        },
      };

      const result = this.channel.publish(
        exchange,
        routingKey,
        messageBuffer,
        publishOptions,
      );

      logger.debug("Message published to RabbitMQ", {
        exchange,
        routingKey,
        correlationId: publishOptions.correlationId,
        messageSize: messageBuffer.length,
      });

      return result;
    } catch (error) {
      logger.error("Failed to publish message to RabbitMQ", {
        exchange,
        routingKey,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async publishToQueue(
    queue: string,
    message: any,
    options: PublishOptions = {},
  ): Promise<boolean> {
    if (!this.channel || !this.isConnected) {
      logger.warn("RabbitMQ not available, skipping queue message", {
        queue,
        messageType: message.eventType || "unknown",
      });
      return false;
    }

    try {
      const messageBuffer = Buffer.from(
        JSON.stringify({
          ...message,
          timestamp: options.timestamp || Date.now(),
          service: "user-service",
        }),
      );

      const sendOptions = {
        persistent: options.persistent !== false,
        priority: options.priority || 0,
        timestamp: options.timestamp || Date.now(),
        correlationId: options.correlationId || this.generateCorrelationId(),
        replyTo: options.replyTo,
        expiration: options.expiration,
        headers: {
          "content-type": "application/json",
          "x-source-service": "user-service",
        },
      };

      const result = this.channel.sendToQueue(
        queue,
        messageBuffer,
        sendOptions,
      );

      logger.debug("Message sent to queue", {
        queue,
        correlationId: sendOptions.correlationId,
        messageSize: messageBuffer.length,
      });

      return result;
    } catch (error) {
      logger.error("Failed to send message to queue", {
        queue,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async consume(
    queue: string,
    handler: MessageHandler,
    options: { noAck?: boolean; exclusive?: boolean; priority?: number } = {},
  ): Promise<void> {
    if (!this.channel || !this.isConnected) {
      logger.warn("RabbitMQ not available, cannot setup consumer", { queue });
      return;
    }

    try {
      await this.channel.consume(
        queue,
        async (message) => {
          if (!message) return;

          try {
            const content = JSON.parse(message.content.toString());

            logger.debug("Message received from queue", {
              queue,
              correlationId: message.properties.correlationId,
              messageId: message.properties.messageId,
            });

            await handler(content, message);

            if (!options.noAck) {
              this.channel?.ack(message);
              logger.debug("Message acknowledged", {
                queue,
                correlationId: message.properties.correlationId,
              });
            }
          } catch (error) {
            logger.error("Error processing message", {
              queue,
              error: error instanceof Error ? error.message : error,
              correlationId: message.properties.correlationId,
            });

            if (!options.noAck) {
              this.channel?.nack(message, false, false); // Don't requeue failed messages
            }
          }
        },
        {
          noAck: options.noAck || false,
          exclusive: options.exclusive || false,
          priority: options.priority || 0,
        },
      );

      logger.info("Started consuming messages from queue", { queue });
    } catch (error) {
      logger.error("Failed to start consuming messages", {
        queue,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  // Event-specific publish methods
  // User event publishers
  public async publishUserRegistered(user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
  }): Promise<void> {
    if (!this.isConnected) {
      logger.debug("Skipping user registered event - RabbitMQ not available", {
        userId: user.id,
      });
      return;
    }
    await this.publish(
      config.rabbitmq.exchanges.userEvents,
      "user.registered",
      {
        eventType: "user.registered",
        userId: user.id,
        user,
      },
    );
  }

  public async publishUserUpdated(userId: string, changes: any): Promise<void> {
    if (!this.isConnected) {
      logger.debug("Skipping user updated event - RabbitMQ not available", {
        userId,
      });
      return;
    }
    await this.publish(config.rabbitmq.exchanges.userEvents, "user.updated", {
      eventType: "user.updated",
      userId,
      changes,
    });
  }

  public async publishUserDeleted(userId: string): Promise<void> {
    if (!this.isConnected) {
      logger.debug("Skipping user deleted event - RabbitMQ not available", {
        userId,
      });
      return;
    }
    await this.publish(config.rabbitmq.exchanges.userEvents, "user.deleted", {
      eventType: "user.deleted",
      userId,
    });
  }

  public async publishEmailVerification(
    email: string,
    token: string,
    userId: string,
  ): Promise<void> {
    if (!this.isConnected) {
      logger.debug(
        "Skipping email verification event - RabbitMQ not available",
        {
          userId,
          email,
        },
      );
      return;
    }
    await this.publish(
      config.rabbitmq.exchanges.notifications,
      "email.verification",
      {
        eventType: "email.verification",
        userId,
        email,
        token,
        template: "email-verification",
      },
    );
  }

  public async publishPasswordReset(
    email: string,
    token: string,
    userId: string,
  ): Promise<void> {
    if (!this.isConnected) {
      logger.debug("Skipping password reset event - RabbitMQ not available", {
        userId,
        email,
      });
      return;
    }
    await this.publish(
      config.rabbitmq.exchanges.notifications,
      "email.password_reset",
      {
        eventType: "email.password_reset",
        userId,
        email,
        token,
        template: "password-reset",
      },
    );
  }

  public async publishWelcomeEmail(user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
  }): Promise<void> {
    if (!this.isConnected) {
      logger.debug("Skipping welcome email event - RabbitMQ not available", {
        userId: user.id,
        email: user.email,
      });
      return;
    }
    await this.publish(
      config.rabbitmq.exchanges.notifications,
      "email.welcome",
      {
        eventType: "email.welcome",
        userId: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        template: "welcome",
      },
    );
  }

  public async publishLoginAlert(
    user: {
      id: string;
      email: string;
      firstName: string;
    },
    loginInfo: {
      ip: string;
      userAgent: string;
      location?: string;
    },
  ): Promise<void> {
    if (!this.isConnected) {
      logger.debug("Skipping login alert event - RabbitMQ not available", {
        userId: user.id,
        email: user.email,
      });
      return;
    }
    await this.publish(
      config.rabbitmq.exchanges.notifications,
      "email.login_alert",
      {
        eventType: "email.login_alert",
        userId: user.id,
        email: user.email,
        firstName: user.firstName,
        loginInfo,
        template: "login-alert",
      },
    );
  }

  private generateCorrelationId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  public async getQueueInfo(queue: string): Promise<any> {
    if (!this.channel || !this.isConnected) {
      logger.warn("RabbitMQ not available, cannot get queue info", { queue });
      return { messageCount: 0, consumerCount: 0 };
    }

    try {
      const queueInfo = await this.channel.checkQueue(queue);
      return queueInfo;
    } catch (error) {
      logger.error("Failed to get queue info", {
        queue,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }

  public async purgeQueue(queue: string): Promise<{ messageCount: number }> {
    if (!this.channel || !this.isConnected) {
      logger.warn("RabbitMQ not available, cannot purge queue", { queue });
      return { messageCount: 0 };
    }

    try {
      const result = await this.channel.purgeQueue(queue);
      logger.info("Queue purged", { queue, messageCount: result.messageCount });
      return result;
    } catch (error) {
      logger.error("Failed to purge queue", {
        queue,
        error: error instanceof Error ? error.message : error,
      });
      throw error;
    }
  }
}

// Export singleton instance
const rabbitmqService = RabbitMQService.getInstance();
export const rabbitmqClient = rabbitmqService;
export { rabbitmqService };
export default rabbitmqService;
