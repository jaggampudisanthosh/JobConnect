import { Company } from '../models/Company.js';
import { CompanyMembership } from '../models/CompanyMembership.js';
import { CompanyVerificationRequest } from '../models/CompanyVerificationRequest.js';
import {
  COMPANY_VERIFICATION_STATUSES,
  MAX_VERIFICATION_DOCS,
} from '../models/shared/constants.js';
import { AppError } from '../utils/AppError.js';
import { analyticsCache } from '../utils/analyticsCache.js';
import { runWithOptionalTransaction } from '../utils/transactions.js';
import { auditService as defaultAuditService } from './auditService.js';
import { cloudinaryService as defaultCloudinaryService } from './cloudinaryService.js';
import {
  sanitizeCompany,
  sanitizePrivateAsset,
  validatePrivateAssetInput,
} from './companyService.js';
import { createSignedAssetToken, validateUploadedFile } from './fileValidationService.js';
import { notificationService as defaultNotificationService } from './notificationService.js';
import { recommendationService as defaultRecommendationService } from './recommendationService.js';

const APPEAL_WINDOW_DAYS = 14;

const sanitizeVerificationRequest = (reqDoc) => ({
  id: String(reqDoc._id),
  companyId: String(reqDoc.companyId),
  submittedBy: String(reqDoc.submittedBy),
  submittedSnapshot: reqDoc.submittedSnapshot,
  supportingDocuments: (reqDoc.supportingDocuments || []).map((doc) => ({
    ...sanitizePrivateAsset(doc),
    downloadPath: doc.assetId
      ? `/api/companies/${reqDoc.companyId}/verification-requests/${reqDoc._id}/documents/${doc.assetId}/file`
      : null,
    adminDownloadPath: doc.assetId
      ? `/api/admin/verification-requests/${reqDoc._id}/documents/${doc.assetId}/file`
      : null,
  })),
  status: reqDoc.status,
  reviewedBy: reqDoc.reviewedBy ? String(reqDoc.reviewedBy) : null,
  reviewedAt: reqDoc.reviewedAt || null,
  decisionNotes: reqDoc.decisionNotes || '',
  createdAt: reqDoc.createdAt,
});

export const createCompanyVerificationService = ({
  CompanyModel = Company,
  MembershipModel = CompanyMembership,
  VerificationRequestModel = CompanyVerificationRequest,
  cloudinaryService = defaultCloudinaryService,
  recommendationService = null,
  notificationService = null,
  auditService = defaultAuditService,
  withTransaction = runWithOptionalTransaction,
} = {}) => {
  const notifyCompanyAdmins = async ({ companyId, extraRecipientIds = [], payloadBuilder }) => {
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
        ...payloadBuilder(recipientId),
      });
    }
  };
  const getVerificationOverview = async ({ companyId }) => {
    const [company, requests] = await Promise.all([
      CompanyModel.findById(companyId),
      VerificationRequestModel.find({ companyId }).lean(),
    ]);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }
    const sorted = [...requests].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return {
      company: sanitizeCompany(company),
      requests: sorted.map(sanitizeVerificationRequest),
    };
  };

  const submitVerificationRequest = async ({
    companyId,
    actorUserId,
    actorMembershipRole,
    supportingDocuments = [],
    ipAddress,
  }) => {
    if (!['owner', 'company_admin'].includes(actorMembershipRole)) {
      throw new AppError(
        'Only Owner or Company Admin can submit verification requests.',
        403,
        'COMPANY_FORBIDDEN',
      );
    }

    const company = await CompanyModel.findById(companyId);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }

    if (company.verificationStatus === 'verified') {
      throw new AppError('Company is already verified.', 409, 'ALREADY_VERIFIED');
    }
    if (company.verificationStatus === 'suspended') {
      throw new AppError(
        'Suspended companies cannot resubmit verification directly.',
        403,
        'COMPANY_SUSPENDED',
      );
    }
    if (company.verificationStatus === 'under_review') {
      throw new AppError(
        'A verification request is already under review.',
        409,
        'VERIFICATION_ALREADY_PENDING',
      );
    }

    if (
      !company.name ||
      !company.industry ||
      company.industry === 'Pending Setup' ||
      !company.location ||
      company.location === 'Pending Setup' ||
      !company.description ||
      company.description.startsWith('Company profile awaiting')
    ) {
      throw new AppError(
        'Complete your company profile (name, industry, location, description) before submitting for verification.',
        400,
        'INCOMPLETE_COMPANY_PROFILE',
      );
    }

    if (!Array.isArray(supportingDocuments) || supportingDocuments.length > MAX_VERIFICATION_DOCS) {
      throw new AppError(
        `Up to ${MAX_VERIFICATION_DOCS} supporting documents may be attached.`,
        400,
        'VALIDATION_ERROR',
      );
    }
    const validatedDocs = supportingDocuments.map((doc, idx) =>
      validatePrivateAssetInput(doc, `Supporting document #${idx + 1}`, {
        expectedCompanyId: company._id,
      }),
    );

    const existingRequests = await VerificationRequestModel.find({ companyId }).lean();
    if (existingRequests.some((r) => ['pending', 'under_review'].includes(r.status))) {
      throw new AppError(
        'A verification request is already pending review.',
        409,
        'VERIFICATION_ALREADY_PENDING',
      );
    }

    const createdRequest = await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};

      const [reqDoc] = await VerificationRequestModel.create(
        [
          {
            companyId: company._id,
            submittedBy: actorUserId,
            submittedSnapshot: {
              name: company.name,
              industry: company.industry,
              size: company.size,
              location: company.location,
              website: company.website,
              description: company.description,
              businessDetails: company.businessDetails,
            },
            supportingDocuments: validatedDocs,
            status: 'pending',
          },
        ],
        opts,
      );

      company.verificationStatus = 'under_review';
      company.rejectionReason = undefined;
      await company.save(opts);

      await auditService.recordAudit(
        {
          actorId: actorUserId,
          actorRole: 'recruiter',
          action: 'COMPANY_VERIFICATION_SUBMITTED',
          resourceType: 'CompanyVerificationRequest',
          resourceId: reqDoc._id,
          companyId: company._id,
          metadata: { documentCount: validatedDocs.length },
          ipAddress,
        },
        dbSession,
      );

      return reqDoc;
    });

    return {
      request: sanitizeVerificationRequest(createdRequest),
      company: sanitizeCompany(company, actorMembershipRole),
    };
  };

  const adminListCompanies = async ({ status } = {}) => {
    const query = {};
    if (status) {
      if (!COMPANY_VERIFICATION_STATUSES.includes(status)) {
        throw new AppError('Invalid verification status filter.', 400, 'VALIDATION_ERROR');
      }
      query.verificationStatus = status;
    }

    const [companies, requests] = await Promise.all([
      CompanyModel.find(query).lean(),
      VerificationRequestModel.find({}).lean(),
    ]);

    const sortedCompanies = [...companies].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    );
    const reqByCompany = new Map();
    for (const r of requests) {
      const key = String(r.companyId);
      if (!reqByCompany.has(key)) reqByCompany.set(key, []);
      reqByCompany.get(key).push(r);
    }

    return sortedCompanies.map((c) => {
      const companyReqs = (reqByCompany.get(String(c._id)) || []).sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
      );
      return {
        ...sanitizeCompany(c),
        latestVerificationRequest: companyReqs[0]
          ? sanitizeVerificationRequest(companyReqs[0])
          : null,
      };
    });
  };

  const adminGetCompanyDetails = async ({ companyId, adminUserId, ipAddress }) => {
    const [company, requests, memberships] = await Promise.all([
      CompanyModel.findById(companyId),
      VerificationRequestModel.find({ companyId }).lean(),
      MembershipModel.find({ companyId, status: 'active' }).lean(),
    ]);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }

    await auditService.recordAudit({
      actorId: adminUserId,
      actorRole: 'admin',
      action: 'ADMIN_COMPANY_VERIFICATION_INSPECTED',
      resourceType: 'Company',
      resourceId: company._id,
      companyId: company._id,
      ipAddress,
    });

    const sortedReqs = [...requests].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return {
      company: sanitizeCompany(company),
      activeMemberCount: memberships.length,
      verificationHistory: sortedReqs.map(sanitizeVerificationRequest),
    };
  };

  const adminReviewVerificationRequest = async ({
    requestId,
    adminUserId,
    decision,
    reason,
    ipAddress,
    userAgent,
  }) => {
    if (!['under_review', 'approved', 'rejected'].includes(decision)) {
      throw new AppError(
        "Decision must be 'under_review', 'approved', or 'rejected'.",
        400,
        'VALIDATION_ERROR',
      );
    }

    const cleanReason = String(reason || '').trim();
    if (decision === 'rejected' && !cleanReason) {
      throw new AppError('A reason is required when rejecting a company.', 400, 'REASON_REQUIRED');
    }

    const reqDoc = await VerificationRequestModel.findById(requestId);
    if (!reqDoc) {
      throw new AppError('Verification request not found.', 404, 'VERIFICATION_REQUEST_NOT_FOUND');
    }
    if (!['pending', 'under_review'].includes(reqDoc.status)) {
      throw new AppError('This verification request has already been decided.', 409, 'ALREADY_DECIDED');
    }

    const company = await CompanyModel.findById(reqDoc.companyId);
    if (!company) {
      throw new AppError('Associated company not found.', 404, 'COMPANY_NOT_FOUND');
    }

    const previousStatus = company.verificationStatus;

    await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};

      reqDoc.status = decision;
      reqDoc.reviewedBy = adminUserId;
      reqDoc.reviewedAt = new Date();
      reqDoc.decisionNotes = cleanReason || undefined;
      await reqDoc.save(opts);

      if (decision === 'under_review') {
        company.verificationStatus = 'under_review';
      } else if (decision === 'approved') {
        company.verificationStatus = 'verified';
        company.verifiedAt = new Date();
        company.verifiedBy = adminUserId;
        company.rejectionReason = undefined;
        company.suspensionReason = undefined;
      } else if (decision === 'rejected') {
        company.verificationStatus = 'rejected';
        company.rejectionReason = cleanReason;
        company.appealDeadlineAt = new Date(Date.now() + APPEAL_WINDOW_DAYS * 24 * 60 * 60 * 1000);
      }

      await company.save(opts);

      await auditService.recordAdminAction(
        {
          adminId: adminUserId,
          action: `COMPANY_VERIFICATION_${decision.toUpperCase()}`,
          targetType: 'Company',
          targetId: company._id,
          companyId: company._id,
          reason: cleanReason || undefined,
          previousState: { verificationStatus: previousStatus, requestStatus: 'pending' },
          newState: { verificationStatus: company.verificationStatus, requestStatus: decision },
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
      extraRecipientIds: [reqDoc.submittedBy],
      payloadBuilder: () => ({
        type:
          decision === 'approved'
            ? 'company_verified'
            : decision === 'under_review'
              ? 'company_verification_under_review'
              : 'company_verification_rejected',
        title:
          decision === 'approved'
            ? `${company.name} is now verified`
            : decision === 'under_review'
              ? `Verification under review for ${company.name}`
              : `Company verification rejected for ${company.name}`,
        message:
          decision === 'approved'
            ? 'Your company verification request has been approved. You can now publish jobs on JobConnect.'
            : decision === 'under_review'
              ? 'Your company verification submission is currently under review by platform governance.'
              : `Your company verification request was rejected.${cleanReason ? ` Reason: ${cleanReason}` : ''}`,
        entityType: 'Company',
        entityId: company._id,
        actionUrl: '/recruiter/company',
        dedupeKey: `company-verif:${reqDoc._id}:${decision}`,
      }),
    });

    return {
      request: sanitizeVerificationRequest(reqDoc),
      company: sanitizeCompany(company),
    };
  };

  const adminSuspendCompany = async ({
    companyId,
    adminUserId,
    reason,
    ipAddress,
    userAgent,
  }) => {
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) {
      throw new AppError('A reason is required when suspending a company.', 400, 'REASON_REQUIRED');
    }

    const company = await CompanyModel.findById(companyId);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }
    if (company.verificationStatus === 'suspended') {
      throw new AppError('Company is already suspended.', 409, 'ALREADY_SUSPENDED');
    }

    const previousStatus = company.verificationStatus;

    await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};

      company.verificationStatus = 'suspended';
      company.suspensionReason = cleanReason;
      company.appealDeadlineAt = new Date(Date.now() + APPEAL_WINDOW_DAYS * 24 * 60 * 60 * 1000);
      await company.save(opts);

      await auditService.recordAdminAction(
        {
          adminId: adminUserId,
          action: 'COMPANY_SUSPENDED',
          targetType: 'Company',
          targetId: company._id,
          companyId: company._id,
          reason: cleanReason,
          previousState: { verificationStatus: previousStatus },
          newState: { verificationStatus: 'suspended' },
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
      payloadBuilder: () => ({
        type: 'company_suspended',
        title: `${company.name} verification suspended`,
        message: `Company verification was suspended by moderation. Reason: ${cleanReason}`,
        entityType: 'Company',
        entityId: company._id,
        actionUrl: '/recruiter/company',
        dedupeKey: `company-suspended:${company._id}:${company.updatedAt?.getTime?.() || Date.now()}`,
      }),
    });

    return sanitizeCompany(company);
  };

  const uploadVerificationDocument = async ({
    companyId,
    actorUserId,
    actorMembershipRole,
    file,
    ipAddress,
  }) => {
    if (!['owner', 'company_admin'].includes(actorMembershipRole)) {
      throw new AppError(
        'Only Owner or Company Admin can upload verification documents.',
        403,
        'COMPANY_FORBIDDEN',
      );
    }

    const company = await CompanyModel.findById(companyId);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }

    const validated = validateUploadedFile(file, 'VERIFICATION_DOCUMENT');
    const uploaded = await cloudinaryService.uploadBuffer({
      buffer: validated.buffer,
      category: 'verification_documents',
      ownerId: String(company._id),
      resourceType: validated.resourceType,
      deliveryType: 'authenticated',
    });

    const uploadedAt = new Date();
    const assetRecord = {
      assetId: uploaded.assetId,
      cloudinaryPublicId: uploaded.cloudinaryPublicId,
      resourceType: validated.resourceType,
      deliveryType: 'authenticated',
      fileName: validated.fileName,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
      uploadedAt,
    };

    const assetToken = createSignedAssetToken({
      companyId: String(company._id),
      uploadedBy: String(actorUserId),
      ...assetRecord,
      uploadedAt: uploadedAt.toISOString(),
    });

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'VERIFICATION_DOCUMENT_UPLOADED',
      resourceType: 'Company',
      resourceId: company._id,
      companyId: company._id,
      metadata: { assetId: uploaded.assetId, fileName: validated.fileName },
      ipAddress,
    });

    return {
      document: sanitizePrivateAsset(assetRecord),
      assetToken,
    };
  };

  const getVerificationDocumentFile = async ({
    requestId,
    assetId,
    companyId = null,
    actorUserId,
    actorRole,
    ipAddress,
  }) => {
    const reqDoc = await VerificationRequestModel.findById(requestId);
    if (!reqDoc) {
      throw new AppError('Verification request not found.', 404, 'VERIFICATION_REQUEST_NOT_FOUND');
    }
    if (companyId && String(reqDoc.companyId) !== String(companyId)) {
      throw new AppError('You do not have access to this verification request.', 403, 'COMPANY_FORBIDDEN');
    }

    const doc = (reqDoc.supportingDocuments || []).find(
      (item, idx) => item.assetId === assetId || String(idx) === String(assetId),
    );
    if (!doc) {
      throw new AppError('Supporting verification document not found.', 404, 'ASSET_NOT_FOUND');
    }

    const { buffer, contentType } = await cloudinaryService.fetchAssetBuffer({
      cloudinaryPublicId: doc.cloudinaryPublicId,
      resourceType: doc.resourceType || (doc.mimeType?.startsWith('image/') ? 'image' : 'raw'),
      deliveryType: doc.deliveryType || 'authenticated',
      mimeType: doc.mimeType,
      fileName: doc.fileName,
    });

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole,
      action: 'VERIFICATION_DOCUMENT_ACCESSED',
      resourceType: 'CompanyVerificationRequest',
      resourceId: reqDoc._id,
      companyId: reqDoc.companyId,
      metadata: { assetId: doc.assetId || assetId, fileName: doc.fileName },
      ipAddress,
    });

    return {
      buffer,
      contentType: doc.mimeType || contentType,
      fileName: doc.fileName || 'verification-document.pdf',
    };
  };

  return {
    getVerificationOverview,
    submitVerificationRequest,
    uploadVerificationDocument,
    getVerificationDocumentFile,
    adminListCompanies,
    adminGetCompanyDetails,
    adminReviewVerificationRequest,
    adminSuspendCompany,
  };
};

export const companyVerificationService = createCompanyVerificationService({
  recommendationService: defaultRecommendationService,
  notificationService: defaultNotificationService,
});
