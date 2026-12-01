import mongoose from 'mongoose';
import { Application } from '../models/Application.js';
import { ApplicationReview } from '../models/ApplicationReview.js';
import { Company } from '../models/Company.js';
import { CompanyMembership } from '../models/CompanyMembership.js';
import { Job } from '../models/Job.js';
import { APPLICATION_STATUSES } from '../models/shared/constants.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { assertValidStatusTransition } from './applicationStateMachine.js';
import { sanitizeApplicationSummary, sanitizeResumeMetadata } from './applicationService.js';
import { auditService as defaultAuditService } from './auditService.js';
import { cloudinaryService as defaultCloudinaryService } from './cloudinaryService.js';
import { emailService as defaultEmailService } from './emailService.js';
import { notificationService as defaultNotificationService } from './notificationService.js';

const RECOMMENDATIONS = ['strong_yes', 'yes', 'neutral', 'no', 'strong_no'];

const sanitizeReview = (rev, reviewerMap, actorUserId) => {
  const reviewer = reviewerMap.get(String(rev.reviewerId));
  const canViewNotes =
    rev.isSharedWithTeam || String(rev.reviewerId) === String(actorUserId);

  return {
    id: String(rev._id),
    applicationId: String(rev.applicationId),
    reviewerId: String(rev.reviewerId),
    reviewerName: reviewer?.name || 'Team Member',
    rating: rev.rating,
    recommendation: rev.recommendation,
    criteriaScores: rev.criteriaScores || {},
    privateNotes: canViewNotes ? rev.privateNotes || '' : '[Private to reviewer]',
    isSharedWithTeam: Boolean(rev.isSharedWithTeam),
    createdAt: rev.createdAt,
    updatedAt: rev.updatedAt,
  };
};

export const createRecruiterApplicationService = ({
  ApplicationModel = Application,
  ApplicationReviewModel = ApplicationReview,
  CompanyModel = Company,
  JobModel = Job,
  MembershipModel = CompanyMembership,
  UserModel = User,
  cloudinaryService = defaultCloudinaryService,
  auditService = defaultAuditService,
  notificationService = null,
  emailService = null,
} = {}) => {
  const assignHiringManagers = async ({
    companyId,
    jobId,
    actorUserId,
    actorMembershipRole,
    hiringManagerIds = [],
    ipAddress,
  }) => {
    if (!['owner', 'company_admin', 'recruiter'].includes(actorMembershipRole)) {
      throw new AppError(
        'Only Owner, Company Admin, or Recruiter can assign Hiring Managers.',
        403,
        'COMPANY_FORBIDDEN',
      );
    }

    const job = await JobModel.findOne({ _id: jobId, companyId });
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }

    if (!Array.isArray(hiringManagerIds)) {
      throw new AppError('hiringManagerIds must be an array.', 400, 'VALIDATION_ERROR');
    }

    const uniqueIds = [...new Set(hiringManagerIds.map((id) => String(id).trim()).filter(Boolean))];
    for (const id of uniqueIds) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        throw new AppError(`Invalid user ID: ${id}`, 400, 'INVALID_ID');
      }
    }

    if (uniqueIds.length > 0) {
      const memberships = await MembershipModel.find({
        companyId,
        userId: { $in: uniqueIds },
        status: 'active',
      }).lean();
      if (memberships.length !== uniqueIds.length) {
        throw new AppError(
          'All assigned users must be active members of this company.',
          400,
          'INVALID_ASSIGNMENT',
        );
      }
    }

    job.assignedHiringManagers = uniqueIds;
    await job.save();

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'JOB_HIRING_MANAGERS_UPDATED',
      resourceType: 'Job',
      resourceId: job._id,
      companyId,
      metadata: { assignedHiringManagers: uniqueIds },
      ipAddress,
    });

    return {
      jobId: String(job._id),
      assignedHiringManagers: uniqueIds,
    };
  };

  const assertApplicationAccess = async ({
    companyId,
    applicationId,
    actorUserId,
    actorMembershipRole,
  }) => {
    const application = await ApplicationModel.findOne({ _id: applicationId, companyId });
    if (!application) {
      throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
    }

    const job = await JobModel.findOne({ _id: application.jobId, companyId });
    if (!job) {
      throw new AppError('Associated job not found.', 404, 'JOB_NOT_FOUND');
    }

    if (actorMembershipRole === 'hiring_manager') {
      const isAssigned = (job.assignedHiringManagers || []).some(
        (id) => String(id) === String(actorUserId),
      );
      if (!isAssigned) {
        throw new AppError(
          'Hiring Managers can only access applications for jobs assigned to them.',
          403,
          'HIRING_MANAGER_UNASSIGNED',
        );
      }
    }

    return { application, job };
  };

  const listCompanyApplications = async ({
    companyId,
    actorUserId,
    actorMembershipRole,
    query = {},
  }) => {
    const page = query.page === undefined ? 1 : Number.parseInt(query.page, 10);
    const limit = query.limit === undefined ? 12 : Number.parseInt(query.limit, 10);
    if (!Number.isFinite(page) || page < 1) {
      throw new AppError('page must be a positive integer.', 400, 'VALIDATION_ERROR');
    }
    if (!Number.isFinite(limit) || limit < 1 || limit > 50) {
      throw new AppError('limit must be between 1 and 50.', 400, 'VALIDATION_ERROR');
    }

    const statusFilter = query.status ? String(query.status).trim() : '';
    if (statusFilter && !APPLICATION_STATUSES.includes(statusFilter)) {
      throw new AppError('Invalid application status filter.', 400, 'VALIDATION_ERROR');
    }

    const companyJobs = await JobModel.find({ companyId }).lean();
    let permittedJobIds = companyJobs.map((j) => String(j._id));

    if (actorMembershipRole === 'hiring_manager') {
      permittedJobIds = companyJobs
        .filter((j) =>
          (j.assignedHiringManagers || []).some((id) => String(id) === String(actorUserId)),
        )
        .map((j) => String(j._id));
    }

    const requestedJobId = query.jobId ? String(query.jobId).trim() : '';
    if (requestedJobId) {
      if (!mongoose.Types.ObjectId.isValid(requestedJobId)) {
        throw new AppError('Invalid jobId filter.', 400, 'INVALID_ID');
      }
      if (!permittedJobIds.includes(requestedJobId)) {
        throw new AppError(
          'You do not have permission to view applications for this job.',
          403,
          'HIRING_MANAGER_UNASSIGNED',
        );
      }
      permittedJobIds = [requestedJobId];
    }

    if (permittedJobIds.length === 0) {
      return {
        applications: [],
        pagination: { page, limit, total: 0, totalPages: 1 },
      };
    }

    const dbQuery = { companyId, jobId: { $in: permittedJobIds } };
    if (statusFilter) dbQuery.status = statusFilter;

    const allApps = await ApplicationModel.find(dbQuery).lean();

    const search = String(query.search || '').trim().toLowerCase();
    const isEligibleFilter = query.isEligible;
    const dateFrom = query.dateFrom ? new Date(query.dateFrom) : null;
    const dateTo = query.dateTo ? new Date(query.dateTo) : null;

    if (dateFrom && Number.isNaN(dateFrom.getTime())) {
      throw new AppError('Invalid dateFrom parameter.', 400, 'VALIDATION_ERROR');
    }
    if (dateTo && Number.isNaN(dateTo.getTime())) {
      throw new AppError('Invalid dateTo parameter.', 400, 'VALIDATION_ERROR');
    }

    const filtered = allApps.filter((app) => {
      if (isEligibleFilter === 'true' && !app.eligibilitySnapshot?.isEligible) return false;
      if (isEligibleFilter === 'false' && app.eligibilitySnapshot?.isEligible) return false;

      const createdAt = new Date(app.createdAt);
      if (dateFrom && createdAt < dateFrom) return false;
      if (dateTo && createdAt > dateTo) return false;

      if (search) {
        const snap = app.candidateProfileSnapshot || {};
        const haystack = [
          snap.fullName,
          snap.email,
          snap.headline,
          ...(snap.skills || []).map((s) => s.name),
          app.jobSnapshot?.title,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(search)) return false;
      }

      return true;
    });

    const sort = String(query.sort || 'score_desc');
    const sorted = [...filtered].sort((a, b) => {
      if (sort === 'oldest') return new Date(a.createdAt) - new Date(b.createdAt);
      if (sort === 'newest') return new Date(b.createdAt) - new Date(a.createdAt);
      return (b.matchingSnapshot?.totalScore ?? 0) - (a.matchingSnapshot?.totalScore ?? 0);
    });

    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;

    return {
      applications: sorted.slice(offset, offset + limit).map(sanitizeApplicationSummary),
      pagination: { page, limit, total, totalPages },
    };
  };

  const getCompanyApplicationDetails = async ({
    companyId,
    applicationId,
    actorUserId,
    actorMembershipRole,
    ipAddress,
  }) => {
    const { application } = await assertApplicationAccess({
      companyId,
      applicationId,
      actorUserId,
      actorMembershipRole,
    });

    const reviews = await ApplicationReviewModel.find({ applicationId: application._id }).lean();
    const reviewerIds = [...new Set(reviews.map((r) => String(r.reviewerId)))];
    const reviewers = reviewerIds.length
      ? await UserModel.find({ _id: { $in: reviewerIds } }).select('name').lean()
      : [];
    const reviewerMap = new Map(reviewers.map((u) => [String(u._id), u]));

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'APPLICATION_DETAIL_VIEWED',
      resourceType: 'Application',
      resourceId: application._id,
      companyId,
      ipAddress,
    });

    return {
      application: sanitizeApplicationSummary(application),
      reviews: reviews
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
        .map((r) => sanitizeReview(r, reviewerMap, actorUserId)),
    };
  };

  const getAuthorizedResumeAccess = async ({
    companyId,
    applicationId,
    actorUserId,
    actorMembershipRole,
    ipAddress,
  }) => {
    const { application } = await assertApplicationAccess({
      companyId,
      applicationId,
      actorUserId,
      actorMembershipRole,
    });

    if (!application.resumeSnapshot) {
      throw new AppError('No resume snapshot attached to this application.', 404, 'RESUME_NOT_FOUND');
    }

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'APPLICATION_RESUME_ACCESSED',
      resourceType: 'Resume',
      resourceId: application.resumeSnapshot.resumeId,
      companyId,
      metadata: { applicationId: String(application._id) },
      ipAddress,
    });

    return {
      ...sanitizeResumeMetadata(application.resumeSnapshot),
      authorizationStatus: 'authorized',
      storageProvider: 'cloudinary_private',
      downloadPath: `/api/companies/${companyId}/applications/${application._id}/resume/file`,
      deliveryNotice: cloudinaryService.isConfigured()
        ? 'Authorized private resume delivery is active.'
        : 'Authorized metadata verified. Configure Cloudinary credentials in server/.env for live binary streaming.',
    };
  };

  const getAuthorizedResumeFile = async ({
    companyId,
    applicationId,
    actorUserId,
    actorMembershipRole,
    ipAddress,
  }) => {
    const { application } = await assertApplicationAccess({
      companyId,
      applicationId,
      actorUserId,
      actorMembershipRole,
    });

    const snap = application.resumeSnapshot;
    if (!snap?.cloudinaryPublicId) {
      throw new AppError('No resume snapshot attached to this application.', 404, 'RESUME_NOT_FOUND');
    }

    const { buffer, contentType } = await cloudinaryService.fetchAssetBuffer({
      cloudinaryPublicId: snap.cloudinaryPublicId,
      resourceType: snap.resourceType || 'raw',
      deliveryType: snap.deliveryType || 'authenticated',
      mimeType: snap.mimeType,
      fileName: snap.fileName,
    });

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'APPLICATION_RESUME_FILE_DOWNLOADED',
      resourceType: 'Resume',
      resourceId: snap.resumeId,
      companyId,
      metadata: {
        applicationId: String(application._id),
        fileName: snap.fileName,
        version: snap.version || 1,
      },
      ipAddress,
    });

    return {
      buffer,
      contentType: snap.mimeType || contentType,
      fileName: snap.fileName || 'resume.pdf',
    };
  };

  const updateApplicationStatus = async ({
    companyId,
    applicationId,
    actorUserId,
    actorMembershipRole,
    nextStatus,
    note = '',
    ipAddress,
  }) => {
    const { application } = await assertApplicationAccess({
      companyId,
      applicationId,
      actorUserId,
      actorMembershipRole,
    });

    const previousStatus = application.status;
    assertValidStatusTransition({
      currentStatus: previousStatus,
      nextStatus,
      actorType: 'recruiter',
    });

    const cleanNote = String(note || '').trim().slice(0, 1000);
    if (nextStatus === 'rejected' && !cleanNote) {
      throw new AppError('A rejection note or reason is required.', 400, 'REASON_REQUIRED');
    }

    application.status = nextStatus;
    application.timeline.push({
      previousStatus,
      status: nextStatus,
      note: cleanNote || undefined,
      updatedBy: actorUserId,
      timestamp: new Date(),
    });
    await application.save();

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'APPLICATION_STATUS_UPDATED',
      resourceType: 'Application',
      resourceId: application._id,
      companyId,
      metadata: {
        previousStatus,
        newStatus: nextStatus,
        note: cleanNote || undefined,
      },
      ipAddress,
    });

    if (notificationService) {
      const [jobDoc, companyDoc, candidateDoc] = await Promise.all([
        JobModel.findById(application.jobId).select('title').lean(),
        CompanyModel.findById(companyId).select('name').lean(),
        UserModel.findById(application.candidateId).select('name').lean(),
      ]);
      const statusLabel = nextStatus.replace(/_/g, ' ');
      const jobTitle = jobDoc?.title || 'your role';
      const companyName = companyDoc?.name || 'the hiring team';
      const emailTemplate =
        ['shortlisted', 'offered', 'hired', 'rejected'].includes(nextStatus) &&
        emailService?.buildApplicationStatusEmailTemplate
          ? emailService.buildApplicationStatusEmailTemplate({
              candidateName: candidateDoc?.name || 'Candidate',
              jobTitle,
              companyName,
              status: nextStatus,
              note: cleanNote,
              applicationId: String(application._id),
            })
          : null;

      await notificationService.notifyUser({
        recipientId: application.candidateId,
        type: 'application_status_updated',
        title: `Application status: ${statusLabel}`,
        message: cleanNote
          ? `Your application for ${jobTitle} at ${companyName} is now ${statusLabel}. Note: ${cleanNote}`
          : `Your application for ${jobTitle} at ${companyName} is now ${statusLabel}.`,
        entityType: 'Application',
        entityId: application._id,
        actionUrl: `/candidate/applications/${application._id}`,
        dedupeKey: `app-status:${application._id}:${previousStatus}:${nextStatus}:${application.timeline.length}`,
        emailTemplate,
      });
    }

    return sanitizeApplicationSummary(application);
  };

  const upsertApplicationReview = async ({
    companyId,
    applicationId,
    actorUserId,
    actorMembershipRole,
    payload = {},
    ipAddress,
  }) => {
    const { application } = await assertApplicationAccess({
      companyId,
      applicationId,
      actorUserId,
      actorMembershipRole,
    });

    const rating = Number(payload.rating);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      throw new AppError('Rating must be a number between 1 and 5.', 400, 'VALIDATION_ERROR');
    }

    const recommendation = String(payload.recommendation || '').trim();
    if (!RECOMMENDATIONS.includes(recommendation)) {
      throw new AppError('Invalid review recommendation.', 400, 'VALIDATION_ERROR');
    }

    const criteriaScores = {};
    if (payload.criteriaScores) {
      for (const field of ['technical', 'experience', 'cultureFit']) {
        if (payload.criteriaScores[field] !== undefined && payload.criteriaScores[field] !== '') {
          const val = Number(payload.criteriaScores[field]);
          if (!Number.isFinite(val) || val < 1 || val > 5) {
            throw new AppError(`${field} score must be between 1 and 5.`, 400, 'VALIDATION_ERROR');
          }
          criteriaScores[field] = val;
        }
      }
    }

    const privateNotes = String(payload.privateNotes || '').trim().slice(0, 3000);
    const isSharedWithTeam = payload.isSharedWithTeam !== false;

    let review = await ApplicationReviewModel.findOne({
      applicationId: application._id,
      reviewerId: actorUserId,
    });

    if (review) {
      review.rating = rating;
      review.recommendation = recommendation;
      review.criteriaScores = criteriaScores;
      review.privateNotes = privateNotes || undefined;
      review.isSharedWithTeam = isSharedWithTeam;
      await review.save();
    } else {
      review = await ApplicationReviewModel.create({
        applicationId: application._id,
        jobId: application.jobId,
        companyId,
        reviewerId: actorUserId,
        rating,
        recommendation,
        criteriaScores,
        privateNotes: privateNotes || undefined,
        isSharedWithTeam,
      });
    }

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'APPLICATION_REVIEW_SAVED',
      resourceType: 'ApplicationReview',
      resourceId: review._id,
      companyId,
      metadata: {
        applicationId: String(application._id),
        rating,
        recommendation,
      },
      ipAddress,
    });

    const reviewer = await UserModel.findById(actorUserId).select('name').lean();
    const reviewerMap = new Map([[String(actorUserId), reviewer || { name: 'Team Member' }]]);
    return sanitizeReview(review, reviewerMap, actorUserId);
  };

  return {
    assignHiringManagers,
    listCompanyApplications,
    getCompanyApplicationDetails,
    getAuthorizedResumeAccess,
    getAuthorizedResumeFile,
    updateApplicationStatus,
    upsertApplicationReview,
  };
};

export const recruiterApplicationService = createRecruiterApplicationService({
  notificationService: defaultNotificationService,
  emailService: defaultEmailService,
});
