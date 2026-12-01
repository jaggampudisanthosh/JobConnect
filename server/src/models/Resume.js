import mongoose from 'mongoose';
import { ALLOWED_RESUME_MIME_TYPES, MAX_RESUME_BYTES } from './shared/constants.js';

const { Schema } = mongoose;

const resumeSchema = new Schema(
  {
    candidateId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    profileId: {
      type: Schema.Types.ObjectId,
      ref: 'CandidateProfile',
      required: true,
    },
    storageProvider: {
      type: String,
      enum: ['cloudinary'],
      default: 'cloudinary',
      required: true,
    },
    cloudinaryPublicId: {
      type: String,
      required: [true, 'Private Cloudinary public ID is required'],
      trim: true,
    },
    cloudinaryAssetId: {
      type: String,
      trim: true,
    },
    resourceType: {
      type: String,
      enum: ['raw', 'image'],
      default: 'raw',
      required: true,
    },
    deliveryType: {
      type: String,
      enum: ['authenticated', 'private'],
      default: 'authenticated',
      required: true,
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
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
    isActive: {
      type: Boolean,
      default: true,
    },
    archivedAt: {
      type: Date,
    },
  },
  {
    collection: 'resumes',
    timestamps: true,
  },
);

resumeSchema.index({ candidateId: 1, isActive: 1 });
resumeSchema.index({ cloudinaryPublicId: 1 }, { unique: true });

export const Resume = mongoose.model('Resume', resumeSchema);
