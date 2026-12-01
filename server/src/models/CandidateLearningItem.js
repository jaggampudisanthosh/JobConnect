import mongoose from 'mongoose';

const { Schema } = mongoose;

const candidateLearningItemSchema = new Schema(
  {
    candidateId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    resourceId: {
      type: Schema.Types.ObjectId,
      ref: 'LearningResource',
      required: true,
    },
    targetSkillName: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 80,
    },
    status: {
      type: String,
      required: true,
      enum: ['saved', 'in_progress', 'completed'],
      default: 'saved',
    },
    progressPercent: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  {
    collection: 'candidate_learning_items',
    timestamps: true,
  },
);

candidateLearningItemSchema.index({ candidateId: 1, resourceId: 1 }, { unique: true });
candidateLearningItemSchema.index({ candidateId: 1, status: 1 });

export const CandidateLearningItem = mongoose.model(
  'CandidateLearningItem',
  candidateLearningItemSchema,
);
