import mongoose from 'mongoose';

const { Schema } = mongoose;

const backgroundJobLockSchema = new Schema(
  {
    lockName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    ownerInstanceId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    lockedUntil: {
      type: Date,
      required: true,
    },
  },
  {
    collection: 'background_job_locks',
    timestamps: true,
  },
);

backgroundJobLockSchema.index({ lockName: 1 }, { unique: true });

export const BackgroundJobLock = mongoose.model('BackgroundJobLock', backgroundJobLockSchema);
