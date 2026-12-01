import mongoose from 'mongoose';
import { EMAIL_REGEX } from './shared/constants.js';

const { Schema } = mongoose;

const emailDeliveryRecordSchema = new Schema(
  {
    recipientEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: [EMAIL_REGEX, 'Invalid recipient email'],
    },
    recipientUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    notificationId: {
      type: Schema.Types.ObjectId,
      ref: 'Notification',
    },
    templateKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    provider: {
      type: String,
      enum: ['resend'],
      default: 'resend',
      required: true,
    },
    providerMessageId: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      required: true,
      enum: ['queued', 'sent', 'failed', 'bounced'],
      default: 'queued',
    },
    errorMessage: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    attempts: {
      type: Number,
      min: 0,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      min: 1,
      default: 3,
    },
    nextRetryAt: {
      type: Date,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    payloadSnapshot: {
      type: Schema.Types.Mixed,
    },
    sentAt: {
      type: Date,
    },
  },
  {
    collection: 'email_delivery_records',
    timestamps: true,
  },
);

emailDeliveryRecordSchema.index({ recipientUserId: 1, createdAt: -1 });
emailDeliveryRecordSchema.index({ status: 1, nextRetryAt: 1, createdAt: -1 });
emailDeliveryRecordSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export const EmailDeliveryRecord = mongoose.model(
  'EmailDeliveryRecord',
  emailDeliveryRecordSchema,
);
