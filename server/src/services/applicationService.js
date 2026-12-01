import { Application } from '../models/Application.js';
import { CandidateProfile } from '../models/CandidateProfile.js';
import { Company } from '../models/Company.js';
import { Job } from '../models/Job.js';
import { Resume } from '../models/Resume.js';
import { Skill } from '../models/Skill.js';
import { APPLICATION_STATUSES } from '../models/shared/constants.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { runWithOptionalTransaction } from '../utils/transactions.js';
import { assertValidStatusTransition } from './applicationStateMachine.js';
import { auditService as defaultAuditService } from './auditService.js';
import { cloudinaryService as defaultCloudinaryService } from './cloudinaryService.js';
import { isJobPubliclyVisible, jobDeadlineService as defaultDeadlineService } from './jobDeadlineService.js';
import {
  buildImmutableSnapshots,
  buildSkillAliasMap,
  evaluateMatchingAndEligibility,
} from './matchingAndEligibilityService.js';
import { recommendationService as defaultRecommendationService } from './recommendationService.js';

export const sanitizeResumeMetadata = (resume) => {
  if (!resume) return null;
  return {
    id: String(resume._id || resume.resumeId),
    fileName: resume.fileName,
    mimeType: resume.mimeType,
    sizeBytes: resume.sizeBytes,
    version: resume.version || 1,
    isActive: resume.isActive ?? true,
    capturedAt: resume.capturedAt || resume.createdAt || null,
  };
};

export const sanitizeApplicationSummary = (app) => ({
  id: String(app._id),
  jobId: String(app.jobId),
  companyId: String(app.companyId),
  candidateId: String(app.candidateId),
  status: app.status,
  isActive: Boolean(app.isActive),
  coverLetter: app.coverLetter || '',
  jobSnapshot: app.jobSnapshot || null,
  candidateProfileSnapshot: app.candidateProfileSnapshot || null,
  resumeSnapshot: app.resumeSnapshot
    ? {
        ...sanitizeResumeMetadata(app.resumeSnapshot),
        downloadPath: `/api/applications/${app._id}/resume/file`,
      }
    : null,
  matchingSnapshot: app.matchingSnapshot || null,
  eligibilitySnapshot: app.eligibilitySnapshot || null,
  timeline: (app.timeline || []).map((ev) => ({
    previousStatus: ev.previousStatus || null,
    status: ev.status,
    note: ev.note || '',
    updatedBy: ev.updatedBy ? String(ev.updatedBy) : null,
    timestamp: ev.timestamp,
  })),
  withdrawnAt: app.withdrawnAt || null,
  createdAt: app.createdAt,
  updatedAt: app.updatedAt,
});

export const createApplicationService = ({
  ApplicationModel = Application,
  JobModel = Job,
  CompanyModel = Company,
  CandidateProfileModel = CandidateProfile,
  ResumeModel = Resume,
  UserModel = User,
  SkillModel = null,
  deadlineService = defaultDeadlineService,
  cloudinaryService = defaultCloudinaryService,
  recommendationService = null,
  auditService = defaultAuditService,
  withTransaction = runWithOptionalTransaction,
} = {}) => {
  const listCandidateResumes = async (candidateId) => {
    const resumes = await ResumeModel.find({ candidateId, isActive: true }).lean();
    const sorted = [...resumes].sort((a, b) => (b.version || 1) - (a.version || 1));
    return sorted.map(sanitizeResumeMetadata);
  };

  const prepareApplication = async ({ candidateId, jobId }) => {
    const now = new Date();
    await deadlineService.closeExpiredJobs({ now });

    const job = await JobModel.findById(jobId);
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }
    const company = await CompanyModel.findById(job.companyId);
    if (!isJobPubliclyVisible(job, company, now)) {
      throw new AppError('This job is not currently accepting applications.', 400, 'JOB_NOT_OPEN');
    }

    const [profile, resumes, existingActive, catalogSkills] = await Promise.all([
      CandidateProfileModel.findOne({ userId: candidateId }).lean(),
      ResumeModel.find({ candidateId, isActive: true }).lean(),
      ApplicationModel.findOne({ jobId, candidateId, isActive: true }).lean(),
      SkillModel ? SkillModel.find({ isActive: true }).lean() : Promise.resolve([]),
    ]);

    const evaluation = evaluateMatchingAndEligibility({
      profile: profile || {},
      job,
      skillAliasMap: buildSkillAliasMap(catalogSkills),
    });

    const sortedResumes = [...resumes].sort((a, b) => (b.version || 1) - (a.version || 1));

    return {
      jobId: String(job._id),
      jobTitle: job.title,
      companyName: company.name,
      alreadyApplied: Boolean(existingActive),
      activeApplicationId: existingActive ? String(existingActive._id) : null,
      resumes: sortedResumes.map(sanitizeResumeMetadata),
      hasActiveResume: sortedResumes.length > 0,
      mediaUploadNotice:
        sortedResumes.length === 0
          ? 'No active resume found. Upload a PDF or DOCX resume in Resume Management before applying (media upload phase enabled).'
          : null,
      matchingPreview: evaluation.matchingSnapshot,
      eligibilityPreview: evaluation.eligibilitySnapshot,
      eligibilityStatus: evaluation.eligibilityStatus,
      explanations: evaluation.explanations,
    };
  };

  const applyToJob = async ({
    candidateId,
    jobId,
    resumeId,
    coverLetter = '',
    acknowledgedWarning = false,
    ipAddress,
  }) => {
    const now = new Date();
    await deadlineService.closeExpiredJobs({ now });

    const [user, job] = await Promise.all([
      UserModel.findById(candidateId).select('name email role accountStatus isEmailVerified'),
      JobModel.findById(jobId),
    ]);

    if (!user) {
      throw new AppError('Candidate user not found.', 404, 'USER_NOT_FOUND');
    }
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }

    const company = await CompanyModel.findById(job.companyId);
    if (!isJobPubliclyVisible(job, company, now)) {
      throw new AppError(
        'This job is closed, expired, or not publicly available for applications.',
        400,
        'JOB_NOT_OPEN',
      );
    }

    const cleanCoverLetter = String(coverLetter || '').trim();
    if (cleanCoverLetter.length > 4000) {
      throw new AppError('Cover letter must not exceed 4000 characters.', 400, 'VALIDATION_ERROR');
    }

    const existingActive = await ApplicationModel.findOne({
      jobId: job._id,
      candidateId: user._id,
      isActive: true,
    });
    if (existingActive) {
      throw new AppError(
        'You already have an active application for this job.',
        409,
        'DUPLICATE_APPLICATION',
      );
    }

    const profile = await CandidateProfileModel.findOne({ userId: user._id }).lean();

    let selectedResume = null;
    if (resumeId) {
      selectedResume = await ResumeModel.findOne({
        _id: resumeId,
        candidateId: user._id,
        isActive: true,
      });
      if (!selectedResume) {
        throw new AppError(
          'Selected resume not found or is no longer active.',
          404,
          'RESUME_NOT_FOUND',
        );
      }
    } else {
      if (profile?.activeResumeId) {
        selectedResume = await ResumeModel.findOne({
          _id: profile.activeResumeId,
          candidateId: user._id,
          isActive: true,
        });
      }
      if (!selectedResume) {
        const activeResumes = await ResumeModel.find({
          candidateId: user._id,
          isActive: true,
        }).lean();
        selectedResume = activeResumes.sort((a, b) => (b.version || 1) - (a.version || 1))[0] || null;
      }
    }

    if (!selectedResume) {
      throw new AppError(
        'An active resume is required before submitting an application. Binary resume uploads will be enabled in the media upload phase.',
        400,
        'RESUME_REQUIRED',
      );
    }

    const snapshots = buildImmutableSnapshots({
      user,
      profile: profile || {},
      resume: selectedResume,
      job,
      company,
      acknowledgedWarning,
    });

    try {
      const created = await withTransaction(async (dbSession) => {
        const opts = dbSession ? { session: dbSession } : {};

        const dupCheck = await ApplicationModel.findOne({
          jobId: job._id,
          candidateId: user._id,
          isActive: true,
        });
        if (dupCheck) {
          throw new AppError(
            'You already have an active application for this job.',
            409,
            'DUPLICATE_APPLICATION',
          );
        }

        const [application] = await ApplicationModel.create(
          [
            {
              jobId: job._id,
              companyId: company._id,
              candidateId: user._id,
              status: 'applied',
              isActive: true,
              coverLetter: cleanCoverLetter || undefined,
              ...snapshots,
              timeline: [
                {
                  previousStatus: null,
                  status: 'applied',
                  note: 'Application submitted',
                  updatedBy: user._id,
                  timestamp: new Date(),
                },
              ],
            },
          ],
          opts,
        );

        await auditService.recordAudit(
          {
            actorId: user._id,
            actorRole: 'candidate',
            action: 'APPLICATION_SUBMITTED',
            resourceType: 'Application',
            resourceId: application._id,
            companyId: company._id,
            metadata: {
              jobId: String(job._id),
              isEligible: snapshots.eligibilitySnapshot.isEligible,
              matchScore: snapshots.matchingSnapshot.totalScore,
            },
            ipAddress,
          },
          dbSession,
        );

        return application;
      });

      if (recommendationService) {
        await recommendationService.invalidateForCandidate(user._id);
      }

      return sanitizeApplicationSummary(created);
    } catch (error) {
      if (error?.code === 11000) {
        throw new AppError(
          'You already have an active application for this job.',
          409,
          'DUPLICATE_APPLICATION',
        );
      }
      throw error;
    }
  };

  const listMyApplications = async ({ candidateId, status, page = 1, limit = 12 } = {}) => {
    const parsedPage = Number.parseInt(page, 10);
    const parsedLimit = Number.parseInt(limit, 10);
    if (!Number.isFinite(parsedPage) || parsedPage < 1) {
      throw new AppError('page must be a positive integer.', 400, 'VALIDATION_ERROR');
    }
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      throw new AppError('limit must be between 1 and 50.', 400, 'VALIDATION_ERROR');
    }

    const query = { candidateId };
    if (status) {
      if (!APPLICATION_STATUSES.includes(status)) {
        throw new AppError('Invalid application status filter.', 400, 'VALIDATION_ERROR');
      }
      query.status = status;
    }

    const apps = await ApplicationModel.find(query).lean();
    const sorted = [...apps].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / parsedLimit));
    const offset = (parsedPage - 1) * parsedLimit;

    return {
      applications: sorted.slice(offset, offset + parsedLimit).map(sanitizeApplicationSummary),
      pagination: {
        page: parsedPage,
        limit: parsedLimit,
        total,
        totalPages,
      },
    };
  };

  const getMyApplicationDetails = async ({ candidateId, applicationId }) => {
    const application = await ApplicationModel.findById(applicationId);
    if (!application) {
      throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
    }
    if (String(application.candidateId) !== String(candidateId)) {
      throw new AppError('You do not have access to this application.', 403, 'FORBIDDEN');
    }
    return sanitizeApplicationSummary(application);
  };

  const withdrawApplication = async ({ candidateId, applicationId, reason = '', ipAddress }) => {
    const application = await ApplicationModel.findById(applicationId);
    if (!application) {
      throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
    }
    if (String(application.candidateId) !== String(candidateId)) {
      throw new AppError('You do not have access to this application.', 403, 'FORBIDDEN');
    }

    const previousStatus = application.status;
    assertValidStatusTransition({
      currentStatus: previousStatus,
      nextStatus: 'withdrawn',
      actorType: 'candidate',
    });

    const cleanNote = String(reason || '').trim().slice(0, 1000) || 'Withdrawn by candidate';

    application.status = 'withdrawn';
    application.isActive = false;
    application.withdrawnAt = new Date();
    application.timeline.push({
      previousStatus,
      status: 'withdrawn',
      note: cleanNote,
      updatedBy: candidateId,
      timestamp: new Date(),
    });
    await application.save();

    await auditService.recordAudit({
      actorId: candidateId,
      actorRole: 'candidate',
      action: 'APPLICATION_WITHDRAWN',
      resourceType: 'Application',
      resourceId: application._id,
      companyId: application.companyId,
      metadata: { previousStatus, jobId: String(application.jobId) },
      ipAddress,
    });

    if (recommendationService) {
      await recommendationService.invalidateForCandidate(candidateId);
    }

    return sanitizeApplicationSummary(application);
  };

  const getMyApplicationResumeFile = async ({ candidateId, applicationId, ipAddress }) => {
    const application = await ApplicationModel.findById(applicationId);
    if (!application) {
      throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
    }
    if (String(application.candidateId) !== String(candidateId)) {
      throw new AppError('You do not have access to this application.', 403, 'FORBIDDEN');
    }
    const snap = application.resumeSnapshot;
    if (!snap?.cloudinaryPublicId) {
      throw new AppError('Resume snapshot file is unavailable.', 404, 'RESUME_NOT_FOUND');
    }

    const { buffer, contentType } = await cloudinaryService.fetchAssetBuffer({
      cloudinaryPublicId: snap.cloudinaryPublicId,
      resourceType: snap.resourceType || 'raw',
      deliveryType: snap.deliveryType || 'authenticated',
      mimeType: snap.mimeType,
      fileName: snap.fileName,
    });

    await auditService.recordAudit({
      actorId: candidateId,
      actorRole: 'candidate',
      action: 'APPLICATION_RESUME_ACCESSED',
      resourceType: 'Application',
      resourceId: application._id,
      companyId: application.companyId,
      metadata: { resumeId: String(snap.resumeId), fileName: snap.fileName },
      ipAddress,
    });

    return {
      buffer,
      contentType: snap.mimeType || contentType,
      fileName: snap.fileName || 'resume.pdf',
    };
  };

  return {
    listCandidateResumes,
    prepareApplication,
    applyToJob,
    listMyApplications,
    getMyApplicationDetails,
    withdrawApplication,
    getMyApplicationResumeFile,
  };
};

export const applicationService = createApplicationService({
  SkillModel: Skill,
  recommendationService: defaultRecommendationService,
});
