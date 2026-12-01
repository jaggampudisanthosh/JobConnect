import mongoose from 'mongoose';
import {
  eligibilityWarningSchema,
  matchingBreakdownSchema,
  matchingWeightsSchema,
} from './shared/subSchemas.js';

const { Schema } = mongoose;

const jobMatchRecommendationSchema = new Schema(
  {
    candidateId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    jobId: {
      type: Schema.Types.ObjectId,
      ref: 'Job',
      required: true,
    },
    totalScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    weights: {
      type: matchingWeightsSchema,
      required: true,
      default: () => ({}),
    },
    breakdown: {
      type: matchingBreakdownSchema,
      required: true,
    },
    matchedSkills: [{ type: String, trim: true }],
    missingSkills: [{ type: String, trim: true }],
    isEligible: {
      type: Boolean,
      required: true,
    },
    eligibilityWarnings: [eligibilityWarningSchema],
    computedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    isDismissed: {
      type: Boolean,
      default: false,
    },
    isStale: {
      type: Boolean,
      default: false,
    },
  },
  {
    collection: 'job_match_recommendations',
    timestamps: true,
  },
);

jobMatchRecommendationSchema.index({ candidateId: 1, jobId: 1 }, { unique: true });
jobMatchRecommendationSchema.index({ candidateId: 1, isDismissed: 1, isStale: 1, totalScore: -1 });

export const JobMatchRecommendation = mongoose.model(
  'JobMatchRecommendation',
  jobMatchRecommendationSchema,
);
