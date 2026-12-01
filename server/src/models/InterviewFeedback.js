import mongoose from 'mongoose';

const { Schema } = mongoose;

const interviewFeedbackSchema = new Schema(
  {
    interviewId: {
      type: Schema.Types.ObjectId,
      ref: 'Interview',
      required: true,
    },
    applicationId: {
      type: Schema.Types.ObjectId,
      ref: 'Application',
      required: true,
    },
    reviewerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    technicalScore: {
      type: Number,
      min: 1,
      max: 5,
    },
    communicationScore: {
      type: Number,
      min: 1,
      max: 5,
    },
    problemSolvingScore: {
      type: Number,
      min: 1,
      max: 5,
    },
    cultureFitScore: {
      type: Number,
      min: 1,
      max: 5,
    },
    overallRecommendation: {
      type: String,
      required: true,
      enum: ['hire', 'hold', 'no_hire'],
    },
    strengths: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    concerns: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    summary: {
      type: String,
      trim: true,
      maxlength: 3000,
    },
    privateNotes: {
      type: String,
      trim: true,
      maxlength: 3000,
    },
  },
  {
    collection: 'interview_feedback',
    timestamps: true,
  },
);

interviewFeedbackSchema.index({ interviewId: 1, reviewerId: 1 }, { unique: true });
interviewFeedbackSchema.index({ applicationId: 1 });

export const InterviewFeedback = mongoose.model('InterviewFeedback', interviewFeedbackSchema);
