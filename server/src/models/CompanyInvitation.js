import mongoose from 'mongoose';
import { EMAIL_REGEX } from './shared/constants.js';

const { Schema } = mongoose;

const companyInvitationSchema = new Schema(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: [EMAIL_REGEX, 'Invalid invitation email'],
    },
    role: {
      type: String,
      required: true,
      enum: ['company_admin', 'recruiter', 'hiring_manager'],
      default: 'recruiter',
    },
    invitedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      required: true,
      enum: ['pending', 'accepted', 'rejected', 'expired', 'revoked'],
      default: 'pending',
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    acceptedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    acceptedAt: {
      type: Date,
    },
  },
  {
    collection: 'company_invitations',
    timestamps: true,
  },
);

companyInvitationSchema.index({ tokenHash: 1 }, { unique: true });
companyInvitationSchema.index({ companyId: 1, email: 1, status: 1 });

export const CompanyInvitation = mongoose.model('CompanyInvitation', companyInvitationSchema);
