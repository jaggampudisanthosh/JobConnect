import mongoose from 'mongoose';
import { MATCHING_WEIGHTS } from './constants.js';

const { Schema } = mongoose;

export const skillRefSchema = new Schema(
  {
    skillId: {
      type: Schema.Types.ObjectId,
      ref: 'Skill',
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    normalizedName: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 80,
    },
  },
  { _id: false },
);

export const privateCloudinaryAssetSchema = new Schema(
  {
    assetId: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    cloudinaryPublicId: {
      type: String,
      required: true,
      trim: true,
    },
    resourceType: {
      type: String,
      enum: ['raw', 'image'],
      default: 'raw',
    },
    deliveryType: {
      type: String,
      enum: ['authenticated', 'private'],
      default: 'authenticated',
      required: true,
    },
    fileName: {
      type: String,
      trim: true,
    },
    mimeType: {
      type: String,
      trim: true,
    },
    sizeBytes: {
      type: Number,
      min: 1,
    },
    uploadedAt: {
      type: Date,
    },
  },
  { _id: false },
);

export const matchingWeightsSchema = new Schema(
  {
    mandatorySkills: {
      type: Number,
      required: true,
      default: MATCHING_WEIGHTS.mandatorySkills,
      enum: [MATCHING_WEIGHTS.mandatorySkills],
    },
    preferredSkills: {
      type: Number,
      required: true,
      default: MATCHING_WEIGHTS.preferredSkills,
      enum: [MATCHING_WEIGHTS.preferredSkills],
    },
    experience: {
      type: Number,
      required: true,
      default: MATCHING_WEIGHTS.experience,
      enum: [MATCHING_WEIGHTS.experience],
    },
    education: {
      type: Number,
      required: true,
      default: MATCHING_WEIGHTS.education,
      enum: [MATCHING_WEIGHTS.education],
    },
    locationWorkMode: {
      type: Number,
      required: true,
      default: MATCHING_WEIGHTS.locationWorkMode,
      enum: [MATCHING_WEIGHTS.locationWorkMode],
    },
  },
  { _id: false },
);

export const matchingBreakdownSchema = new Schema(
  {
    mandatorySkills: {
      type: Number,
      required: true,
      min: 0,
      max: MATCHING_WEIGHTS.mandatorySkills,
    },
    preferredSkills: {
      type: Number,
      required: true,
      min: 0,
      max: MATCHING_WEIGHTS.preferredSkills,
    },
    experience: {
      type: Number,
      required: true,
      min: 0,
      max: MATCHING_WEIGHTS.experience,
    },
    education: {
      type: Number,
      required: true,
      min: 0,
      max: MATCHING_WEIGHTS.education,
    },
    locationWorkMode: {
      type: Number,
      required: true,
      min: 0,
      max: MATCHING_WEIGHTS.locationWorkMode,
    },
  },
  { _id: false },
);

export const eligibilityWarningSchema = new Schema(
  {
    criterion: { type: String, required: true, trim: true, maxlength: 80 },
    expected: { type: String, trim: true, maxlength: 160 },
    actual: { type: String, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 400 },
  },
  { _id: false },
);
