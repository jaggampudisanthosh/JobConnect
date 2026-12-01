import { Company } from '../models/Company.js';
import { CompanyAppeal } from '../models/CompanyAppeal.js';
import { CompanyMembership } from '../models/CompanyMembership.js';
import { CompanyVerificationRequest } from '../models/CompanyVerificationRequest.js';
import { LateAppealPermissionRequest } from '../models/LateAppealPermissionRequest.js';
import { MAX_VERIFICATION_DOCS } from '../models/shared/constants.js';
import { AppError } from '../utils/AppError.js';
import { analyticsCache } from '../utils/analyticsCache.js';
import { parsePagination } from '../utils/redaction.js';
import { runWithOptionalTransaction } from '../utils/transactions.js';
import { auditService as defaultAuditService } from './auditService.js';
import { cloudinaryService as defaultCloudinaryService } from './cloudinaryService.js';
import {
  sanitizeCompany,
  sanitizePrivateAsset,
  validatePrivateAssetInput,
} from './companyService.js';
import { notificationService as defaultNotificationService } from './notificationService.js';
import { recommendationService as defaultRecommendationService } from './recommendationService.js';

const sanitizeAppeal = (doc, companyMap = new Map()) => {
  const company = companyMap.get(String(doc.companyId));
  return {
    id: String(doc._id),
    companyId: String(doc.companyId),
    companyName: company?.name || null,
    companyVerificationStatus: company?.verificationStatus || null,
    verificationRequestId: doc.verificationRequestId ? String(doc.verificationRequestId) : null,
    submittedBy: String(doc.submittedBy),
    appealType: doc.appealType,
    reason: doc.reason,
    supportingDocuments: (doc.supportingDocuments || []).map((asset) => ({
      ...sanitizePrivateAsset(asset),
      downloadPath: asset.assetId
        ? `/api/companies/${doc.companyId}/appeals/${doc._id}/documents/${asset.assetId}/file`
        : null,
      adminDownloadPath: asset.assetId
        ? `/api/admin/appeals/${doc._id}/documents/${asset.assetId}/file`
        : null,
    })),
    isLateAppeal: Boolean(doc.isLateAppeal),
    lateAppealPermissionId: doc.lateAppealPermissionId ? String(doc.lateAppealPermissionId) : null,
    status: doc.status,
    reviewedBy: doc.reviewedBy ? String(doc.reviewedBy) : null,
    reviewedAt: doc.reviewedAt || null,
    decisionNotes: doc.decisionNotes || '',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
};

const sanitizeLateAppealRequest = (doc, companyMap = new Map()) => {
  const company = companyMap.get(String(doc.companyId));
  return {
    id: String(doc._id),
    companyId: String(doc.companyId),
    companyName: company?.name || null,
    companyVerificationStatus: company?.verificationStatus || null,
    requestedBy: String(doc.requestedBy),
    originalDecisionAt: doc.originalDecisionAt,
    reasonForDelay: doc.reasonForDelay,
    status: doc.status,
    grantedUntil: doc.grantedUntil || null,
    reviewedBy: doc.reviewedBy ? String(doc.reviewedBy) : null,
    reviewedAt: doc.reviewedAt || null,
    reviewNote: doc.reviewNote || '',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
};

export const createCompanyAppealService = ({
  CompanyModel = Company,
  MembershipModel = CompanyMembership,
  VerificationRequestModel = CompanyVerificationRequest,
  CompanyAppealModel = CompanyAppeal,
  LateAppealModel = LateAppealPermissionRequest,
  cloudinaryService = defaultCloudinaryService,
  recommendationService = null,
  notificationService = null,
  auditService = defaultAuditService,
  withTransaction = runWithOptionalTransaction,
} = {}) => {
  const notifyCompanyAdmins = async ({ companyId, extraRecipientIds = [], payload }) => {
    if (!notificationService) return;
    const members = await MembershipModel.find({
      companyId,
      role: { $in: ['owner', 'company_admin'] },
      status: 'active',
    }).lean();
    const recipientIds = [
      ...new Set([
        ...extraRecipientIds.filter(Boolean).map(String),
        ...members.map((m) => String(m.userId)),
      ]),
    ];
    for (const recipientId of recipientIds) {
      await notificationService.notifyUser({
        recipientId,
        ...payload,
      });
    }
  };

  const listCompanyAppealsAndRequests = async ({ companyId }) => {
    const company = await CompanyModel.findById(companyId);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }

    const [appeals, lateAppealRequests] = await Promise.all([
      CompanyAppealModel.find({ companyId }).lean(),
      LateAppealModel.find({ companyId }).lean(),
    ]);

    const now = new Date();
    const isAppealableStatus = ['rejected', 'suspended'].includes(company.verificationStatus);
    const inStandardWindow = Boolean(
      company.appealDeadlineAt && new Date(company.appealDeadlineAt) >= now,
    );
    const inLateWindow = Boolean(
      company.lateAppealAllowedUntil && new Date(company.lateAppealAllowedUntil) >= now,
    );
    const hasOpenAppeal = appeals.some((a) => ['pending', 'under_review'].includes(a.status));
    const hasPendingLateRequest = lateAppealRequests.some((r) => r.status === 'pending');

    const companyMap = new Map([[String(company._id), company]]);

    return {
      company: sanitizeCompany(company),
      eligibility: {
        isAppealableStatus,
        inStandardWindow,
        inLateWindow,
        hasOpenAppeal,
        hasPendingLateRequest,
        canSubmitAppeal: isAppealableStatus && !hasOpenAppeal && (inStandardWindow || inLateWindow),
        canRequestLateAppeal:
          isAppealableStatus && !inStandardWindow && !inLateWindow && !hasPendingLateRequest && !hasOpenAppeal,
      },
      appeals: [...appeals]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map((a) => sanitizeAppeal(a, companyMap)),
      lateAppealRequests: [...lateAppealRequests]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map((r) => sanitizeLateAppealRequest(r, companyMap)),
    };
  };

  const submitAppeal = async ({
    companyId,
    actorUserId,
    actorMembershipRole,
    payload = {},
    ipAddress,
  }) => {
    if (!['owner', 'company_admin'].includes(actorMembershipRole)) {
      throw new AppError(
        'Only Owner or Company Admin can submit a company verification appeal.',
        403,
        'COMPANY_FORBIDDEN',
      );
    }

    const company = await CompanyModel.findById(companyId);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }

    if (!['rejected', 'suspended'].includes(company.verificationStatus)) {
      throw new AppError(
        'Appeals may only be submitted for rejected or suspended companies.',
        409,
        'APPEAL_NOT_ELIGIBLE',
      );
    }

    const existingOpen = await CompanyAppealModel.findOne({
      companyId,
      status: { $in: ['pending', 'under_review'] },
    }).lean();
    if (existingOpen) {
      throw new AppError(
        'An active appeal is already pending review for this company.',
        409,
        'APPEAL_ALREADY_PENDING',
      );
    }

    const reason = String(payload.reason || '').trim();
    if (reason.length < 10 || reason.length > 3000) {
      throw new AppError(
        'Appeal reason must be between 10 and 3000 characters.',
        400,
        'VALIDATION_ERROR',
      );
    }

    const now = new Date();
    const inStandardWindow = Boolean(
      company.appealDeadlineAt && new Date(company.appealDeadlineAt) >= now,
    );
    const inLateWindow = Boolean(
      company.lateAppealAllowedUntil && new Date(company.lateAppealAllowedUntil) >= now,
    );

    if (!inStandardWindow && !inLateWindow) {
      throw new AppError(
        'The standard appeal window has expired. Request late-appeal permission first.',
        403,
        'APPEAL_WINDOW_EXPIRED',
      );
    }

    let lateAppealPermission = null;
    if (!inStandardWindow && inLateWindow) {
      const approvedPermissions = await LateAppealModel.find({
        companyId,
        status: 'approved',
      }).lean();
      lateAppealPermission = approvedPermissions.sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
      )[0];
      if (!lateAppealPermission || new Date(lateAppealPermission.grantedUntil || 0) < now) {
        throw new AppError(
          'Late-appeal permission window has expired or is unavailable.',
          403,
          'LATE_APPEAL_PERMISSION_REQUIRED',
        );
      }
    }

    const rawDocs = Array.isArray(payload.supportingDocuments) ? payload.supportingDocuments : [];
    if (rawDocs.length > MAX_VERIFICATION_DOCS) {
      throw new AppError(
        `At most ${MAX_VERIFICATION_DOCS} supporting documents may be attached.`,
        400,
        'VALIDATION_ERROR',
      );
    }

    const supportingDocuments = rawDocs.map((doc) =>
      validatePrivateAssetInput(doc, { expectedCompanyId: company._id, allowLegacy: false }),
    );

    const requests = await VerificationRequestModel.find({ companyId }).lean();
    const latestReq = [...requests].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    )[0];

    const appealType =
      company.verificationStatus === 'suspended' ? 'suspension_appeal' : 'rejection_appeal';

    const created = await CompanyAppealModel.create({
      companyId: company._id,
      verificationRequestId: latestReq?._id,
      submittedBy: actorUserId,
      appealType,
      reason,
      supportingDocuments,
      isLateAppeal: !inStandardWindow,
      lateAppealPermissionId: lateAppealPermission?._id,
      status: 'pending',
    });

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'COMPANY_APPEAL_SUBMITTED',
      resourceType: 'CompanyAppeal',
      resourceId: created._id,
      companyId: company._id,
      metadata: { appealType, isLateAppeal: !inStandardWindow },
      ipAddress,
    });

    analyticsCache.invalidate();
    return sanitizeAppeal(created, new Map([[String(company._id), company]]));
  };

  const submitLateAppealPermissionRequest = async ({
    companyId,
    actorUserId,
    actorMembershipRole,
    payload = {},
    ipAddress,
  }) => {
    if (!['owner', 'company_admin'].includes(actorMembershipRole)) {
      throw new AppError(
        'Only Owner or Company Admin can request late-appeal permission.',
        403,
        'COMPANY_FORBIDDEN',
      );
    }

    const company = await CompanyModel.findById(companyId);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }

    if (!['rejected', 'suspended'].includes(company.verificationStatus)) {
      throw new AppError(
        'Late-appeal permission requests apply only to rejected or suspended companies.',
        409,
        'LATE_APPEAL_NOT_ELIGIBLE',
      );
    }

    const now = new Date();
    if (company.appealDeadlineAt && new Date(company.appealDeadlineAt) >= now) {
      throw new AppError(
        'Standard appeal window is still open. Submit a standard appeal directly.',
        409,
        'STANDARD_WINDOW_ACTIVE',
      );
    }

    const existingPending = await LateAppealModel.findOne({
      companyId,
      status: 'pending',
    }).lean();
    if (existingPending) {
      throw new AppError(
        'A late-appeal permission request is already pending review.',
        409,
        'LATE_APPEAL_ALREADY_PENDING',
      );
    }

    const reasonForDelay = String(payload.reasonForDelay || payload.reason || '').trim();
    if (reasonForDelay.length < 10 || reasonForDelay.length > 2000) {
      throw new AppError(
        'Reason for delay must be between 10 and 2000 characters.',
        400,
        'VALIDATION_ERROR',
      );
    }

    const originalDecisionAt = company.appealDeadlineAt
      ? new Date(new Date(company.appealDeadlineAt).getTime() - 14 * 24 * 60 * 60 * 1000)
      : company.updatedAt || now;

    const created = await LateAppealModel.create({
      companyId: company._id,
      requestedBy: actorUserId,
      originalDecisionAt,
      reasonForDelay,
      status: 'pending',
    });

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'LATE_APPEAL_PERMISSION_REQUESTED',
      resourceType: 'LateAppealPermissionRequest',
      resourceId: created._id,
      companyId: company._id,
      ipAddress,
    });

    analyticsCache.invalidate();
    return sanitizeLateAppealRequest(created, new Map([[String(company._id), company]]));
  };

  const getAppealDocumentFile = async ({
    companyId = null,
    appealId,
    assetId,
    actorUserId,
    actorRole,
    ipAddress,
  }) => {
    const appeal = await CompanyAppealModel.findById(appealId).lean();
    if (!appeal) {
      throw new AppError('Appeal not found.', 404, 'APPEAL_NOT_FOUND');
    }
    if (companyId && String(appeal.companyId) !== String(companyId)) {
      throw new AppError('Appeal does not belong to this company.', 403, 'COMPANY_FORBIDDEN');
    }

    const doc = (appeal.supportingDocuments || []).find(
      (item) => String(item.assetId) === String(assetId),
    );
    if (!doc) {
      throw new AppError('Appeal document not found.', 404, 'ASSET_NOT_FOUND');
    }

    const { buffer, contentType } = await cloudinaryService.fetchPrivateAssetBuffer({
      publicId: doc.cloudinaryPublicId,
      resourceType: doc.resourceType || 'raw',
      deliveryType: doc.deliveryType || 'authenticated',
      mimeType: doc.mimeType,
    });

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole,
      action: 'APPEAL_DOCUMENT_ACCESSED',
      resourceType: 'CompanyAppeal',
      resourceId: appeal._id,
      companyId: appeal.companyId,
      metadata: { assetId: doc.assetId, fileName: doc.fileName },
      ipAddress,
    });

    return {
      buffer,
      contentType: doc.mimeType || contentType,
      fileName: doc.fileName || 'appeal-document.pdf',
    };
  };

  const adminListAppeals = async (query = {}) => {
    const { page, limit, offset } = parsePagination(query, { defaultLimit: 20, maxLimit: 50 });
    const filter = {};
    if (query.status) {
      if (!['pending', 'under_review', 'approved', 'rejected'].includes(query.status)) {
        throw new AppError('Invalid appeal status filter.', 400, 'VALIDATION_ERROR');
      }
      filter.status = query.status;
    }
    if (query.appealType) {
      if (!['rejection_appeal', 'suspension_appeal'].includes(query.appealType)) {
        throw new AppError('Invalid appealType filter.', 400, 'VALIDATION_ERROR');
      }
      filter.appealType = query.appealType;
    }
    if (query.companyId) {
      filter.companyId = query.companyId;
    }

    const docs = await CompanyAppealModel.find(filter).lean();
    const sorted = [...docs].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const slice = sorted.slice(offset, offset + limit);

    const companyIds = [...new Set(slice.map((a) => String(a.companyId)))];
    const companies = companyIds.length
      ? await CompanyModel.find({ _id: { $in: companyIds } }).lean()
      : [];
    const companyMap = new Map(companies.map((c) => [String(c._id), c]));

    return {
      appeals: slice.map((item) => sanitizeAppeal(item, companyMap)),
      pagination: { page, limit, total, totalPages },
    };
  };

  const adminReviewAppeal = async ({
    appealId,
    adminUserId,
    decision,
    reason,
    ipAddress,
    userAgent,
  }) => {
    if (!['under_review', 'approved', 'rejected'].includes(decision)) {
      throw new AppError(
        "Appeal decision must be 'under_review', 'approved', or 'rejected'.",
        400,
        'VALIDATION_ERROR',
      );
    }

    const cleanReason = String(reason || '').trim().slice(0, 1500);
    if (decision === 'rejected' && !cleanReason) {
      throw new AppError('A reason is required when rejecting an appeal.', 400, 'REASON_REQUIRED');
    }

    const appeal = await CompanyAppealModel.findById(appealId);
    if (!appeal) {
      throw new AppError('Company appeal not found.', 404, 'APPEAL_NOT_FOUND');
    }
    if (!['pending', 'under_review'].includes(appeal.status)) {
      throw new AppError('This appeal has already been decided.', 409, 'ALREADY_DECIDED');
    }

    const company = await CompanyModel.findById(appeal.companyId);
    if (!company) {
      throw new AppError('Associated company not found.', 404, 'COMPANY_NOT_FOUND');
    }

    const previousState = {
      appealStatus: appeal.status,
      companyVerificationStatus: company.verificationStatus,
    };

    await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};

      appeal.status = decision;
      appeal.reviewedBy = adminUserId;
      appeal.reviewedAt = new Date();
      appeal.decisionNotes = cleanReason || undefined;
      await appeal.save(opts);

      if (decision === 'approved') {
        company.verificationStatus = 'verified';
        company.verifiedAt = new Date();
        company.verifiedBy = adminUserId;
        company.rejectionReason = undefined;
        company.suspensionReason = undefined;
        company.appealDeadlineAt = undefined;
        company.lateAppealAllowedUntil = undefined;
        await company.save(opts);
      }

      await auditService.recordAdminAction(
        {
          adminId: adminUserId,
          action: `COMPANY_APPEAL_${decision.toUpperCase()}`,
          targetType: 'CompanyAppeal',
          targetId: appeal._id,
          companyId: company._id,
          reason: cleanReason || undefined,
          previousState,
          newState: {
            appealStatus: appeal.status,
            companyVerificationStatus: company.verificationStatus,
          },
          ipAddress,
          userAgent,
        },
        dbSession,
      );
    });

    if (recommendationService) {
      await recommendationService.invalidateForCompany(company._id);
    }
    analyticsCache.invalidate();

    await notifyCompanyAdmins({
      companyId: company._id,
      extraRecipientIds: [appeal.submittedBy],
      payload: {
        type: `company_appeal_${decision}`,
        title:
          decision === 'approved'
            ? `Appeal approved: ${company.name} is verified`
            : decision === 'under_review'
              ? `Appeal under review for ${company.name}`
              : `Appeal rejected for ${company.name}`,
        message:
          decision === 'approved'
            ? 'Your verification appeal has been approved. Existing draft jobs remain hidden until explicitly submitted/approved.'
            : decision === 'under_review'
              ? 'An administrator is reviewing your verification appeal.'
              : `Your verification appeal was rejected. Reason: ${cleanReason}`,
        entityType: 'CompanyAppeal',
        entityId: appeal._id,
        actionUrl: '/recruiter/verification',
        dedupeKey: `appeal:${appeal._id}:${decision}`,
      },
    });

    return {
      appeal: sanitizeAppeal(appeal, new Map([[String(company._id), company]])),
      company: sanitizeCompany(company),
    };
  };

  const adminListLateAppealRequests = async (query = {}) => {
    const { page, limit, offset } = parsePagination(query, { defaultLimit: 20, maxLimit: 50 });
    const filter = {};
    if (query.status) {
      if (!['pending', 'approved', 'denied'].includes(query.status)) {
        throw new AppError('Invalid late-appeal status filter.', 400, 'VALIDATION_ERROR');
      }
      filter.status = query.status;
    }

    const docs = await LateAppealModel.find(filter).lean();
    const sorted = [...docs].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const slice = sorted.slice(offset, offset + limit);

    const companyIds = [...new Set(slice.map((r) => String(r.companyId)))];
    const companies = companyIds.length
      ? await CompanyModel.find({ _id: { $in: companyIds } }).lean()
      : [];
    const companyMap = new Map(companies.map((c) => [String(c._id), c]));

    return {
      requests: slice.map((item) => sanitizeLateAppealRequest(item, companyMap)),
      pagination: { page, limit, total, totalPages },
    };
  };

  const adminReviewLateAppealRequest = async ({
    requestId,
    adminUserId,
    decision,
    reason,
    grantWindowDays = 7,
    ipAddress,
    userAgent,
  }) => {
    if (!['approved', 'denied'].includes(decision)) {
      throw new AppError("Late-appeal decision must be 'approved' or 'denied'.", 400, 'VALIDATION_ERROR');
    }

    const cleanReason = String(reason || '').trim().slice(0, 1000);
    if (decision === 'denied' && !cleanReason) {
      throw new AppError('A reason is required when denying a late-appeal request.', 400, 'REASON_REQUIRED');
    }

    const windowDays = Number.parseInt(grantWindowDays, 10);
    if (decision === 'approved' && (!Number.isFinite(windowDays) || windowDays < 1 || windowDays > 30)) {
      throw new AppError('grantWindowDays must be between 1 and 30 days.', 400, 'VALIDATION_ERROR');
    }

    const reqDoc = await LateAppealModel.findById(requestId);
    if (!reqDoc) {
      throw new AppError('Late-appeal permission request not found.', 404, 'REQUEST_NOT_FOUND');
    }
    if (reqDoc.status !== 'pending') {
      throw new AppError('This late-appeal request has already been decided.', 409, 'ALREADY_DECIDED');
    }

    const company = await CompanyModel.findById(reqDoc.companyId);
    if (!company) {
      throw new AppError('Associated company not found.', 404, 'COMPANY_NOT_FOUND');
    }

    const previousState = {
      requestStatus: reqDoc.status,
      lateAppealAllowedUntil: company.lateAppealAllowedUntil || null,
    };

    const grantedUntil =
      decision === 'approved' ? new Date(Date.now() + windowDays * 24 * 60 * 60 * 1000) : null;

    await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};

      reqDoc.status = decision;
      reqDoc.reviewedBy = adminUserId;
      reqDoc.reviewedAt = new Date();
      reqDoc.reviewNote = cleanReason || undefined;
      if (grantedUntil) reqDoc.grantedUntil = grantedUntil;
      await reqDoc.save(opts);

      if (grantedUntil) {
        company.lateAppealAllowedUntil = grantedUntil;
        await company.save(opts);
      }

      await auditService.recordAdminAction(
        {
          adminId: adminUserId,
          action: `LATE_APPEAL_PERMISSION_${decision.toUpperCase()}`,
          targetType: 'LateAppealPermissionRequest',
          targetId: reqDoc._id,
          companyId: company._id,
          reason: cleanReason || undefined,
          previousState,
          newState: {
            requestStatus: reqDoc.status,
            grantedUntil,
          },
          ipAddress,
          userAgent,
        },
        dbSession,
      );
    });

    analyticsCache.invalidate();

    await notifyCompanyAdmins({
      companyId: company._id,
      extraRecipientIds: [reqDoc.requestedBy],
      payload: {
        type: `late_appeal_${decision}`,
        title:
          decision === 'approved'
            ? `Late-appeal permission granted for ${company.name}`
            : `Late-appeal permission denied for ${company.name}`,
        message:
          decision === 'approved'
            ? `You may now submit a late appeal until ${grantedUntil.toISOString()}.`
            : `Your late-appeal permission request was denied. Reason: ${cleanReason}`,
        entityType: 'LateAppealPermissionRequest',
        entityId: reqDoc._id,
        actionUrl: '/recruiter/verification',
        dedupeKey: `late-appeal:${reqDoc._id}:${decision}`,
      },
    });

    return {
      request: sanitizeLateAppealRequest(reqDoc, new Map([[String(company._id), company]])),
      company: sanitizeCompany(company),
    };
  };

  return {
    listCompanyAppealsAndRequests,
    submitAppeal,
    submitLateAppealPermissionRequest,
    getAppealDocumentFile,
    adminListAppeals,
    adminReviewAppeal,
    adminListLateAppealRequests,
    adminReviewLateAppealRequest,
  };
};

export const companyAppealService = createCompanyAppealService({
  recommendationService: defaultRecommendationService,
  notificationService: defaultNotificationService,
});
