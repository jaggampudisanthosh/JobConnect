import mongoose from 'mongoose';
import {
  COMPANY_SIZES,
  COMPANY_VERIFICATION_STATUSES,
  isValidHttpUrl,
} from './shared/constants.js';
import { privateCloudinaryAssetSchema } from './shared/subSchemas.js';

const { Schema } = mongoose;

const companySchema = new Schema(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    slug: {
      type: String,
      required: [true, 'Company slug is required'],
      trim: true,
      lowercase: true,
      maxlength: 140,
    },
    industry: {
      type: String,
      required: [true, 'Industry is required'],
      trim: true,
      maxlength: 100,
    },
    size: {
      type: String,
      enum: COMPANY_SIZES,
    },
    location: {
      type: String,
      required: [true, 'Company location is required'],
      trim: true,
      maxlength: 160,
    },
    website: {
      type: String,
      trim: true,
      validate: { validator: isValidHttpUrl, message: 'Invalid company website URL' },
    },
    description: {
      type: String,
      required: [true, 'Company description is required'],
      trim: true,
      maxlength: 4000,
    },
    logo: {
      type: privateCloudinaryAssetSchema,
    },
    businessDetails: {
      registrationNumber: { type: String, trim: true, maxlength: 80 },
      foundedYear: { type: Number, min: 1800, max: 2100 },
      contactEmail: { type: String, trim: true, lowercase: true, maxlength: 160 },
      contactPhone: { type: String, trim: true, maxlength: 40 },
    },
    verificationStatus: {
      type: String,
      required: true,
      enum: COMPANY_VERIFICATION_STATUSES,
      default: 'pending',
    },
    isTrustedForAutoPublish: {
      type: Boolean,
      default: false,
    },
    firstJobApprovedAt: {
      type: Date,
    },
    verifiedAt: {
      type: Date,
    },
    verifiedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    suspensionReason: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    appealDeadlineAt: {
      type: Date,
    },
    lateAppealAllowedUntil: {
      type: Date,
    },
  },
  {
    collection: 'companies',
    timestamps: true,
  },
);

companySchema.index({ slug: 1 }, { unique: true });
companySchema.index({ ownerId: 1 });
companySchema.index({ verificationStatus: 1, createdAt: -1 });

export const Company = mongoose.model('Company', companySchema);
