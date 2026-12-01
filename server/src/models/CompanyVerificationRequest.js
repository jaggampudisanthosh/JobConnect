import mongoose from 'mongoose';
import { privateCloudinaryAssetSchema } from './shared/subSchemas.js';

const { Schema } = mongoose;

const companyVerificationRequestSchema = new Schema(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    submittedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    submittedSnapshot: {
      type: Schema.Types.Mixed,
      required: true,
    },
    supportingDocuments: [privateCloudinaryAssetSchema],
    status: {
      type: String,
      required: true,
      enum: ['pending', 'under_review', 'approved', 'rejected'],
      default: 'pending',
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    reviewedAt: {
      type: Date,
    },
    decisionNotes: {
      type: String,
      trim: true,
      maxlength: 1500,
    },
  },
  {
    collection: 'company_verification_requests',
    timestamps: true,
  },
);

companyVerificationRequestSchema.index({ companyId: 1, createdAt: -1 });
companyVerificationRequestSchema.index({ status: 1, createdAt: 1 });

export const CompanyVerificationRequest = mongoose.model(
  'CompanyVerificationRequest',
  companyVerificationRequestSchema,
);
