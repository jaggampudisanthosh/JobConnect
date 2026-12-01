import { Company } from '../models/Company.js';
import { Job } from '../models/Job.js';
import { JobApproval } from '../models/JobApproval.js';
import { JobEditRequest } from '../models/JobEditRequest.js';
import { JOB_STATUSES } from '../models/shared/constants.js';
import { AppError } from '../utils/AppError.js';
import { runWithOptionalTransaction } from '../utils/transactions.js';
import { auditService as defaultAuditService } from './auditService.js';
import { isJobExpired } from './jobDeadlineService.js';
import { recommendationService as defaultRecommendationService } from './recommendationService.js';
import { savedSearchService as defaultSavedSearchService } from './savedSearchService.js';
import {
  IMPORTANT_EDIT_FIELDS,
  MINOR_EDIT_FIELDS,
  sanitizeApprovalRecord,
  sanitizeEditRequest,
  sanitizeJob,
  slugifyJobTitle,
  validateJobPayload,
} from './jobValidation.js';

const CAN_EDIT_JOB_ROLES = ['owner', 'company_admin', 'recruiter'];

const valuesEqual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export const createJobService = ({
  JobModel = Job,
  CompanyModel = Company,
  JobApprovalModel = JobApproval,
  JobEditRequestModel = JobEditRequest,
  recommendationService = null,
  savedSearchService = null,
  auditService = defaultAuditService,
  withTransaction = runWithOptionalTransaction,
} = {}) => {
  const assertCanMutateJobs = (role) => {
    if (!CAN_EDIT_JOB_ROLES.includes(role)) {
      throw new AppError(
        'Only Owner, Company Admin, or Recruiter can create or modify jobs.',
        403,
        'COMPANY_FORBIDDEN',
      );
    }
  };

  const listCompanyJobs = async ({ companyId, status } = {}) => {
    const query = { companyId };
    if (status) {
      if (!JOB_STATUSES.includes(status)) {
        throw new AppError('Invalid job status filter.', 400, 'VALIDATION_ERROR');
      }
      query.status = status;
    }

    const jobs = await JobModel.find(query).lean();
    const sorted = [...jobs].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return sorted.map(sanitizeJob);
  };

  const getCompanyJobDetails = async ({ companyId, jobId }) => {
    const [job, approvals, editRequests] = await Promise.all([
      JobModel.findOne({ _id: jobId, companyId }),
      JobApprovalModel.find({ jobId, companyId }).lean(),
      JobEditRequestModel.find({ jobId, companyId }).lean(),
    ]);
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }

    return {
      job: sanitizeJob(job),
      approvals: approvals
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map(sanitizeApprovalRecord),
      editRequests: editRequests
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map(sanitizeEditRequest),
    };
  };

  const createJobDraft = async ({
    companyId,
    actorUserId,
    actorMembershipRole,
    payload,
    ipAddress,
  }) => {
    assertCanMutateJobs(actorMembershipRole);

    const company = await CompanyModel.findById(companyId);
    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }

    const clean = validateJobPayload(payload, { isUpdate: false });

    const created = await JobModel.create({
      ...clean,
      companyId,
      createdBy: actorUserId,
      slug: slugifyJobTitle(clean.title),
      status: 'draft',
      approvalState: 'not_required',
      visibility: 'hidden',
    });

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'JOB_DRAFT_CREATED',
      resourceType: 'Job',
      resourceId: created._id,
      companyId,
      metadata: { title: created.title },
      ipAddress,
    });

    return sanitizeJob(created);
  };

  const updateJob = async ({
    companyId,
    jobId,
    actorUserId,
    actorMembershipRole,
    payload,
    ipAddress,
  }) => {
    assertCanMutateJobs(actorMembershipRole);

    const job = await JobModel.findOne({ _id: jobId, companyId });
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }

    if (['moderated_removed', 'suspended'].includes(job.status)) {
      throw new AppError(
        'Suspended or removed jobs cannot be edited.',
        403,
        'JOB_MODERATION_LOCKED',
      );
    }

    const clean = validateJobPayload(payload, { isUpdate: true });
    const incomingKeys = Object.keys(clean);
    if (incomingKeys.length === 0) {
      throw new AppError('No valid job fields provided.', 400, 'VALIDATION_ERROR');
    }

    if (
      clean.minExperienceYears !== undefined ||
      clean.maxExperienceYears !== undefined
    ) {
      const nextMin =
        clean.minExperienceYears !== undefined ? clean.minExperienceYears : job.minExperienceYears;
      const nextMax =
        clean.maxExperienceYears !== undefined ? clean.maxExperienceYears : job.maxExperienceYears;
      if (nextMin != null && nextMax != null && nextMax < nextMin) {
        throw new AppError(
          'maxExperienceYears must be greater than or equal to minExperienceYears.',
          400,
          'VALIDATION_ERROR',
        );
      }
    }

    // If job is not yet live/approved, apply all validated edits directly to the draft/closed job
    if (job.status !== 'open' || job.approvalState !== 'approved') {
      if (job.status === 'pending_approval') {
        throw new AppError(
          'Jobs awaiting initial Admin approval cannot be edited until reviewed.',
          409,
          'JOB_PENDING_APPROVAL',
        );
      }
      Object.assign(job, clean);
      if (job.status === 'expired' && clean.applicationDeadline) {
        job.status = 'draft';
      }
      await job.save();

      await auditService.recordAudit({
        actorId: actorUserId,
        actorRole: 'recruiter',
        action: 'JOB_DRAFT_UPDATED',
        resourceType: 'Job',
        resourceId: job._id,
        companyId,
        metadata: { updatedFields: incomingKeys },
        ipAddress,
      });

      return {
        job: sanitizeJob(job),
        reapprovalRequired: false,
        editRequest: null,
      };
    }

    // Selective reapproval for live approved jobs
    const minorChanges = {};
    const importantChanges = {};

    for (const key of incomingKeys) {
      const currentVal =
        key === 'mandatorySkills' || key === 'preferredSkills'
          ? (job[key] || []).map((s) => ({ name: s.name, normalizedName: s.normalizedName }))
          : job[key];

      if (valuesEqual(currentVal, clean[key])) continue;

      if (IMPORTANT_EDIT_FIELDS.includes(key)) {
        importantChanges[key] = clean[key];
      } else if (MINOR_EDIT_FIELDS.includes(key)) {
        minorChanges[key] = clean[key];
      }
    }

    const minorKeys = Object.keys(minorChanges);
    const importantKeys = Object.keys(importantChanges);

    if (minorKeys.length === 0 && importantKeys.length === 0) {
      return { job: sanitizeJob(job), reapprovalRequired: false, editRequest: null };
    }

    if (importantKeys.length > 0) {
      const existingPending = await JobEditRequestModel.findOne({
        jobId: job._id,
        status: 'pending',
      });
      if (existingPending) {
        throw new AppError(
          'An important edit request is already pending Admin review for this job.',
          409,
          'EDIT_REQUEST_ALREADY_PENDING',
        );
      }
    }

    let createdEditRequest = null;

    await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};

      if (minorKeys.length > 0) {
        Object.assign(job, minorChanges);
        await job.save(opts);
      }

      if (importantKeys.length > 0) {
        const [editReq] = await JobEditRequestModel.create(
          [
            {
              jobId: job._id,
              companyId,
              requestedBy: actorUserId,
              proposedChanges: importantChanges,
              reason: payload.editReason
                ? String(payload.editReason).trim().slice(0, 1000)
                : 'Important job terms update',
              status: 'pending',
            },
          ],
          opts,
        );
        createdEditRequest = editReq;
      }

      await auditService.recordAudit(
        {
          actorId: actorUserId,
          actorRole: 'recruiter',
          action: importantKeys.length > 0 ? 'JOB_EDIT_REQUEST_SUBMITTED' : 'JOB_MINOR_UPDATED',
          resourceType: 'Job',
          resourceId: job._id,
          companyId,
          metadata: {
            minorFields: minorKeys,
            importantFields: importantKeys,
          },
          ipAddress,
        },
        dbSession,
      );
    });

    if (recommendationService) {
      await recommendationService.invalidateForJob(job._id);
    }

    return {
      job: sanitizeJob(job),
      reapprovalRequired: importantKeys.length > 0,
      editRequest: createdEditRequest ? sanitizeEditRequest(createdEditRequest) : null,
    };
  };

  const submitJobForPublication = async ({
    companyId,
    jobId,
    actorUserId,
    actorMembershipRole,
    ipAddress,
  }) => {
    assertCanMutateJobs(actorMembershipRole);

    const [company, job] = await Promise.all([
      CompanyModel.findById(companyId),
      JobModel.findOne({ _id: jobId, companyId }),
    ]);

    if (!company) {
      throw new AppError('Company not found.', 404, 'COMPANY_NOT_FOUND');
    }
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }

    if (company.verificationStatus !== 'verified') {
      throw new AppError(
        `Jobs cannot be published while company verification status is '${company.verificationStatus}'.`,
        403,
        'COMPANY_NOT_VERIFIED',
      );
    }

    if (['moderated_removed', 'suspended'].includes(job.status)) {
      throw new AppError(
        'Moderated or suspended jobs cannot be published.',
        403,
        'JOB_MODERATION_LOCKED',
      );
    }

    if (job.status === 'pending_approval') {
      throw new AppError('Job is already pending Admin approval.', 409, 'JOB_ALREADY_PENDING');
    }
    if (job.status === 'open') {
      throw new AppError('Job is already open and published.', 409, 'JOB_ALREADY_OPEN');
    }

    if (isJobExpired(job)) {
      throw new AppError(
        'Cannot publish a job whose application deadline has already passed.',
        400,
        'DEADLINE_EXPIRED',
      );
    }

    const isTrusted = Boolean(company.isTrustedForAutoPublish);

    const approvalRecord = await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};

      if (isTrusted) {
        job.status = 'open';
        job.approvalState = 'approved';
        job.visibility = 'public';
        job.publishedAt = job.publishedAt || new Date();
        job.closedAt = undefined;
        await job.save(opts);

        const [approval] = await JobApprovalModel.create(
          [
            {
              jobId: job._id,
              companyId,
              submittedBy: actorUserId,
              isFirstCompanyJob: false,
              status: 'approved',
              reviewedAt: new Date(),
              reviewNote: 'Auto-published via trusted company status.',
            },
          ],
          opts,
        );

        await auditService.recordAudit(
          {
            actorId: actorUserId,
            actorRole: 'recruiter',
            action: 'JOB_PUBLISHED_TRUSTED',
            resourceType: 'Job',
            resourceId: job._id,
            companyId,
            ipAddress,
          },
          dbSession,
        );

        return approval;
      }

      // First job requires Admin approval
      job.status = 'pending_approval';
      job.approvalState = 'pending';
      job.visibility = 'hidden';
      await job.save(opts);

      const [approval] = await JobApprovalModel.create(
        [
          {
            jobId: job._id,
            companyId,
            submittedBy: actorUserId,
            isFirstCompanyJob: true,
            status: 'pending',
          },
        ],
        opts,
      );

      await auditService.recordAudit(
        {
          actorId: actorUserId,
          actorRole: 'recruiter',
          action: 'JOB_SUBMITTED_FOR_APPROVAL',
          resourceType: 'Job',
          resourceId: job._id,
          companyId,
          metadata: { isFirstCompanyJob: true },
          ipAddress,
        },
        dbSession,
      );

      return approval;
    });

    if (recommendationService) {
      await recommendationService.invalidateForJob(job._id);
    }

    if (isTrusted && savedSearchService) {
      await savedSearchService.evaluateSavedSearchAlerts({ targetJobId: job._id });
    }

    return {
      job: sanitizeJob(job),
      approval: sanitizeApprovalRecord(approvalRecord),
      requiresAdminApproval: !isTrusted,
    };
  };

  const closeJob = async ({
    companyId,
    jobId,
    actorUserId,
    actorMembershipRole,
    ipAddress,
  }) => {
    assertCanMutateJobs(actorMembershipRole);

    const job = await JobModel.findOne({ _id: jobId, companyId });
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }
    if (['closed', 'expired', 'moderated_removed'].includes(job.status)) {
      throw new AppError('Job is already closed or inactive.', 409, 'JOB_ALREADY_CLOSED');
    }

    job.status = 'closed';
    job.visibility = 'hidden';
    job.closedAt = new Date();
    await job.save();

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'JOB_CLOSED_MANUALLY',
      resourceType: 'Job',
      resourceId: job._id,
      companyId,
      ipAddress,
    });

    if (recommendationService) {
      await recommendationService.invalidateForJob(job._id);
    }

    return sanitizeJob(job);
  };

  return {
    listCompanyJobs,
    getCompanyJobDetails,
    createJobDraft,
    updateJob,
    submitJobForPublication,
    closeJob,
  };
};

export const jobService = createJobService({
  recommendationService: defaultRecommendationService,
  savedSearchService: defaultSavedSearchService,
});
