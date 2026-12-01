import mongoose from 'mongoose';

const { Schema } = mongoose;

const adminLogSchema = new Schema(
  {
    adminId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    targetType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    previousState: {
      type: Schema.Types.Mixed,
    },
    newState: {
      type: Schema.Types.Mixed,
    },
    ipAddress: {
      type: String,
      trim: true,
      maxlength: 64,
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: 512,
    },
  },
  {
    collection: 'admin_logs',
    timestamps: true,
  },
);

adminLogSchema.index({ createdAt: -1 });
adminLogSchema.index({ adminId: 1, createdAt: -1 });
adminLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
adminLogSchema.index({ action: 1, createdAt: -1 });

const blockImmutableMutation = function () {
  throw new Error('AdminLog records are immutable and cannot be modified or deleted.');
};

for (const hook of [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
]) {
  adminLogSchema.pre(hook, blockImmutableMutation);
}

export const AdminLog = mongoose.model('AdminLog', adminLogSchema);
