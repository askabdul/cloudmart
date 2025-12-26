// Notification Service Types - CloudMart E-commerce Platform

export interface NotificationMessage {
  id: string;
  type: NotificationType;
  recipient: Recipient;
  subject?: string;
  content: string;
  templateId?: string;
  templateData?: Record<string, any>;
  priority: Priority;
  scheduledAt?: Date;
  expiresAt?: Date;
  metadata?: Record<string, any>;
  retryCount?: number;
  maxRetries?: number;
  createdAt: Date;
  updatedAt?: Date;
}

export interface Recipient {
  id?: string;
  email?: string;
  phone?: string;
  deviceToken?: string;
  webhookUrl?: string;
  name?: string;
  preferences?: NotificationPreferences;
}

export interface NotificationPreferences {
  email: boolean;
  sms: boolean;
  push: boolean;
  webhook: boolean;
  frequency?: "immediate" | "daily" | "weekly";
  timezone?: string;
}

export enum NotificationType {
  EMAIL = "email",
  SMS = "sms",
  PUSH = "push",
  WEBHOOK = "webhook",
}

export enum Priority {
  LOW = "low",
  NORMAL = "normal",
  HIGH = "high",
  URGENT = "urgent",
}

export enum NotificationStatus {
  PENDING = "pending",
  PROCESSING = "processing",
  SENT = "sent",
  DELIVERED = "delivered",
  FAILED = "failed",
  EXPIRED = "expired",
  CANCELLED = "cancelled",
}

export interface NotificationResult {
  id: string;
  status: NotificationStatus;
  sentAt?: Date;
  deliveredAt?: Date;
  error?: string;
  providerResponse?: any;
  attempts: number;
}

export interface EmailNotification extends NotificationMessage {
  type: NotificationType.EMAIL;
  recipient: {
    email: string;
    name?: string;
  };
  subject: string;
  html?: string;
  text?: string;
  attachments?: EmailAttachment[];
  replyTo?: string;
  cc?: string[];
  bcc?: string[];
}

export interface EmailAttachment {
  filename: string;
  content: Buffer | string;
  contentType?: string;
  encoding?: string;
  cid?: string;
}

export interface SMSNotification extends NotificationMessage {
  type: NotificationType.SMS;
  recipient: {
    phone: string;
    name?: string;
  };
  content: string;
  mediaUrl?: string[];
}

export interface PushNotification extends NotificationMessage {
  type: NotificationType.PUSH;
  recipient: {
    deviceToken: string;
    platform?: "ios" | "android" | "web";
  };
  title: string;
  body: string;
  icon?: string;
  image?: string;
  badge?: number;
  sound?: string;
  clickAction?: string;
  data?: Record<string, any>;
}

export interface WebhookNotification extends NotificationMessage {
  type: NotificationType.WEBHOOK;
  recipient: {
    webhookUrl: string;
  };
  method: "POST" | "PUT" | "PATCH";
  headers?: Record<string, string>;
  payload: Record<string, any>;
  signature?: string;
}

export interface NotificationTemplate {
  id: string;
  name: string;
  type: NotificationType;
  subject?: string;
  content: string;
  variables: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationEvent {
  id: string;
  eventType: string;
  source: string;
  userId?: string;
  orderId?: string;
  productId?: string;
  data: Record<string, any>;
  timestamp: Date;
  processed: boolean;
}

// Queue Message Types
export interface QueueMessage {
  messageId: string;
  notification: NotificationMessage;
  attempts: number;
  timestamp: Date;
  priority: Priority;
}

export interface BatchNotification {
  batchId: string;
  notifications: NotificationMessage[];
  totalCount: number;
  processedCount: number;
  successCount: number;
  failureCount: number;
  createdAt: Date;
  completedAt?: Date;
}

// Provider Response Types
export interface EmailProviderResponse {
  messageId: string;
  accepted: string[];
  rejected: string[];
  pending: string[];
  response: string;
}

export interface SMSProviderResponse {
  sid: string;
  status: string;
  errorCode?: string;
  errorMessage?: string;
}

export interface PushProviderResponse {
  multicastId?: number;
  success: number;
  failure: number;
  results: Array<{
    messageId?: string;
    registrationId?: string;
    error?: string;
  }>;
}

export interface WebhookProviderResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: any;
  responseTime: number;
}

// Configuration Types
export interface NotificationConfig {
  retryAttempts: number;
  retryDelay: number;
  batchSize: number;
  rateLimit: {
    maxPerMinute: number;
    maxPerHour: number;
  };
}

export interface ProviderConfig {
  email: {
    provider: "smtp" | "sendgrid" | "mailgun" | "ses";
    config: Record<string, any>;
  };
  sms: {
    provider: "twilio" | "nexmo" | "sns";
    config: Record<string, any>;
  };
  push: {
    provider: "fcm" | "apns";
    config: Record<string, any>;
  };
}

// Service Interface Types
export interface NotificationService {
  send(notification: NotificationMessage): Promise<NotificationResult>;
  sendBatch(notifications: NotificationMessage[]): Promise<BatchNotification>;
  getStatus(notificationId: string): Promise<NotificationResult>;
  cancel(notificationId: string): Promise<boolean>;
  retry(notificationId: string): Promise<NotificationResult>;
}

export interface QueueService {
  publish(queue: string, message: QueueMessage): Promise<void>;
  consume(
    queue: string,
    handler: (message: QueueMessage) => Promise<void>,
  ): Promise<void>;
  acknowledge(message: QueueMessage): Promise<void>;
  reject(message: QueueMessage, requeue?: boolean): Promise<void>;
}

// Analytics Types
export interface NotificationAnalytics {
  totalSent: number;
  totalDelivered: number;
  totalFailed: number;
  deliveryRate: number;
  averageDeliveryTime: number;
  byType: Record<
    NotificationType,
    {
      sent: number;
      delivered: number;
      failed: number;
      rate: number;
    }
  >;
  byPriority: Record<
    Priority,
    {
      sent: number;
      delivered: number;
      failed: number;
    }
  >;
  timeRange: {
    start: Date;
    end: Date;
  };
}

// Error Types
export class NotificationError extends Error {
  public readonly code: string;
  public readonly type: NotificationType;
  public readonly retryable: boolean;
  public readonly details?: Record<string, any>;

  constructor(
    message: string,
    code: string,
    type: NotificationType,
    retryable: boolean = true,
    details?: Record<string, any>,
  ) {
    super(message);
    this.name = "NotificationError";
    this.code = code;
    this.type = type;
    this.retryable = retryable;
    this.details = details;
  }
}

export class ProviderError extends NotificationError {
  constructor(
    message: string,
    provider: string,
    type: NotificationType,
    retryable: boolean = true,
    details?: Record<string, any>,
  ) {
    super(
      message,
      `PROVIDER_ERROR_${provider.toUpperCase()}`,
      type,
      retryable,
      details,
    );
    this.name = "ProviderError";
  }
}

export class RateLimitError extends NotificationError {
  constructor(type: NotificationType, resetTime?: Date) {
    super("Rate limit exceeded", "RATE_LIMIT_EXCEEDED", type, true, {
      resetTime,
    });
    this.name = "RateLimitError";
  }
}

// Express Request Extensions
import { Request } from "express";

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
  };
  apiKey?: string;
}

// Health Check Types
export interface HealthStatus {
  status: "healthy" | "unhealthy" | "degraded";
  timestamp: string;
  service: string;
  version: string;
  uptime: number;
  checks: {
    rabbitmq: HealthCheck;
    email: HealthCheck;
    sms: HealthCheck;
    storage: HealthCheck;
  };
  metrics?: {
    messagesProcessed: number;
    messagesInQueue: number;
    averageProcessingTime: number;
    errorRate: number;
  };
}

export interface HealthCheck {
  status: "pass" | "fail" | "warn";
  responseTime?: number;
  error?: string;
  details?: Record<string, any>;
}
