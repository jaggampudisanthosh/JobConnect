import mongoose from 'mongoose';
import { ACCOUNT_STATUSES, EMAIL_REGEX, USER_ROLES } from './shared/constants.js';

const { Schema } = mongoose;

const userSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, 'User name is required'],
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      trim: true,
      lowercase: true,
      match: [EMAIL_REGEX, 'Invalid email format'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
      select: false,
    },
    role: {
      type: String,
      required: true,
      enum: USER_ROLES,
      default: 'candidate',
    },
    accountStatus: {
      type: String,
      required: true,
      enum: ACCOUNT_STATUSES,
      default: 'active',
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    emailVerificationTokenHash: {
      type: String,
      select: false,
    },
    emailVerificationExpiresAt: {
      type: Date,
    },
    passwordResetTokenHash: {
      type: String,
      select: false,
    },
    passwordResetExpiresAt: {
      type: Date,
    },
    suspensionReason: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    suspendedAt: {
      type: Date,
    },
    suspendedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    lastLoginAt: {
      type: Date,
    },
    notificationPreferences: {
      inAppEnabled: { type: Boolean, default: true },
      emailEnabled: { type: Boolean, default: true },
      jobAlertsEmailEnabled: { type: Boolean, default: true },
    },
  },
  {
    collection: 'users',
    timestamps: true,
  },
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1, accountStatus: 1, createdAt: -1 });
userSchema.index({ createdAt: -1 });

export const User = mongoose.model('User', userSchema);
