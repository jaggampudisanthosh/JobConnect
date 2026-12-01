import mongoose from 'mongoose';

const { Schema } = mongoose;

const applicationReviewSchema = new Schema(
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
    reviewerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    recommendation: {
      type: String,
      required: true,
      enum: ['strong_yes', 'yes', 'neutral', 'no', 'strong_no'],
    },
    criteriaScores: {
      technical: { type: Number, min: 1, max: 5 },
      experience: { type: Number, min: 1, max: 5 },
      cultureFit: { type: Number, min: 1, max: 5 },
    },
    privateNotes: {
      type: String,
      trim: true,
      maxlength: 3000,
    },
    isSharedWithTeam: {
      type: Boolean,
      default: true,
    },
  },
  {
    collection: 'application_reviews',
    timestamps: true,
  },
);

applicationReviewSchema.index({ applicationId: 1, reviewerId: 1 }, { unique: true });
applicationReviewSchema.index({ jobId: 1, rating: -1 });

export const ApplicationReview = mongoose.model('ApplicationReview', applicationReviewSchema);
