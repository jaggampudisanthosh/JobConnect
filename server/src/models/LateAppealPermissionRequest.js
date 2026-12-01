import mongoose from 'mongoose';

const { Schema } = mongoose;

const lateAppealPermissionRequestSchema = new Schema(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    requestedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    originalDecisionAt: {
      type: Date,
      required: true,
    },
    reasonForDelay: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    status: {
      type: String,
      required: true,
      enum: ['pending', 'approved', 'denied'],
      default: 'pending',
    },
    grantedUntil: {
      type: Date,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    reviewedAt: {
      type: Date,
    },
    reviewNote: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
  },
  {
    collection: 'late_appeal_permission_requests',
    timestamps: true,
  },
);

lateAppealPermissionRequestSchema.index({ companyId: 1, createdAt: -1 });
lateAppealPermissionRequestSchema.index({ status: 1, createdAt: 1 });

export const LateAppealPermissionRequest = mongoose.model(
  'LateAppealPermissionRequest',
  lateAppealPermissionRequestSchema,
);
