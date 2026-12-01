import mongoose from 'mongoose';
import {
  EDUCATION_LEVELS,
  EXPERIENCE_LEVELS,
  JOB_APPROVAL_STATES,
  JOB_STATUSES,
  JOB_TYPES,
  JOB_VISIBILITY_STATES,
  WORK_MODES,
} from './shared/constants.js';
import { skillRefSchema } from './shared/subSchemas.js';

const { Schema } = mongoose;

const jobSchema = new Schema(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    assignedHiringManagers: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    title: {
      type: String,
      required: [true, 'Job title is required'],
      trim: true,
      minlength: 3,
      maxlength: 140,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 180,
    },
    description: {
      type: String,
      required: [true, 'Job description is required'],
      trim: true,
      maxlength: 8000,
    },
    mandatorySkills: [skillRefSchema],
    preferredSkills: [skillRefSchema],
    minExperienceYears: {
      type: Number,
      min: 0,
      max: 60,
    },
    maxExperienceYears: {
      type: Number,
      min: 0,
      max: 60,
      validate: {
        validator(value) {
          if (value == null || this.minExperienceYears == null) return true;
          return value >= this.minExperienceYears;
        },
        message: 'maxExperienceYears must be greater than or equal to minExperienceYears',
      },
    },
    requiredEducationLevel: {
      type: String,
      enum: EDUCATION_LEVELS,
      default: 'unspecified',
    },
    experienceLevel: {
      type: String,
      enum: EXPERIENCE_LEVELS,
      default: 'unspecified',
    },
    qualifications: [{ type: String, trim: true, maxlength: 240 }],
    location: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    workMode: {
      type: String,
      enum: WORK_MODES,
      default: 'unspecified',
    },
    jobType: {
      type: String,
      required: true,
      enum: JOB_TYPES,
    },
    salaryRange: {
      min: { type: Number, min: 0 },
      max: {
        type: Number,
        min: 0,
        validate: {
          validator(value) {
            if (value == null || this.salaryRange?.min == null) return true;
            return value >= this.salaryRange.min;
          },
          message: 'salaryRange.max must be greater than or equal to salaryRange.min',
        },
      },
      currency: { type: String, trim: true, uppercase: true, default: 'INR', maxlength: 10 },
      period: { type: String, enum: ['hourly', 'monthly', 'yearly'], default: 'yearly' },
    },
    status: {
      type: String,
      required: true,
      enum: JOB_STATUSES,
      default: 'draft',
    },
    approvalState: {
      type: String,
      required: true,
      enum: JOB_APPROVAL_STATES,
      default: 'not_required',
    },
    visibility: {
      type: String,
      required: true,
      enum: JOB_VISIBILITY_STATES,
      default: 'hidden',
    },
    applicationDeadline: {
      type: Date,
    },
    publishedAt: {
      type: Date,
    },
    closedAt: {
      type: Date,
    },
    moderationNote: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    moderatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    collection: 'jobs',
    timestamps: true,
  },
);

jobSchema.index({ companyId: 1, status: 1 });
jobSchema.index({ status: 1, visibility: 1, publishedAt: -1 });
jobSchema.index({ 'mandatorySkills.normalizedName': 1 });
jobSchema.index({ workMode: 1, jobType: 1 });
jobSchema.index({ createdAt: -1 });
jobSchema.index({ title: 'text', description: 'text', location: 'text' });

export const Job = mongoose.model('Job', jobSchema);
