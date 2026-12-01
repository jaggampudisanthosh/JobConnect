import mongoose from 'mongoose';

const { Schema } = mongoose;

const jobEditRequestSchema = new Schema(
  {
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
    requestedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    proposedChanges: {
      type: Schema.Types.Mixed,
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    status: {
      type: String,
      required: true,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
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
      maxlength: 1000,
    },
  },
  {
    collection: 'job_edit_requests',
    timestamps: true,
  },
);

jobEditRequestSchema.index({ jobId: 1, status: 1 });
jobEditRequestSchema.index({ companyId: 1, createdAt: -1 });

export const JobEditRequest = mongoose.model('JobEditRequest', jobEditRequestSchema);
