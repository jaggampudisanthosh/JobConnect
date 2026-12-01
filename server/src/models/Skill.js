import mongoose from 'mongoose';

const { Schema } = mongoose;

const skillSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, 'Skill name is required'],
      trim: true,
      maxlength: 80,
    },
    normalizedName: {
      type: String,
      required: [true, 'Normalized skill name is required'],
      trim: true,
      lowercase: true,
      maxlength: 80,
    },
    category: {
      type: String,
      trim: true,
      maxlength: 80,
      default: 'general',
    },
    aliases: [{ type: String, trim: true, lowercase: true, maxlength: 80 }],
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
    collection: 'skills',
    timestamps: true,
  },
);

skillSchema.index({ normalizedName: 1 }, { unique: true });
skillSchema.index({ category: 1, isActive: 1 });

export const Skill = mongoose.model('Skill', skillSchema);
