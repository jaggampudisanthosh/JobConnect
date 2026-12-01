import mongoose from 'mongoose';
import {
  ALLOWED_RESUME_MIME_TYPES,
  APPLICATION_STATUSES,
  MAX_RESUME_BYTES,
} from './shared/constants.js';
import {
  eligibilityWarningSchema,
  matchingBreakdownSchema,
  matchingWeightsSchema,
} from './shared/subSchemas.js';

const { Schema } = mongoose;

const resumeSnapshotSchema = new Schema(
  {
    resumeId: {
      type: Schema.Types.ObjectId,
      ref: 'Resume',
      required: true,
    },
    cloudinaryPublicId: {
      type: String,
      required: true,
      trim: true,
    },
    resourceType: {
      type: String,
      enum: ['raw', 'image'],
      required: true,
    },
    deliveryType: {
      type: String,
      enum: ['authenticated', 'private'],
      required: true,
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
    },
    mimeType: {
      type: String,
      required: true,
      enum: ALLOWED_RESUME_MIME_TYPES,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_RESUME_BYTES,
    },
    version: {
      type: Number,
      min: 1,
      default: 1,
    },
    capturedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  { _id: false },
);

const matchingSnapshotSchema = new Schema(
  {
    totalScore: { type: Number, required: true, min: 0, max: 100 },
    weights: { type: matchingWeightsSchema, required: true, default: () => ({}) },
    breakdown: { type: matchingBreakdownSchema, required: true },
    matchedMandatorySkills: [{ type: String, trim: true }],
    missingMandatorySkills: [{ type: String, trim: true }],
    matchedPreferredSkills: [{ type: String, trim: true }],
    missingPreferredSkills: [{ type: String, trim: true }],
    unspecifiedFullPointCategories: [{ type: String, trim: true }],
  },
  { _id: false },
);

const eligibilitySnapshotSchema = new Schema(
  {
    isEligible: { type: Boolean, required: true },
    warnings: [eligibilityWarningSchema],
    acknowledgedWarning: { type: Boolean, default: false },
  },
  { _id: false },
);

const timelineEventSchema = new Schema(
  {
    previousStatus: { type: String, enum: [...APPLICATION_STATUSES, null], default: null },
    status: { type: String, required: true, enum: APPLICATION_STATUSES },
    note: { type: String, trim: true, maxlength: 1000 },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const applicationSchema = new Schema(
  {
    jobId: {
      type: Schema.Types.ObjectId,
      ref: 'Job',
      required: true,
      immutable: true,
    },
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      immutable: true,
    },
    candidateId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    status: {
      type: String,
      required: true,
      enum: APPLICATION_STATUSES,
      default: 'applied',
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
    coverLetter: {
      type: String,
      trim: true,
      maxlength: 4000,
      immutable: true,
    },
    jobSnapshot: {
      type: Schema.Types.Mixed,
      immutable: true,
    },
    candidateProfileSnapshot: {
      type: Schema.Types.Mixed,
      required: true,
      immutable: true,
    },
    resumeSnapshot: {
      type: resumeSnapshotSchema,
      required: true,
      immutable: true,
    },
    matchingSnapshot: {
      type: matchingSnapshotSchema,
      required: true,
      immutable: true,
    },
    eligibilitySnapshot: {
      type: eligibilitySnapshotSchema,
      required: true,
      immutable: true,
    },
    timeline: {
      type: [timelineEventSchema],
      default: [],
    },
    withdrawnAt: {
      type: Date,
    },
  },
  {
    collection: 'applications',
    timestamps: true,
  },
);

applicationSchema.index(
  { jobId: 1, candidateId: 1 },
  { unique: true, partialFilterExpression: { isActive: true } },
);
applicationSchema.index({ candidateId: 1, createdAt: -1 });
applicationSchema.index({ jobId: 1, status: 1, 'matchingSnapshot.totalScore': -1 });
applicationSchema.index({ companyId: 1, status: 1 });
applicationSchema.index({ createdAt: -1 });
applicationSchema.index({ status: 1, createdAt: -1 });

export const Application = mongoose.model('Application', applicationSchema);
