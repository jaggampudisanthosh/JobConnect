import mongoose from 'mongoose';
import { privateCloudinaryAssetSchema } from './shared/subSchemas.js';

const { Schema } = mongoose;

const companyAppealSchema = new Schema(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    verificationRequestId: {
      type: Schema.Types.ObjectId,
      ref: 'CompanyVerificationRequest',
    },
    submittedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    appealType: {
      type: String,
      required: true,
      enum: ['rejection_appeal', 'suspension_appeal'],
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 3000,
    },
    supportingDocuments: [privateCloudinaryAssetSchema],
    isLateAppeal: {
      type: Boolean,
      default: false,
    },
    lateAppealPermissionId: {
      type: Schema.Types.ObjectId,
      ref: 'LateAppealPermissionRequest',
    },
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
    collection: 'company_appeals',
    timestamps: true,
  },
);

companyAppealSchema.index({ companyId: 1, createdAt: -1 });
companyAppealSchema.index({ status: 1, createdAt: 1 });

export const CompanyAppeal = mongoose.model('CompanyAppeal', companyAppealSchema);
