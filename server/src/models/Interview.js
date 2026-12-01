import mongoose from 'mongoose';
import { INTERVIEW_MODES, INTERVIEW_STATUSES, isValidHttpUrl } from './shared/constants.js';

const { Schema } = mongoose;

const interviewSchema = new Schema(
  {
    applicationId: {
      type: Schema.Types.ObjectId,
      ref: 'Application',
      required: true,
    },
    jobId: {
      type: Schema.Types.ObjectId,
      ref: 'Job',
      required: true,
    },
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    candidateId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    recruiterId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    interviewerIds: [
      {
        type: Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    scheduledAt: {
      type: Date,
      required: true,
    },
    timezone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    durationMinutes: {
      type: Number,
      required: true,
      min: 10,
      max: 480,
    },
    mode: {
      type: String,
      required: true,
      enum: INTERVIEW_MODES,
    },
    meetingLink: {
      type: String,
      trim: true,
      validate: {
        validator(value) {
          if (this.mode === 'online' && !value) return false;
          return isValidHttpUrl(value);
        },
        message: 'Valid meetingLink is required for online interviews',
      },
    },
    physicalLocation: {
      type: String,
      trim: true,
      maxlength: 300,
      validate: {
        validator(value) {
          if (this.mode === 'in-person' && (!value || !value.trim())) return false;
          return true;
        },
        message: 'physicalLocation is required for in-person interviews',
      },
    },
    instructions: {
      type: String,
      trim: true,
      maxlength: 1500,
    },
    status: {
      type: String,
      required: true,
      enum: INTERVIEW_STATUSES,
      default: 'scheduled',
    },
    cancelledReason: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    revision: {
      type: Number,
      min: 1,
      default: 1,
    },
    reminder24hSentAt: {
      type: Date,
    },
    reminder1hSentAt: {
      type: Date,
    },
  },
  {
    collection: 'interviews',
    timestamps: true,
  },
);

interviewSchema.index({ applicationId: 1, scheduledAt: -1 });
interviewSchema.index(
  { applicationId: 1 },
  { unique: true, partialFilterExpression: { status: 'scheduled' } },
);
interviewSchema.index({ candidateId: 1, scheduledAt: 1 });
interviewSchema.index({ companyId: 1, scheduledAt: 1 });
interviewSchema.index({ status: 1, scheduledAt: 1 });

export const Interview = mongoose.model('Interview', interviewSchema);
