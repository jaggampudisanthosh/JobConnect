import mongoose from 'mongoose';
import { USER_ROLES } from './shared/constants.js';

const { Schema } = mongoose;

const auditLogSchema = new Schema(
  {
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    actorRole: {
      type: String,
      required: true,
      enum: USER_ROLES,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    resourceType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    resourceId: {
      type: Schema.Types.ObjectId,
    },
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
    },
    outcome: {
      type: String,
      required: true,
      enum: ['success', 'denied', 'failure'],
      default: 'success',
    },
    metadata: {
      type: Schema.Types.Mixed,
    },
    ipAddress: {
      type: String,
      trim: true,
      maxlength: 64,
    },
  },
  {
    collection: 'audit_logs',
    timestamps: true,
  },
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });
auditLogSchema.index({ resourceType: 1, resourceId: 1, createdAt: -1 });
auditLogSchema.index({ companyId: 1, createdAt: -1 });

const blockImmutableMutation = function () {
  throw new Error('AuditLog records are immutable and cannot be modified or deleted.');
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
  auditLogSchema.pre(hook, blockImmutableMutation);
}

export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
