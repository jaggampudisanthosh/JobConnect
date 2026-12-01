import mongoose from 'mongoose';

const { Schema } = mongoose;

const securityEventSchema = new Schema(
  {
    eventType: {
      type: String,
      required: true,
      enum: [
        'refresh_token_reuse',
        'csrf_failure',
        'rate_limit_exceeded',
        'unauthorized_resume_access',
        'suspended_login_attempt',
        'admin_seed_execution',
        'account_lockout',
        'login_failed',
        'session_revoked',
        'password_reset',
        'account_suspended',
        'account_reactivated',
      ],
    },
    severity: {
      type: String,
      required: true,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'medium',
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    ipAddress: {
      type: String,
      trim: true,
      maxlength: 64,
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: 512,
    },
    route: {
      type: String,
      trim: true,
      maxlength: 256,
    },
    details: {
      type: Schema.Types.Mixed,
    },
    resolved: {
      type: Boolean,
      default: false,
    },
    resolvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    resolvedAt: {
      type: Date,
    },
  },
  {
    collection: 'security_events',
    timestamps: true,
  },
);

securityEventSchema.index({ createdAt: -1 });
securityEventSchema.index({ eventType: 1, createdAt: -1 });
securityEventSchema.index({ severity: 1, resolved: 1, createdAt: -1 });
securityEventSchema.index({ userId: 1, createdAt: -1 });

export const SecurityEvent = mongoose.model('SecurityEvent', securityEventSchema);
