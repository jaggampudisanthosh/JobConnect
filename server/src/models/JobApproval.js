import mongoose from 'mongoose';

const { Schema } = mongoose;

const jobApprovalSchema = new Schema(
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
    submittedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    isFirstCompanyJob: {
      type: Boolean,
      default: false,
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
    collection: 'job_approvals',
    timestamps: true,
  },
);

jobApprovalSchema.index({ status: 1, createdAt: 1 });
jobApprovalSchema.index({ jobId: 1, createdAt: -1 });
jobApprovalSchema.index({ companyId: 1 });

export const JobApproval = mongoose.model('JobApproval', jobApprovalSchema);
