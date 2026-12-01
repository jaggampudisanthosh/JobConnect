import mongoose from 'mongoose';
import { COMPANY_MEMBER_ROLES } from './shared/constants.js';

const { Schema } = mongoose;

const companyMembershipSchema = new Schema(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      required: true,
      enum: COMPANY_MEMBER_ROLES,
      default: 'recruiter',
    },
    status: {
      type: String,
      required: true,
      enum: ['active', 'removed'],
      default: 'active',
    },
    invitedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: 'company_memberships',
    timestamps: true,
  },
);

companyMembershipSchema.index({ companyId: 1, userId: 1 }, { unique: true });
companyMembershipSchema.index({ userId: 1, status: 1 });

export const CompanyMembership = mongoose.model('CompanyMembership', companyMembershipSchema);
