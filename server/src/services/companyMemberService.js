import { Company } from '../models/Company.js';
import { CompanyInvitation } from '../models/CompanyInvitation.js';
import { CompanyMembership } from '../models/CompanyMembership.js';
import { CompanyOwnershipTransfer } from '../models/CompanyOwnershipTransfer.js';
import { EMAIL_REGEX } from '../models/shared/constants.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { generateSecureToken, hashToken } from '../utils/cryptoTokens.js';
import { runWithOptionalTransaction } from '../utils/transactions.js';
import { auditService as defaultAuditService } from './auditService.js';
import { emailService as defaultEmailService } from './emailService.js';

const INVITABLE_ROLES = ['company_admin', 'recruiter', 'hiring_manager'];
const ASSIGNABLE_ROLES = ['company_admin', 'recruiter', 'hiring_manager'];
const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const sanitizeInvitation = (inv, companyName) => ({
  id: String(inv._id),
  companyId: String(inv.companyId),
  ...(companyName ? { companyName } : {}),
  email: inv.email,
  role: inv.role,
  status: inv.status,
  expiresAt: inv.expiresAt,
  createdAt: inv.createdAt,
});

const sanitizeTransfer = (t) => ({
  id: String(t._id),
  companyId: String(t.companyId),
  fromUserId: String(t.fromUserId),
  toUserId: String(t.toUserId),
  status: t.status,
  reason: t.reason || '',
  createdAt: t.createdAt,
  completedAt: t.completedAt || null,
});

export const createCompanyMemberService = ({
  CompanyModel = Company,
  MembershipModel = CompanyMembership,
  InvitationModel = CompanyInvitation,
  TransferModel = CompanyOwnershipTransfer,
  UserModel = User,
  auditService = defaultAuditService,
  emailService = defaultEmailService,
  withTransaction = runWithOptionalTransaction,
} = {}) => {
  const listTeamOverview = async ({ companyId }) => {
    const [memberships, invitations, transfers] = await Promise.all([
      MembershipModel.find({ companyId, status: 'active' }).lean(),
      InvitationModel.find({ companyId, status: 'pending' }).lean(),
      TransferModel.find({ companyId }).lean(),
    ]);

    const userIds = [
      ...new Set([
        ...memberships.map((m) => String(m.userId)),
        ...transfers.flatMap((t) => [String(t.fromUserId), String(t.toUserId)]),
      ]),
    ];
    const users = userIds.length
      ? await UserModel.find({ _id: { $in: userIds } }).select('name email accountStatus').lean()
      : [];
    const userMap = new Map(users.map((u) => [String(u._id), u]));

    return {
      members: memberships.map((m) => {
        const u = userMap.get(String(m.userId));
        return {
          id: String(m._id),
          userId: String(m.userId),
          name: u?.name || 'Unknown User',
          email: u?.email || '',
          accountStatus: u?.accountStatus || 'active',
          role: m.role,
          joinedAt: m.joinedAt,
        };
      }),
      invitations: invitations.map((inv) => sanitizeInvitation(inv)),
      ownershipTransfers: transfers.map((t) => ({
        ...sanitizeTransfer(t),
        fromUserEmail: userMap.get(String(t.fromUserId))?.email || '',
        toUserEmail: userMap.get(String(t.toUserId))?.email || '',
      })),
    };
  };

  const inviteMember = async ({
    companyId,
    actorUserId,
    actorMembershipRole,
    email,
    role = 'recruiter',
    ipAddress,
  }) => {
    if (!['owner', 'company_admin'].includes(actorMembershipRole)) {
      throw new AppError('Only Owner or Company Admin can invite members.', 403, 'COMPANY_FORBIDDEN');
    }
    if (!INVITABLE_ROLES.includes(role)) {
      throw new AppError('Invalid invitation role.', 400, 'VALIDATION_ERROR');
    }
    if (role === 'company_admin' && actorMembershipRole !== 'owner') {
      throw new AppError('Only a Company Owner can invite a Company Admin.', 403, 'ROLE_ESCALATION_FORBIDDEN');
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      throw new AppError('Valid invitee email is required.', 400, 'INVALID_EMAIL');
    }

    const company = await CompanyModel.findById(companyId);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }

    const existingUser = await UserModel.findOne({ email: cleanEmail });
    if (existingUser) {
      const existingMember = await MembershipModel.findOne({
        companyId,
        userId: existingUser._id,
        status: 'active',
      });
      if (existingMember) {
        throw new AppError('User is already an active member of this company.', 409, 'ALREADY_MEMBER');
      }
    }

    const existingInvite = await InvitationModel.findOne({
      companyId,
      email: cleanEmail,
      status: 'pending',
    });
    if (existingInvite && existingInvite.expiresAt > new Date()) {
      throw new AppError(
        'An active pending invitation already exists for this email.',
        409,
        'INVITATION_EXISTS',
      );
    }

    const rawToken = generateSecureToken(32);
    const invitation = await InvitationModel.create({
      companyId,
      email: cleanEmail,
      role,
      invitedBy: actorUserId,
      tokenHash: hashToken(rawToken),
      status: 'pending',
      expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
    });

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'COMPANY_INVITATION_CREATED',
      resourceType: 'CompanyInvitation',
      resourceId: invitation._id,
      companyId,
      metadata: { email: cleanEmail, role },
      ipAddress,
    });

    void emailService
      .sendCompanyInvitationEmail({
        email: cleanEmail,
        companyName: company.name,
        role,
        invitationToken: rawToken,
      })
      .catch(() => {});

    return sanitizeInvitation(invitation, company.name);
  };

  const resendInvitation = async ({
    companyId,
    invitationId,
    actorUserId,
    actorMembershipRole,
    ipAddress,
  }) => {
    if (!['owner', 'company_admin'].includes(actorMembershipRole)) {
      throw new AppError('Only Owner or Company Admin can resend invitations.', 403, 'COMPANY_FORBIDDEN');
    }

    const invitation = await InvitationModel.findOne({ _id: invitationId, companyId });
    if (!invitation) {
      throw new AppError('Invitation not found.', 404, 'INVITATION_NOT_FOUND');
    }
    if (invitation.status !== 'pending') {
      throw new AppError('Only pending invitations can be resent.', 400, 'INVALID_INVITATION_STATE');
    }
    if (invitation.role === 'company_admin' && actorMembershipRole !== 'owner') {
      throw new AppError('Only Owner can manage Company Admin invitations.', 403, 'ROLE_ESCALATION_FORBIDDEN');
    }

    const company = await CompanyModel.findById(companyId);
    const rawToken = generateSecureToken(32);
    invitation.tokenHash = hashToken(rawToken);
    invitation.expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
    await invitation.save();

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'COMPANY_INVITATION_RESENT',
      resourceType: 'CompanyInvitation',
      resourceId: invitation._id,
      companyId,
      metadata: { email: invitation.email },
      ipAddress,
    });

    void emailService
      .sendCompanyInvitationEmail({
        email: invitation.email,
        companyName: company?.name || 'Company',
        role: invitation.role,
        invitationToken: rawToken,
      })
      .catch(() => {});

    return sanitizeInvitation(invitation, company?.name);
  };

  const revokeInvitation = async ({
    companyId,
    invitationId,
    actorUserId,
    actorMembershipRole,
    ipAddress,
  }) => {
    if (!['owner', 'company_admin'].includes(actorMembershipRole)) {
      throw new AppError('Only Owner or Company Admin can revoke invitations.', 403, 'COMPANY_FORBIDDEN');
    }

    const invitation = await InvitationModel.findOne({ _id: invitationId, companyId });
    if (!invitation) {
      throw new AppError('Invitation not found.', 404, 'INVITATION_NOT_FOUND');
    }
    if (invitation.status !== 'pending') {
      throw new AppError('Only pending invitations can be revoked.', 400, 'INVALID_INVITATION_STATE');
    }
    if (invitation.role === 'company_admin' && actorMembershipRole !== 'owner') {
      throw new AppError('Only Owner can revoke Company Admin invitations.', 403, 'ROLE_ESCALATION_FORBIDDEN');
    }

    invitation.status = 'revoked';
    await invitation.save();

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'COMPANY_INVITATION_REVOKED',
      resourceType: 'CompanyInvitation',
      resourceId: invitation._id,
      companyId,
      metadata: { email: invitation.email },
      ipAddress,
    });

    return sanitizeInvitation(invitation);
  };

  const listMyInvitations = async (userEmail) => {
    const cleanEmail = String(userEmail || '').trim().toLowerCase();
    const invitations = await InvitationModel.find({ email: cleanEmail, status: 'pending' }).lean();
    const valid = invitations.filter((inv) => inv.expiresAt > new Date());
    if (!valid.length) return [];

    const companyIds = [...new Set(valid.map((i) => String(i.companyId)))];
    const companies = await CompanyModel.find({ _id: { $in: companyIds } }).select('name').lean();
    const nameMap = new Map(companies.map((c) => [String(c._id), c.name]));

    return valid.map((inv) => sanitizeInvitation(inv, nameMap.get(String(inv.companyId))));
  };

  const finalizeInvitationAccept = async ({ invitation, user, ipAddress }) => {
    if (invitation.status !== 'pending') {
      throw new AppError('Invitation is no longer valid.', 400, 'INVALID_INVITATION');
    }
    if (invitation.expiresAt <= new Date()) {
      invitation.status = 'expired';
      await invitation.save();
      throw new AppError('Invitation has expired.', 400, 'INVITATION_EXPIRED');
    }
    if (String(user.email).toLowerCase() !== String(invitation.email).toLowerCase()) {
      throw new AppError(
        'This invitation was issued to a different email address.',
        403,
        'INVITATION_EMAIL_MISMATCH',
      );
    }

    const membership = await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};

      invitation.status = 'accepted';
      invitation.acceptedBy = user._id;
      invitation.acceptedAt = new Date();
      await invitation.save(opts);

      let memberDoc = await MembershipModel.findOne({
        companyId: invitation.companyId,
        userId: user._id,
      });

      if (memberDoc) {
        memberDoc.role = invitation.role;
        memberDoc.status = 'active';
        memberDoc.invitedBy = invitation.invitedBy;
        memberDoc.joinedAt = new Date();
        await memberDoc.save(opts);
      } else {
        const [created] = await MembershipModel.create(
          [
            {
              companyId: invitation.companyId,
              userId: user._id,
              role: invitation.role,
              status: 'active',
              invitedBy: invitation.invitedBy,
            },
          ],
          opts,
        );
        memberDoc = created;
      }

      await auditService.recordAudit(
        {
          actorId: user._id,
          actorRole: user.role,
          action: 'COMPANY_INVITATION_ACCEPTED',
          resourceType: 'CompanyMembership',
          resourceId: memberDoc._id,
          companyId: invitation.companyId,
          metadata: { role: invitation.role },
          ipAddress,
        },
        dbSession,
      );

      return memberDoc;
    });

    return {
      companyId: String(membership.companyId),
      role: membership.role,
      status: membership.status,
    };
  };

  const acceptInvitationByToken = async ({ token, user, ipAddress }) => {
    const rawToken = String(token || '').trim();
    if (!rawToken) {
      throw new AppError('Invitation token is required.', 400, 'INVALID_INVITATION');
    }
    const invitation = await InvitationModel.findOne({ tokenHash: hashToken(rawToken) });
    if (!invitation) {
      throw new AppError('Invitation token is invalid.', 400, 'INVALID_INVITATION');
    }
    return finalizeInvitationAccept({ invitation, user, ipAddress });
  };

  const respondToInvitationById = async ({ invitationId, action, user, ipAddress }) => {
    const invitation = await InvitationModel.findById(invitationId);
    if (!invitation) {
      throw new AppError('Invitation not found.', 404, 'INVITATION_NOT_FOUND');
    }

    if (action === 'accept') {
      return finalizeInvitationAccept({ invitation, user, ipAddress });
    }

    if (action === 'reject') {
      if (String(user.email).toLowerCase() !== String(invitation.email).toLowerCase()) {
        throw new AppError(
          'This invitation was issued to a different email address.',
          403,
          'INVITATION_EMAIL_MISMATCH',
        );
      }
      if (invitation.status !== 'pending') {
        throw new AppError('Invitation is no longer pending.', 400, 'INVALID_INVITATION');
      }
      invitation.status = 'rejected';
      await invitation.save();

      await auditService.recordAudit({
        actorId: user._id,
        actorRole: user.role,
        action: 'COMPANY_INVITATION_REJECTED',
        resourceType: 'CompanyInvitation',
        resourceId: invitation._id,
        companyId: invitation.companyId,
        ipAddress,
      });

      return sanitizeInvitation(invitation);
    }

    throw new AppError("Action must be 'accept' or 'reject'.", 400, 'VALIDATION_ERROR');
  };

  const assertNotLastOwner = async (companyId, targetMembership) => {
    if (targetMembership.role !== 'owner') return;
    const activeOwners = await MembershipModel.find({
      companyId,
      role: 'owner',
      status: 'active',
    }).lean();
    if (activeOwners.length <= 1) {
      throw new AppError(
        'Cannot remove or demote the last active Owner. Transfer ownership first.',
        409,
        'LAST_OWNER_PROTECTED',
      );
    }
  };

  const updateMemberRole = async ({
    companyId,
    targetMembershipId,
    newRole,
    actorUserId,
    actorMembershipRole,
    ipAddress,
  }) => {
    if (!['owner', 'company_admin'].includes(actorMembershipRole)) {
      throw new AppError('Only Owner or Company Admin can update member roles.', 403, 'COMPANY_FORBIDDEN');
    }
    if (!ASSIGNABLE_ROLES.includes(newRole)) {
      throw new AppError(
        'Invalid target role. Use ownership transfer to assign Owner role.',
        400,
        'VALIDATION_ERROR',
      );
    }

    const target = await MembershipModel.findOne({
      _id: targetMembershipId,
      companyId,
      status: 'active',
    });
    if (!target) {
      throw new AppError('Active company member not found.', 404, 'MEMBER_NOT_FOUND');
    }

    if (actorMembershipRole !== 'owner') {
      if (['owner', 'company_admin'].includes(target.role) || newRole === 'company_admin') {
        throw new AppError(
          'Company Admin cannot escalate or modify Owner/Company Admin roles.',
          403,
          'ROLE_ESCALATION_FORBIDDEN',
        );
      }
    }

    await assertNotLastOwner(companyId, target);

    const previousRole = target.role;
    target.role = newRole;
    await target.save();

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'COMPANY_MEMBER_ROLE_UPDATED',
      resourceType: 'CompanyMembership',
      resourceId: target._id,
      companyId,
      metadata: { targetUserId: String(target.userId), previousRole, newRole },
      ipAddress,
    });

    return {
      id: String(target._id),
      userId: String(target.userId),
      role: target.role,
    };
  };

  const removeMember = async ({
    companyId,
    targetMembershipId,
    actorUserId,
    actorMembershipRole,
    ipAddress,
  }) => {
    if (!['owner', 'company_admin'].includes(actorMembershipRole)) {
      throw new AppError('Only Owner or Company Admin can remove members.', 403, 'COMPANY_FORBIDDEN');
    }

    const target = await MembershipModel.findOne({
      _id: targetMembershipId,
      companyId,
      status: 'active',
    });
    if (!target) {
      throw new AppError('Active company member not found.', 404, 'MEMBER_NOT_FOUND');
    }

    if (actorMembershipRole !== 'owner' && ['owner', 'company_admin'].includes(target.role)) {
      throw new AppError(
        'Company Admin cannot remove an Owner or another Company Admin.',
        403,
        'ROLE_ESCALATION_FORBIDDEN',
      );
    }

    await assertNotLastOwner(companyId, target);

    target.status = 'removed';
    await target.save();

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'COMPANY_MEMBER_REMOVED',
      resourceType: 'CompanyMembership',
      resourceId: target._id,
      companyId,
      metadata: { targetUserId: String(target.userId), previousRole: target.role },
      ipAddress,
    });

    return { removed: true, id: String(target._id) };
  };

  const initiateOwnershipTransfer = async ({
    companyId,
    actorUserId,
    actorMembershipRole,
    toUserId,
    reason,
    ipAddress,
  }) => {
    if (actorMembershipRole !== 'owner') {
      throw new AppError('Only the Company Owner can initiate ownership transfer.', 403, 'COMPANY_FORBIDDEN');
    }

    const company = await CompanyModel.findById(companyId);
    if (!company || String(company.ownerId) !== String(actorUserId)) {
      throw new AppError('Only the primary Company Owner can initiate transfer.', 403, 'COMPANY_FORBIDDEN');
    }

    if (!toUserId || String(toUserId) === String(actorUserId)) {
      throw new AppError('Select a different active company member as recipient.', 400, 'VALIDATION_ERROR');
    }

    const recipientMembership = await MembershipModel.findOne({
      companyId,
      userId: toUserId,
      status: 'active',
    });
    if (!recipientMembership) {
      throw new AppError('Target user must be an active member of this company.', 400, 'INVALID_RECIPIENT');
    }

    const existingPending = await TransferModel.findOne({ companyId, status: 'pending' });
    if (existingPending) {
      throw new AppError('An ownership transfer is already pending for this company.', 409, 'TRANSFER_PENDING');
    }

    const transfer = await TransferModel.create({
      companyId,
      fromUserId: actorUserId,
      toUserId,
      initiatedBy: actorUserId,
      status: 'pending',
      reason: reason ? String(reason).trim().slice(0, 1000) : undefined,
    });

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'OWNERSHIP_TRANSFER_INITIATED',
      resourceType: 'CompanyOwnershipTransfer',
      resourceId: transfer._id,
      companyId,
      metadata: { toUserId: String(toUserId) },
      ipAddress,
    });

    return sanitizeTransfer(transfer);
  };

  const respondOwnershipTransfer = async ({
    companyId,
    transferId,
    action,
    actorUserId,
    ipAddress,
  }) => {
    const transfer = await TransferModel.findOne({ _id: transferId, companyId });
    if (!transfer) {
      throw new AppError('Ownership transfer request not found.', 404, 'TRANSFER_NOT_FOUND');
    }
    if (transfer.status !== 'pending') {
      throw new AppError('This ownership transfer is no longer pending.', 400, 'INVALID_TRANSFER_STATE');
    }

    if (action === 'cancel') {
      if (String(transfer.fromUserId) !== String(actorUserId)) {
        throw new AppError('Only the initiating owner can cancel this transfer.', 403, 'COMPANY_FORBIDDEN');
      }
      transfer.status = 'cancelled';
      await transfer.save();
      await auditService.recordAudit({
        actorId: actorUserId,
        actorRole: 'recruiter',
        action: 'OWNERSHIP_TRANSFER_CANCELLED',
        resourceType: 'CompanyOwnershipTransfer',
        resourceId: transfer._id,
        companyId,
        ipAddress,
      });
      return sanitizeTransfer(transfer);
    }

    if (String(transfer.toUserId) !== String(actorUserId)) {
      throw new AppError('Only the designated recipient can accept or reject this transfer.', 403, 'COMPANY_FORBIDDEN');
    }

    if (action === 'reject') {
      transfer.status = 'rejected';
      await transfer.save();
      await auditService.recordAudit({
        actorId: actorUserId,
        actorRole: 'recruiter',
        action: 'OWNERSHIP_TRANSFER_REJECTED',
        resourceType: 'CompanyOwnershipTransfer',
        resourceId: transfer._id,
        companyId,
        ipAddress,
      });
      return sanitizeTransfer(transfer);
    }

    if (action === 'accept') {
      const updated = await withTransaction(async (dbSession) => {
        const opts = dbSession ? { session: dbSession } : {};

        const company = await CompanyModel.findById(companyId);
        const fromMembership = await MembershipModel.findOne({
          companyId,
          userId: transfer.fromUserId,
          status: 'active',
        });
        const toMembership = await MembershipModel.findOne({
          companyId,
          userId: transfer.toUserId,
          status: 'active',
        });

        if (!company || !fromMembership || !toMembership) {
          throw new AppError('Company or member state changed; transfer aborted.', 409, 'TRANSFER_CONFLICT');
        }

        company.ownerId = transfer.toUserId;
        await company.save(opts);

        toMembership.role = 'owner';
        fromMembership.role = 'company_admin';
        await toMembership.save(opts);
        await fromMembership.save(opts);

        transfer.status = 'completed';
        transfer.completedAt = new Date();
        await transfer.save(opts);

        await auditService.recordAudit(
          {
            actorId: actorUserId,
            actorRole: 'recruiter',
            action: 'OWNERSHIP_TRANSFER_COMPLETED',
            resourceType: 'CompanyOwnershipTransfer',
            resourceId: transfer._id,
            companyId,
            metadata: {
              fromUserId: String(transfer.fromUserId),
              toUserId: String(transfer.toUserId),
            },
            ipAddress,
          },
          dbSession,
        );

        return transfer;
      });

      return sanitizeTransfer(updated);
    }

    throw new AppError("Action must be 'accept', 'reject', or 'cancel'.", 400, 'VALIDATION_ERROR');
  };

  return {
    listTeamOverview,
    inviteMember,
    resendInvitation,
    revokeInvitation,
    listMyInvitations,
    acceptInvitationByToken,
    respondToInvitationById,
    updateMemberRole,
    removeMember,
    initiateOwnershipTransfer,
    respondOwnershipTransfer,
  };
};

export const companyMemberService = createCompanyMemberService();
