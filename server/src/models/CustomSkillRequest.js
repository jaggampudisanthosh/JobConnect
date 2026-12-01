import mongoose from 'mongoose';

const { Schema } = mongoose;

const customSkillRequestSchema = new Schema(
  {
    requestedName: {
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
    category: {
      type: String,
      trim: true,
      maxlength: 80,
    },
    requestedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    requestedByRole: {
      type: String,
      enum: ['candidate', 'recruiter'],
      required: true,
    },
    justification: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'merged'],
      default: 'pending',
      required: true,
    },
    mappedSkillId: {
      type: Schema.Types.ObjectId,
      ref: 'Skill',
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    reviewedAt: {
      type: Date,
    },
    reviewNote: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  {
    collection: 'custom_skill_requests',
    timestamps: true,
  },
);

customSkillRequestSchema.index({ status: 1, createdAt: 1 });
customSkillRequestSchema.index({ normalizedName: 1, status: 1 });

export const CustomSkillRequest = mongoose.model('CustomSkillRequest', customSkillRequestSchema);
