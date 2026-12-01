import mongoose from 'mongoose';

const { Schema } = mongoose;

const companyOwnershipTransferSchema = new Schema(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    fromUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    toUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    initiatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      required: true,
      enum: ['pending', 'completed', 'cancelled', 'rejected'],
      default: 'pending',
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    completedAt: {
      type: Date,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    collection: 'company_ownership_transfers',
    timestamps: true,
  },
);

companyOwnershipTransferSchema.index({ companyId: 1, status: 1 });

export const CompanyOwnershipTransfer = mongoose.model(
  'CompanyOwnershipTransfer',
  companyOwnershipTransferSchema,
);
