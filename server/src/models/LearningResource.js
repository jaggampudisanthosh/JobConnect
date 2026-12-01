import mongoose from 'mongoose';
import { isValidHttpUrl } from './shared/constants.js';

const { Schema } = mongoose;

const learningResourceSchema = new Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    provider: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    url: {
      type: String,
      required: true,
      trim: true,
      validate: { validator: isValidHttpUrl, message: 'Invalid learning resource URL' },
    },
    skillIds: [{ type: Schema.Types.ObjectId, ref: 'Skill' }],
    skillNames: [{ type: String, trim: true, lowercase: true }],
    difficulty: {
      type: String,
      enum: ['beginner', 'intermediate', 'advanced'],
      default: 'beginner',
    },
    resourceType: {
      type: String,
      enum: ['course', 'documentation', 'video', 'project', 'article'],
      default: 'course',
    },
    estimatedHours: {
      type: Number,
      min: 0,
    },
    isFree: {
      type: Boolean,
      default: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    collection: 'learning_resources',
    timestamps: true,
  },
);

learningResourceSchema.index({ skillNames: 1, isActive: 1 });
learningResourceSchema.index({ skillIds: 1, isActive: 1 });

export const LearningResource = mongoose.model('LearningResource', learningResourceSchema);
