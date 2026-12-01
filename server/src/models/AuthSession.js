import mongoose from 'mongoose';

const { Schema } = mongoose;

const authSessionSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
    },
    familyId: {
      type: String,
      required: true,
      trim: true,
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: 512,
    },
    ipAddress: {
      type: String,
      trim: true,
      maxlength: 64,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
    },
    revokedReason: {
      type: String,
      enum: [
        'logout',
        'rotated',
        'reuse_detected',
        'password_changed',
        'account_suspended',
        'admin_revoked',
      ],
    },
    replacedBySessionId: {
      type: Schema.Types.ObjectId,
      ref: 'AuthSession',
    },
  },
  {
    collection: 'auth_sessions',
    timestamps: true,
  },
);

authSessionSchema.index({ tokenHash: 1 }, { unique: true });
authSessionSchema.index({ userId: 1, familyId: 1 });
authSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthSession = mongoose.model('AuthSession', authSessionSchema);
