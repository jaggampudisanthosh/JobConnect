import mongoose from 'mongoose';

const { Schema } = mongoose;

const savedJobSchema = new Schema(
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
    note: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  {
    collection: 'saved_jobs',
    timestamps: true,
  },
);

savedJobSchema.index({ candidateId: 1, jobId: 1 }, { unique: true });
savedJobSchema.index({ candidateId: 1, createdAt: -1 });

export const SavedJob = mongoose.model('SavedJob', savedJobSchema);
