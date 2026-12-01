import mongoose from 'mongoose';
import { AuditLog } from '../models/AuditLog.js';
import { AuthSession } from '../models/AuthSession.js';
import { CandidateProfile } from '../models/CandidateProfile.js';
import { Company } from '../models/Company.js';
import { CompanyMembership } from '../models/CompanyMembership.js';
import { SecurityEvent } from '../models/SecurityEvent.js';
import { User } from '../models/User.js';
import { ACCOUNT_STATUSES, USER_ROLES } from '../models/shared/constants.js';
import { AppError } from '../utils/AppError.js';
import { analyticsCache } from '../utils/analyticsCache.js';
import { parsePagination, redactSensitiveData } from '../utils/redaction.js';
import { auditService as defaultAuditService } from './auditService.js';
import { logSecurityEvent } from './securityEventService.js';

const sanitizeAdminUserView = (user) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  role: user.role,
  accountStatus: user.accountStatus,
  isEmailVerified: Boolean(user.isEmailVerified),
  suspensionReason: user.suspensionReason || '',
  suspendedAt: user.suspendedAt || null,
  suspendedBy: user.suspendedBy ? String(user.suspendedBy) : null,
  lastLoginAt: user.lastLoginAt || null,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

export const createAdminUserService = ({
  UserModel = User,
  SessionModel = AuthSession,
  CandidateProfileModel = CandidateProfile,
  MembershipModel = CompanyMembership,
  CompanyModel = Company,
  AuditLogModel = AuditLog,
  SecurityEventModel = SecurityEvent,
  auditService = defaultAuditService,
  logEvent = logSecurityEvent,
} = {}) => {
  const isLiveDbQuery = () => mongoose.connection.readyState === 1 && UserModel === User;

  const adminListUsers = async (query = {}) => {
    const { page, limit, offset } = parsePagination(query, { defaultLimit: 20, maxLimit: 50 });
    const roleFilter = String(query.role || '').trim();
    const statusFilter = String(query.accountStatus || '').trim();
    const search = String(query.q || '').trim().toLowerCase();

    if (roleFilter && !USER_ROLES.includes(roleFilter)) {
      throw new AppError('Invalid role filter.', 400, 'VALIDATION_ERROR');
    }
    if (statusFilter && !ACCOUNT_STATUSES.includes(statusFilter)) {
      throw new AppError('Invalid accountStatus filter.', 400, 'VALIDATION_ERROR');
    }

    const dbQuery = {};
    if (roleFilter) dbQuery.role = roleFilter;
    if (statusFilter) dbQuery.accountStatus = statusFilter;

    if (isLiveDbQuery() && search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      dbQuery.$or = [{ name: rx }, { email: rx }];
    }

    if (isLiveDbQuery() && typeof UserModel.countDocuments === 'function') {
      const [total, docs] = await Promise.all([
        UserModel.countDocuments(dbQuery),
        UserModel.find(dbQuery)
          .select('-passwordHash -emailVerificationTokenHash -passwordResetTokenHash')
          .sort({ createdAt: -1 })
          .skip(offset)
          .limit(limit)
          .lean(),
      ]);

      return {
        users: docs.map(sanitizeAdminUserView),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    }

    const allMatched = await UserModel.find(dbQuery).lean();
    const filtered = search
      ? allMatched.filter(
          (u) =>
            String(u.name || '').toLowerCase().includes(search) ||
            String(u.email || '').toLowerCase().includes(search),
        )
      : allMatched;

    const sorted = [...filtered].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const total = sorted.length;
    const slice = sorted.slice(offset, offset + limit);

    return {
      users: slice.map(sanitizeAdminUserView),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  };

  const adminGetUserDetails = async ({ userId, adminUserId, ipAddress }) => {
    const user = await UserModel.findById(userId)
      .select('-passwordHash -emailVerificationTokenHash -passwordResetTokenHash')
      .lean();
    if (!user) {
      throw new AppError('User account not found.', 404, 'USER_NOT_FOUND');
    }

    const now = new Date();
    const [sessions, candidateProfile, memberships, recentAuditDocs, recentSecurityDocs] =
      await Promise.all([
        SessionModel.find({ userId: user._id }).lean(),
        user.role === 'candidate'
          ? CandidateProfileModel.findOne({ userId: user._id }).lean()
          : Promise.resolve(null),
        user.role === 'recruiter'
          ? MembershipModel.find({ userId: user._id }).lean()
          : Promise.resolve([]),
        AuditLogModel.find({ actorId: user._id }).lean(),
        SecurityEventModel.find({ userId: user._id }).lean(),
      ]);

    const activeSessionCount = sessions.filter(
      (s) => !s.revokedAt && (!s.expiresAt || new Date(s.expiresAt) > now),
    ).length;

    const companyIds = [...new Set(memberships.map((m) => String(m.companyId)))];
    const companies = companyIds.length
      ? await CompanyModel.find({ _id: { $in: companyIds } }).lean()
      : [];
    const companyMap = new Map(companies.map((c) => [String(c._id), c]));

    await auditService.recordAudit({
      actorId: adminUserId,
      actorRole: 'admin',
      action: 'ADMIN_USER_INSPECTED',
      resourceType: 'User',
      resourceId: user._id,
      metadata: { targetRole: user.role },
      ipAddress,
    });

    return {
      user: sanitizeAdminUserView(user),
      activeSessionCount,
      candidateSummary: candidateProfile
        ? {
            headline: candidateProfile.headline || '',
            location: candidateProfile.location || '',
            totalExperienceYears: candidateProfile.totalExperienceYears ?? 0,
            completenessScore: candidateProfile.completenessScore ?? 0,
            skillsCount: Array.isArray(candidateProfile.skills) ? candidateProfile.skills.length : 0,
          }
        : null,
      companyMemberships: memberships.map((m) => {
        const comp = companyMap.get(String(m.companyId));
        return {
          companyId: String(m.companyId),
          companyName: comp?.name || 'Company',
          companyVerificationStatus: comp?.verificationStatus || 'pending',
          role: m.role,
          status: m.status,
        };
      }),
      recentActivity: [...recentAuditDocs]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 15)
        .map((a) => ({
          id: String(a._id),
          action: a.action,
          resourceType: a.resourceType,
          outcome: a.outcome,
          metadata: redactSensitiveData(a.metadata || {}),
          createdAt: a.createdAt,
        })),
      recentSecurityEvents: [...recentSecurityDocs]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 10)
        .map((ev) => ({
          id: String(ev._id),
          eventType: ev.eventType,
          severity: ev.severity,
          resolved: Boolean(ev.resolved),
          route: ev.route || '',
          createdAt: ev.createdAt,
        })),
    };
  };

  const adminUpdateUserStatus = async ({
    userId,
    adminUserId,
    action,
    reason,
    ipAddress,
    userAgent,
  }) => {
    if (!['suspend', 'reactivate'].includes(action)) {
      throw new AppError("Action must be 'suspend' or 'reactivate'.", 400, 'VALIDATION_ERROR');
    }

    const cleanReason = String(reason || '').trim().slice(0, 500);
    if (!cleanReason) {
      throw new AppError(
        `A mandatory reason is required to ${action} a user account.`,
        400,
        'REASON_REQUIRED',
      );
    }

    const user = await UserModel.findById(userId).select(
      '-passwordHash -emailVerificationTokenHash -passwordResetTokenHash',
    );
    if (!user) {
      throw new AppError('User account not found.', 404, 'USER_NOT_FOUND');
    }

    if (user.role === 'admin' || String(user._id) === String(adminUserId)) {
      throw new AppError(
        'Administrator accounts cannot be suspended or modified via user management.',
        403,
        'ADMIN_ACCOUNT_PROTECTED',
      );
    }

    const targetStatus = action === 'suspend' ? 'suspended' : 'active';
    if (user.accountStatus === targetStatus) {
      throw new AppError(
        `User account is already ${targetStatus}.`,
        409,
        action === 'suspend' ? 'ALREADY_SUSPENDED' : 'ALREADY_ACTIVE',
      );
    }

    const previousState = {
      accountStatus: user.accountStatus,
      suspensionReason: user.suspensionReason || undefined,
    };

    user.accountStatus = targetStatus;
    if (action === 'suspend') {
      user.suspensionReason = cleanReason;
      user.suspendedAt = new Date();
      user.suspendedBy = adminUserId;
    } else {
      user.suspensionReason = undefined;
      user.suspendedAt = undefined;
      user.suspendedBy = undefined;
    }
    await user.save();

    let revokedSessionsCount = 0;
    if (action === 'suspend') {
      const revokeRes = await SessionModel.updateMany(
        { userId: user._id, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date(), revokedReason: 'account_suspended' } },
      );
      revokedSessionsCount = revokeRes?.modifiedCount || 0;
    }

    await auditService.recordAdminAction({
      adminId: adminUserId,
      action: action === 'suspend' ? 'USER_SUSPENDED' : 'USER_REACTIVATED',
      targetType: 'User',
      targetId: user._id,
      reason: cleanReason,
      previousState,
      newState: {
        accountStatus: user.accountStatus,
        revokedSessionsCount,
      },
      ipAddress,
      userAgent,
    });

    await logEvent({
      eventType: action === 'suspend' ? 'account_suspended' : 'account_reactivated',
      severity: action === 'suspend' ? 'medium' : 'low',
      userId: user._id,
      ipAddress,
      userAgent,
      details: {
        actorRole: 'admin',
        reason: cleanReason,
        revokedSessionsCount,
      },
    });

    analyticsCache.invalidate();

    return {
      user: sanitizeAdminUserView(user),
      revokedSessionsCount,
    };
  };

  return {
    adminListUsers,
    adminGetUserDetails,
    adminUpdateUserStatus,
  };
};

export const adminUserService = createAdminUserService();
