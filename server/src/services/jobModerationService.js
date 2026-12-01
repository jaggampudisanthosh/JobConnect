import { Company } from '../models/Company.js';
import { Job } from '../models/Job.js';
import { JobApproval } from '../models/JobApproval.js';
import { JobEditRequest } from '../models/JobEditRequest.js';
import { JOB_STATUSES } from '../models/shared/constants.js';
import { AppError } from '../utils/AppError.js';
import { analyticsCache } from '../utils/analyticsCache.js';
import { runWithOptionalTransaction } from '../utils/transactions.js';
import { auditService as defaultAuditService } from './auditService.js';
import { sanitizeCompany } from './companyService.js';
import { isJobExpired } from './jobDeadlineService.js';
import { notificationService as defaultNotificationService } from './notificationService.js';
import { recommendationService as defaultRecommendationService } from './recommendationService.js';
import { savedSearchService as defaultSavedSearchService } from './savedSearchService.js';
import {
  sanitizeApprovalRecord,
  sanitizeEditRequest,
  sanitizeJob,
} from './jobValidation.js';

export const createJobModerationService = ({
  JobModel = Job,
  CompanyModel = Company,
  JobApprovalModel = JobApproval,
  JobEditRequestModel = JobEditRequest,
  recommendationService = null,
  notificationService = null,
  savedSearchService = null,
  auditService = defaultAuditService,
  withTransaction = runWithOptionalTransaction,
} = {}) => {
  const adminListJobs = async ({ status, q = '' } = {}) => {
    const query = {};
    if (status) {
      if (!JOB_STATUSES.includes(status)) {
        throw new AppError('Invalid job status filter.', 400, 'VALIDATION_ERROR');
      }
      query.status = status;
    }

    const jobs = await JobModel.find(query).lean();
    const companyIds = [...new Set(jobs.map((j) => String(j.companyId)))];
    const companies = companyIds.length
      ? await CompanyModel.find({ _id: { $in: companyIds } }).lean()
      : [];
    const companyMap = new Map(companies.map((c) => [String(c._id), c]));
    const search = String(q || '').trim().toLowerCase();

    const sorted = [...jobs]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((job) => {
        const comp = companyMap.get(String(job.companyId));
        return {
          ...sanitizeJob(job),
          companyName: comp?.name || 'Unknown Company',
          companyVerificationStatus: comp?.verificationStatus || 'pending',
          companyTrusted: Boolean(comp?.isTrustedForAutoPublish),
        };
      });

    if (!search) return sorted;

    return sorted.filter((job) =>
      `${job.title} ${job.companyName} ${job.location || ''}`.toLowerCase().includes(search),
    );
  };

  const adminGetJobDetails = async ({ jobId, adminUserId, ipAddress }) => {
    const job = await JobModel.findById(jobId);
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }

    const [company, approvals, editRequests] = await Promise.all([
      CompanyModel.findById(job.companyId),
      JobApprovalModel.find({ jobId: job._id }).lean(),
      JobEditRequestModel.find({ jobId: job._id }).lean(),
    ]);

    await auditService.recordAudit({
      actorId: adminUserId,
      actorRole: 'admin',
      action: 'ADMIN_JOB_INSPECTED',
      resourceType: 'Job',
      resourceId: job._id,
      companyId: job.companyId,
      ipAddress,
    });

    return {
      job: sanitizeJob(job),
      company: company ? sanitizeCompany(company) : null,
      approvals: approvals
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map(sanitizeApprovalRecord),
      editRequests: editRequests
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map(sanitizeEditRequest),
    };
  };

  const adminReviewJob = async ({
    jobId,
    adminUserId,
    decision,
    reason,
    ipAddress,
    userAgent,
  }) => {
    if (!['approved', 'rejected'].includes(decision)) {
      throw new AppError("Decision must be 'approved' or 'rejected'.", 400, 'VALIDATION_ERROR');
    }

    const cleanReason = String(reason || '').trim();
    if (decision === 'rejected' && !cleanReason) {
      throw new AppError('A reason is required when rejecting a job.', 400, 'REASON_REQUIRED');
    }

    const job = await JobModel.findById(jobId);
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }
    if (job.status !== 'pending_approval') {
      throw new AppError('Only jobs pending approval can be reviewed here.', 409, 'INVALID_JOB_STATE');
    }

    const company = await CompanyModel.findById(job.companyId);
    if (!company) {
      throw new AppError('Associated company not found.', 404, 'COMPANY_NOT_FOUND');
    }

    if (decision === 'approved') {
      if (company.verificationStatus !== 'verified') {
        throw new AppError(
          'Cannot approve a job whose company is not verified.',
          409,
          'COMPANY_NOT_VERIFIED',
        );
      }
      if (isJobExpired(job)) {
        throw new AppError(
          'Cannot approve a job whose application deadline has expired.',
          400,
          'DEADLINE_EXPIRED',
        );
      }
    }

    const previousState = { status: job.status, approvalState: job.approvalState };

    await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};

      const approvals = await JobApprovalModel.find({ jobId: job._id, status: 'pending' }).lean();
      const latestPending = approvals.sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
      )[0];

      if (decision === 'approved') {
        job.status = 'open';
        job.approvalState = 'approved';
        job.visibility = 'public';
        job.publishedAt = job.publishedAt || new Date();
        job.moderationNote = cleanReason || undefined;
        await job.save(opts);

        if (!company.isTrustedForAutoPublish) {
          company.isTrustedForAutoPublish = true;
          company.firstJobApprovedAt = new Date();
          await company.save(opts);
        }
      } else {
        job.status = 'draft';
        job.approvalState = 'rejected';
        job.visibility = 'hidden';
        job.moderationNote = cleanReason;
        job.moderatedBy = adminUserId;
        await job.save(opts);
      }

      if (latestPending) {
        await JobApprovalModel.updateOne(
          { _id: latestPending._id },
          {
            $set: {
              status: decision,
              reviewedBy: adminUserId,
              reviewedAt: new Date(),
              reviewNote: cleanReason || undefined,
            },
          },
          opts,
        );
      }

      await auditService.recordAdminAction(
        {
          adminId: adminUserId,
          action: `JOB_APPROVAL_${decision.toUpperCase()}`,
          targetType: 'Job',
          targetId: job._id,
          companyId: job.companyId,
          reason: cleanReason || undefined,
          previousState,
          newState: { status: job.status, approvalState: job.approvalState },
          ipAddress,
          userAgent,
        },
        dbSession,
      );
    });

    if (recommendationService) {
      await recommendationService.invalidateForJob(job._id);
    }
    analyticsCache.invalidate();

    if (notificationService && job.createdBy) {
      await notificationService.notifyUser({
        recipientId: job.createdBy,
        type: decision === 'approved' ? 'job_approved' : 'job_rejected',
        title:
          decision === 'approved'
            ? `Job approved: ${job.title}`
            : `Job requires changes: ${job.title}`,
        message:
          decision === 'approved'
            ? `Your job posting "${job.title}" is now live and visible to candidates.`
            : `Your job posting "${job.title}" was returned to draft.${cleanReason ? ` Reason: ${cleanReason}` : ''}`,
        entityType: 'Job',
        entityId: job._id,
        actionUrl: '/recruiter/jobs',
        dedupeKey: `job-approval:${job._id}:${decision}:${job.updatedAt?.getTime?.() || Date.now()}`,
      });
    }

    if (decision === 'approved' && savedSearchService) {
      await savedSearchService.evaluateSavedSearchAlerts({ targetJobId: job._id });
    }
    analyticsCache.invalidate();

    return sanitizeJob(job);
  };

  const adminModerateJob = async ({
    jobId,
    adminUserId,
    action,
    reason,
    ipAddress,
    userAgent,
  }) => {
    if (!['suspend', 'remove', 'restore'].includes(action)) {
      throw new AppError("Action must be 'suspend', 'remove', or 'restore'.", 400, 'VALIDATION_ERROR');
    }

    const cleanReason = String(reason || '').trim();
    if (['suspend', 'remove'].includes(action) && !cleanReason) {
      throw new AppError(
        `A reason is required when ${action === 'suspend' ? 'suspending' : 'removing'} a job.`,
        400,
        'REASON_REQUIRED',
      );
    }

    const job = await JobModel.findById(jobId);
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }

    const previousState = { status: job.status, visibility: job.visibility };

    if (action === 'restore') {
      if (job.status !== 'suspended') {
        throw new AppError('Only suspended jobs can be restored.', 409, 'INVALID_JOB_STATE');
      }
      const company = await CompanyModel.findById(job.companyId);
      if (!company || company.verificationStatus !== 'verified') {
        throw new AppError('Company must be verified to restore job.', 409, 'COMPANY_NOT_VERIFIED');
      }
      if (isJobExpired(job)) {
        throw new AppError('Cannot restore an expired job.', 400, 'DEADLINE_EXPIRED');
      }
      job.status = 'open';
      job.visibility = 'public';
      job.moderationNote = cleanReason || undefined;
    } else {
      job.status = action === 'suspend' ? 'suspended' : 'moderated_removed';
      job.visibility = 'hidden';
      job.moderationNote = cleanReason;
      job.moderatedBy = adminUserId;
    }

    await job.save();

    await auditService.recordAdminAction({
      adminId: adminUserId,
      action: `JOB_MODERATED_${action.toUpperCase()}`,
      targetType: 'Job',
      targetId: job._id,
      companyId: job.companyId,
      reason: cleanReason || undefined,
      previousState,
      newState: { status: job.status, visibility: job.visibility },
      ipAddress,
      userAgent,
    });

    if (recommendationService) {
      await recommendationService.invalidateForJob(job._id);
    }
    analyticsCache.invalidate();

    if (notificationService && job.createdBy) {
      await notificationService.notifyUser({
        recipientId: job.createdBy,
        type: `job_moderated_${action}`,
        title: `Job ${action === 'restore' ? 'restored' : action === 'suspend' ? 'suspended' : 'removed'}: ${job.title}`,
        message:
          action === 'restore'
            ? `Your job posting "${job.title}" has been restored by moderation.`
            : `Your job posting "${job.title}" was ${action === 'suspend' ? 'suspended' : 'removed'} by moderation. Reason: ${cleanReason}`,
        entityType: 'Job',
        entityId: job._id,
        actionUrl: '/recruiter/jobs',
        dedupeKey: `job-moderate:${job._id}:${action}:${job.updatedAt?.getTime?.() || Date.now()}`,
      });
    }

    return sanitizeJob(job);
  };

  const adminListEditRequests = async ({ status = 'pending' } = {}) => {
    const query = status ? { status } : {};
    const requests = await JobEditRequestModel.find(query).lean();
    const jobIds = [...new Set(requests.map((r) => String(r.jobId)))];
    const jobs = jobIds.length ? await JobModel.find({ _id: { $in: jobIds } }).lean() : [];
    const jobMap = new Map(jobs.map((j) => [String(j._id), j]));

    const sorted = [...requests].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return sorted.map((reqDoc) => ({
      ...sanitizeEditRequest(reqDoc),
      currentJobTitle: jobMap.get(String(reqDoc.jobId))?.title || '',
    }));
  };

  const adminReviewEditRequest = async ({
    requestId,
    adminUserId,
    decision,
    reason,
    ipAddress,
    userAgent,
  }) => {
    if (!['approved', 'rejected'].includes(decision)) {
      throw new AppError("Decision must be 'approved' or 'rejected'.", 400, 'VALIDATION_ERROR');
    }

    const cleanReason = String(reason || '').trim();
    if (decision === 'rejected' && !cleanReason) {
      throw new AppError(
        'A reason is required when rejecting job edit requests.',
        400,
        'REASON_REQUIRED',
      );
    }

    const editReq = await JobEditRequestModel.findById(requestId);
    if (!editReq) {
      throw new AppError('Job edit request not found.', 404, 'EDIT_REQUEST_NOT_FOUND');
    }
    if (editReq.status !== 'pending') {
      throw new AppError('This job edit request has already been reviewed.', 409, 'ALREADY_DECIDED');
    }

    const job = await JobModel.findById(editReq.jobId);
    if (!job) {
      throw new AppError('Associated job not found.', 404, 'JOB_NOT_FOUND');
    }

    await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};

      editReq.status = decision;
      editReq.reviewedBy = adminUserId;
      editReq.reviewedAt = new Date();
      editReq.reviewNote = cleanReason || undefined;
      await editReq.save(opts);

      if (decision === 'approved') {
        Object.assign(job, editReq.proposedChanges);
        await job.save(opts);
      }

      await auditService.recordAdminAction(
        {
          adminId: adminUserId,
          action: `JOB_EDIT_REQUEST_${decision.toUpperCase()}`,
          targetType: 'JobEditRequest',
          targetId: editReq._id,
          companyId: editReq.companyId,
          reason: cleanReason || undefined,
          previousState: { editRequestStatus: 'pending' },
          newState: {
            editRequestStatus: decision,
            appliedFields: decision === 'approved' ? Object.keys(editReq.proposedChanges || {}) : [],
          },
          ipAddress,
          userAgent,
        },
        dbSession,
      );
    });

    if (recommendationService) {
      await recommendationService.invalidateForJob(job._id);
    }

    return {
      editRequest: sanitizeEditRequest(editReq),
      job: sanitizeJob(job),
    };
  };

  return {
    adminListJobs,
    adminGetJobDetails,
    adminReviewJob,
    adminModerateJob,
    adminListEditRequests,
    adminReviewEditRequest,
  };
};

export const jobModerationService = createJobModerationService({
  recommendationService: defaultRecommendationService,
  notificationService: defaultNotificationService,
  savedSearchService: defaultSavedSearchService,
});
