import mongoose from 'mongoose';
import { CANDIDATE_WORK_MODES, JOB_TYPES } from './shared/constants.js';

const { Schema } = mongoose;

const savedSearchSchema = new Schema(
  {
    candidateId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    filters: {
      keyword: { type: String, trim: true, maxlength: 120 },
      location: { type: String, trim: true, maxlength: 120 },
      workMode: { type: String, enum: [...CANDIDATE_WORK_MODES, ''] },
      jobType: { type: String, enum: [...JOB_TYPES, ''] },
      experienceLevel: { type: String, trim: true, maxlength: 40 },
    },
    alertEnabled: {
      type: Boolean,
      default: false,
    },
    lastAlertedAt: {
      type: Date,
    },
    alertedJobIds: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Job',
      },
    ],
  },
  {
    collection: 'saved_searches',
    timestamps: true,
  },
);

savedSearchSchema.index({ candidateId: 1, createdAt: -1 });
savedSearchSchema.index({ alertEnabled: 1, updatedAt: -1 });

export const SavedSearch = mongoose.model('SavedSearch', savedSearchSchema);
