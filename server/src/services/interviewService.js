import mongoose from 'mongoose';
import { Application } from '../models/Application.js';
import { Company } from '../models/Company.js';
import { CompanyMembership } from '../models/CompanyMembership.js';
import { Interview } from '../models/Interview.js';
import { InterviewFeedback } from '../models/InterviewFeedback.js';
import { Job } from '../models/Job.js';
import {
  INTERVIEW_MODES,
  INTERVIEW_STATUSES,
  isValidHttpUrl,
} from '../models/shared/constants.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { runWithOptionalTransaction } from '../utils/transactions.js';
import { auditService as defaultAuditService } from './auditService.js';
import { emailService as defaultEmailService } from './emailService.js';
import { notificationService as defaultNotificationService } from './notificationService.js';

const RECOMMENDATIONS = ['hire', 'hold', 'no_hire'];

export const isValidIanaTimezone = (tz) => {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
};

const parseRating = (value, label) => {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 1 || num > 5) {
    throw new AppError(`${label} must be between 1 and 5.`, 400, 'VALIDATION_ERROR');
  }
  return num;
};

// Candidate-safe interview projection: NEVER includes feedback or private notes
export const sanitizeCandidateInterview = (interview, jobMap = new Map(), companyMap = new Map()) => {
  const job = jobMap.get(String(interview.jobId));
  const company = companyMap.get(String(interview.companyId));
  return {
    id: String(interview._id),
    applicationId: String(interview.applicationId),
    jobId: String(interview.jobId),
    jobTitle: job?.title || 'Job Opportunity',
    companyId: String(interview.companyId),
    companyName: company?.name || 'Employer',
    scheduledAt: interview.scheduledAt,
    timezone: interview.timezone,
    durationMinutes: interview.durationMinutes,
    mode: interview.mode,
    meetingLink: interview.mode === 'online' ? interview.meetingLink || '' : '',
    physicalLocation: interview.mode === 'in-person' ? interview.physicalLocation || '' : '',
    instructions: interview.instructions || '',
    status: interview.status,
    cancelledReason: interview.status === 'cancelled' ? interview.cancelledReason || '' : '',
    revision: interview.revision || 1,
    createdAt: interview.createdAt,
    updatedAt: interview.updatedAt,
  };
};

export const sanitizeCompanyInterview = (
  interview,
  { jobMap = new Map(), userMap = new Map(), feedbackCountMap = new Map() } = {},
) => {
  const job = jobMap.get(String(interview.jobId));
  const candidate = userMap.get(String(interview.candidateId));
  const interviewerList = (interview.interviewerIds || []).map((id) => {
    const u = userMap.get(String(id));
    return {
      id: String(id),
      name: u?.name || 'Team Member',
      email: u?.email || '',
    };
  });
  return {
    id: String(interview._id),
    applicationId: String(interview.applicationId),
    jobId: String(interview.jobId),
    jobTitle: job?.title || 'Job Posting',
    companyId: String(interview.companyId),
    candidateId: String(interview.candidateId),
    candidateName: candidate?.name || 'Candidate',
    candidateEmail: candidate?.email || '',
    recruiterId: String(interview.recruiterId),
    interviewerIds: (interview.interviewerIds || []).map(String),
    interviewers: interviewerList,
    scheduledAt: interview.scheduledAt,
    timezone: interview.timezone,
    durationMinutes: interview.durationMinutes,
    mode: interview.mode,
    meetingLink: interview.meetingLink || '',
    physicalLocation: interview.physicalLocation || '',
    instructions: interview.instructions || '',
    status: interview.status,
    cancelledReason: interview.cancelledReason || '',
    revision: interview.revision || 1,
    feedbackCount: feedbackCountMap.get(String(interview._id)) || 0,
    createdAt: interview.createdAt,
    updatedAt: interview.updatedAt,
  };
};

export const sanitizeInterviewFeedback = (fb, userMap = new Map()) => {
  const reviewer = userMap.get(String(fb.reviewerId));
  return {
    id: String(fb._id),
    interviewId: String(fb.interviewId),
    applicationId: String(fb.applicationId),
    reviewerId: String(fb.reviewerId),
    reviewerName: reviewer?.name || 'Interviewer',
    technicalScore: fb.technicalScore ?? null,
    communicationScore: fb.communicationScore ?? null,
    problemSolvingScore: fb.problemSolvingScore ?? null,
    cultureFitScore: fb.cultureFitScore ?? null,
    overallRecommendation: fb.overallRecommendation,
    strengths: fb.strengths || '',
    concerns: fb.concerns || '',
    summary: fb.summary || '',
    privateNotes: fb.privateNotes || '',
    createdAt: fb.createdAt,
    updatedAt: fb.updatedAt,
  };
};

export const createInterviewService = ({
  InterviewModel = Interview,
  InterviewFeedbackModel = InterviewFeedback,
  ApplicationModel = Application,
  JobModel = Job,
  CompanyModel = Company,
  MembershipModel = CompanyMembership,
  UserModel = User,
  notificationService = null,
  emailService = defaultEmailService,
  auditService = defaultAuditService,
  withTransaction = runWithOptionalTransaction,
} = {}) => {
  const assertCompanyJobAccess = async ({
    companyId,
    jobId,
    actorUserId,
    actorMembershipRole,
  }) => {
    const job = await JobModel.findOne({ _id: jobId, companyId });
    if (!job) {
      throw new AppError('Associated job not found.', 404, 'JOB_NOT_FOUND');
    }
    if (actorMembershipRole === 'hiring_manager') {
      const assigned = (job.assignedHiringManagers || []).some(
        (id) => String(id) === String(actorUserId),
      );
      if (!assigned) {
        throw new AppError(
          'Hiring Managers can only manage interviews for jobs assigned to them.',
          403,
          'HIRING_MANAGER_UNASSIGNED',
        );
      }
    }
    return job;
  };

  const resolveAuthorizedInterviewers = async ({ companyId, rawIds, fallbackUserId }) => {
    const list = Array.isArray(rawIds) && rawIds.length > 0 ? rawIds : [fallbackUserId];
    const uniqueIds = [...new Set(list.map((id) => String(id).trim()).filter(Boolean))];

    for (const id of uniqueIds) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        throw new AppError(`Invalid interviewer user ID: ${id}`, 400, 'INVALID_ID');
      }
    }

    const memberships = await MembershipModel.find({
      companyId,
      status: 'active',
    }).lean();
    const activeUserIds = new Set(memberships.map((m) => String(m.userId)));

    for (const id of uniqueIds) {
      if (!activeUserIds.has(id)) {
        throw new AppError(
          'All selected interviewers must be active members of this company.',
          400,
          'INVALID_INTERVIEWER',
        );
      }
    }

    return uniqueIds.map((id) => new mongoose.Types.ObjectId(id));
  };

  const validateSlotPayload = (payload = {}, { isUpdate = false } = {}) => {
    const clean = {};

    if (!isUpdate || payload.scheduledAt !== undefined) {
      const dt = new Date(payload.scheduledAt);
      if (!payload.scheduledAt || Number.isNaN(dt.getTime())) {
        throw new AppError('A valid ISO scheduledAt date/time is required.', 400, 'VALIDATION_ERROR');
      }
      if (dt <= new Date()) {
        throw new AppError('Interview scheduledAt must be in the future.', 400, 'VALIDATION_ERROR');
      }
      clean.scheduledAt = dt;
    }

    if (!isUpdate || payload.timezone !== undefined) {
      const tz = String(payload.timezone || '').trim();
      if (!isValidIanaTimezone(tz)) {
        throw new AppError(
          'A valid IANA timezone (e.g. Asia/Kolkata, America/New_York, UTC) is required.',
          400,
          'INVALID_TIMEZONE',
        );
      }
      clean.timezone = tz;
    }

    if (!isUpdate || payload.durationMinutes !== undefined) {
      const dur = Number(payload.durationMinutes);
      if (!Number.isFinite(dur) || dur < 10 || dur > 480) {
        throw new AppError(
          'durationMinutes must be between 10 and 480 minutes.',
          400,
          'VALIDATION_ERROR',
        );
      }
      clean.durationMinutes = Math.round(dur);
    }

    if (!isUpdate || payload.mode !== undefined) {
      const mode = String(payload.mode || '').trim();
      if (!INTERVIEW_MODES.includes(mode)) {
        throw new AppError("Interview mode must be 'online' or 'in-person'.", 400, 'VALIDATION_ERROR');
      }
      clean.mode = mode;
    }

    if (payload.meetingLink !== undefined) {
      const link = String(payload.meetingLink || '').trim();
      if (link && !isValidHttpUrl(link)) {
        throw new AppError('meetingLink must be a valid http/https URL.', 400, 'VALIDATION_ERROR');
      }
      clean.meetingLink = link || undefined;
    }

    if (payload.physicalLocation !== undefined) {
      clean.physicalLocation = String(payload.physicalLocation || '').trim().slice(0, 300) || undefined;
    }

    if (payload.instructions !== undefined) {
      clean.instructions = String(payload.instructions || '').trim().slice(0, 1500) || undefined;
    }

    return clean;
  };

  const notifyCandidateForInterview = async ({
    eventType,
    interview,
    job,
    company,
    candidate,
    dedupeKey,
  }) => {
    if (!notificationService || !candidate) return;
    const formatted = `${new Date(interview.scheduledAt).toISOString()} (${interview.timezone})`;
    const titles = {
      scheduled: `Interview Scheduled: ${job.title}`,
      updated: `Interview Updated: ${job.title}`,
      cancelled: `Interview Cancelled: ${job.title}`,
    };
    const messages = {
      scheduled: `${company.name} proposed a fixed ${interview.mode} interview slot for ${job.title} on ${formatted}.`,
      updated: `${company.name} updated your ${interview.mode} interview slot for ${job.title} (${formatted}).`,
      cancelled: `${company.name} cancelled your interview for ${job.title}. Reason: ${interview.cancelledReason || 'Updated by recruiting team.'}`,
    };
    const emailTemplate = emailService?.buildInterviewEmailTemplate({
      eventType,
      candidateName: candidate.name || 'Candidate',
      jobTitle: job.title,
      companyName: company.name,
      interview,
      applicationId: interview.applicationId,
    });

    await notificationService.notifyUser({
      recipientId: interview.candidateId,
      type: `interview_${eventType}`,
      title: titles[eventType],
      message: messages[eventType],
      entityType: 'Interview',
      entityId: interview._id,
      actionUrl: `/candidate/applications/${interview.applicationId}`,
      dedupeKey,
      emailTemplate,
    });
  };

  const scheduleInterview = async ({
    companyId,
    applicationId,
    actorUserId,
    actorMembershipRole,
    payload = {},
    ipAddress,
  }) => {
    const application = await ApplicationModel.findOne({ _id: applicationId, companyId });
    if (!application) {
      throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
    }
    if (
      !application.isActive ||
      ['hired', 'rejected', 'withdrawn'].includes(application.status)
    ) {
      throw new AppError(
        'Cannot schedule an interview for an inactive, hired, rejected, or withdrawn application.',
        409,
        'APPLICATION_INACTIVE',
      );
    }

    const job = await assertCompanyJobAccess({
      companyId,
      jobId: application.jobId,
      actorUserId,
      actorMembershipRole,
    });

    const existingScheduled = await InterviewModel.findOne({
      applicationId: application._id,
      status: 'scheduled',
    }).lean();
    if (existingScheduled) {
      throw new AppError(
        'An active interview is already scheduled for this application. Edit or cancel it instead.',
        409,
        'INTERVIEW_ALREADY_SCHEDULED',
      );
    }

    const clean = validateSlotPayload(payload, { isUpdate: false });
    if (clean.mode === 'online' && !clean.meetingLink) {
      throw new AppError('meetingLink is required for online interviews.', 400, 'VALIDATION_ERROR');
    }
    if (clean.mode === 'in-person' && !clean.physicalLocation) {
      throw new AppError(
        'physicalLocation is required for in-person interviews.',
        400,
        'VALIDATION_ERROR',
      );
    }

    const interviewerIds = await resolveAuthorizedInterviewers({
      companyId,
      rawIds: payload.interviewerIds,
      fallbackUserId: actorUserId,
    });

    let createdInterview;
    try {
      createdInterview = await withTransaction(async (dbSession) => {
        const opts = dbSession ? { session: dbSession } : {};

        const [interview] = await InterviewModel.create(
          [
            {
              applicationId: application._id,
              jobId: application.jobId,
              companyId,
              candidateId: application.candidateId,
              recruiterId: actorUserId,
              interviewerIds,
              ...clean,
              status: 'scheduled',
              revision: 1,
            },
          ],
          opts,
        );

        if (['applied', 'under_review', 'shortlisted'].includes(application.status)) {
          const prevStatus = application.status;
          application.status = 'interview_scheduled';
          application.timeline.push({
            previousStatus: prevStatus,
            status: 'interview_scheduled',
            note: 'Interview slot scheduled',
            updatedBy: actorUserId,
            timestamp: new Date(),
          });
          await application.save(opts);
        }

        await auditService.recordAudit(
          {
            actorId: actorUserId,
            actorRole: 'recruiter',
            action: 'INTERVIEW_SCHEDULED',
            resourceType: 'Interview',
            resourceId: interview._id,
            companyId,
            metadata: {
              applicationId: String(application._id),
              scheduledAt: clean.scheduledAt.toISOString(),
              timezone: clean.timezone,
              mode: clean.mode,
            },
            ipAddress,
          },
          dbSession,
        );

        return interview;
      });
    } catch (error) {
      if (error?.code === 11000) {
        throw new AppError(
          'An active interview is already scheduled for this application.',
          409,
          'INTERVIEW_ALREADY_SCHEDULED',
        );
      }
      throw error;
    }

    const [company, candidate] = await Promise.all([
      CompanyModel.findById(companyId).lean(),
      UserModel.findById(application.candidateId).select('name email').lean(),
    ]);

    await notifyCandidateForInterview({
      eventType: 'scheduled',
      interview: createdInterview,
      job,
      company: company || { name: 'Employer' },
      candidate,
      dedupeKey: `interview_scheduled:${createdInterview._id}`,
    });

    const users = await UserModel.find({
      _id: { $in: [application.candidateId, ...interviewerIds] },
    })
      .select('name email')
      .lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));

    return sanitizeCompanyInterview(createdInterview, {
      jobMap: new Map([[String(job._id), job]]),
      userMap,
    });
  };

  const updateInterview = async ({
    companyId,
    interviewId,
    actorUserId,
    actorMembershipRole,
    payload = {},
    ipAddress,
  }) => {
    const interview = await InterviewModel.findOne({ _id: interviewId, companyId });
    if (!interview) {
      throw new AppError('Interview not found.', 404, 'INTERVIEW_NOT_FOUND');
    }

    const job = await assertCompanyJobAccess({
      companyId,
      jobId: interview.jobId,
      actorUserId,
      actorMembershipRole,
    });

    if (interview.status === 'cancelled') {
      throw new AppError('Cancelled interviews cannot be edited.', 409, 'INVALID_INTERVIEW_STATUS');
    }
    if (interview.status === 'completed' && payload.status !== 'completed') {
      throw new AppError('Completed interviews cannot be rescheduled.', 409, 'INVALID_INTERVIEW_STATUS');
    }

    if (payload.status !== undefined) {
      if (!['scheduled', 'completed'].includes(payload.status)) {
        throw new AppError(
          "Use the cancel endpoint to cancel an interview, or set status to 'completed'.",
          400,
          'VALIDATION_ERROR',
        );
      }
      interview.status = payload.status;
    }

    const clean = validateSlotPayload(payload, { isUpdate: true });
    const timeChanged =
      clean.scheduledAt &&
      new Date(clean.scheduledAt).getTime() !== new Date(interview.scheduledAt).getTime();

    Object.assign(interview, clean);

    if (interview.mode === 'online' && !interview.meetingLink) {
      throw new AppError('meetingLink is required for online interviews.', 400, 'VALIDATION_ERROR');
    }
    if (interview.mode === 'in-person' && !interview.physicalLocation) {
      throw new AppError(
        'physicalLocation is required for in-person interviews.',
        400,
        'VALIDATION_ERROR',
      );
    }

    if (payload.interviewerIds !== undefined) {
      interview.interviewerIds = await resolveAuthorizedInterviewers({
        companyId,
        rawIds: payload.interviewerIds,
        fallbackUserId: actorUserId,
      });
    }

    if (timeChanged) {
      interview.reminder24hSentAt = undefined;
      interview.reminder1hSentAt = undefined;
    }

    interview.revision = (interview.revision || 1) + 1;
    await interview.save();

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: interview.status === 'completed' ? 'INTERVIEW_COMPLETED' : 'INTERVIEW_UPDATED',
      resourceType: 'Interview',
      resourceId: interview._id,
      companyId,
      metadata: {
        revision: interview.revision,
        status: interview.status,
      },
      ipAddress,
    });

    if (interview.status === 'scheduled') {
      const [company, candidate] = await Promise.all([
        CompanyModel.findById(companyId).lean(),
        UserModel.findById(interview.candidateId).select('name email').lean(),
      ]);
      await notifyCandidateForInterview({
        eventType: 'updated',
        interview,
        job,
        company: company || { name: 'Employer' },
        candidate,
        dedupeKey: `interview_updated:${interview._id}:rev${interview.revision}`,
      });
    }

    const users = await UserModel.find({
      _id: { $in: [interview.candidateId, ...(interview.interviewerIds || [])] },
    })
      .select('name email')
      .lean();

    return sanitizeCompanyInterview(interview, {
      jobMap: new Map([[String(job._id), job]]),
      userMap: new Map(users.map((u) => [String(u._id), u])),
    });
  };

  const cancelInterview = async ({
    companyId,
    interviewId,
    actorUserId,
    actorMembershipRole,
    reason = '',
    ipAddress,
  }) => {
    const cleanReason = String(reason || '').trim().slice(0, 500);
    if (!cleanReason) {
      throw new AppError('A cancellation reason is required.', 400, 'REASON_REQUIRED');
    }

    const interview = await InterviewModel.findOne({ _id: interviewId, companyId });
    if (!interview) {
      throw new AppError('Interview not found.', 404, 'INTERVIEW_NOT_FOUND');
    }

    const job = await assertCompanyJobAccess({
      companyId,
      jobId: interview.jobId,
      actorUserId,
      actorMembershipRole,
    });

    if (interview.status !== 'scheduled') {
      throw new AppError(
        `Cannot cancel an interview with status '${interview.status}'.`,
        409,
        'INVALID_INTERVIEW_STATUS',
      );
    }

    interview.status = 'cancelled';
    interview.cancelledReason = cleanReason;
    interview.revision = (interview.revision || 1) + 1;
    await interview.save();

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'INTERVIEW_CANCELLED',
      resourceType: 'Interview',
      resourceId: interview._id,
      companyId,
      metadata: { reason: cleanReason },
      ipAddress,
    });

    const [company, candidate] = await Promise.all([
      CompanyModel.findById(companyId).lean(),
      UserModel.findById(interview.candidateId).select('name email').lean(),
    ]);

    await notifyCandidateForInterview({
      eventType: 'cancelled',
      interview,
      job,
      company: company || { name: 'Employer' },
      candidate,
      dedupeKey: `interview_cancelled:${interview._id}`,
    });

    return sanitizeCompanyInterview(interview, {
      jobMap: new Map([[String(job._id), job]]),
    });
  };

  const listCompanyInterviews = async ({
    companyId,
    actorUserId,
    actorMembershipRole,
    query = {},
  }) => {
    const statusFilter = String(query.status || '').trim();
    if (statusFilter && !INTERVIEW_STATUSES.includes(statusFilter)) {
      throw new AppError('Invalid interview status filter.', 400, 'VALIDATION_ERROR');
    }

    const jobs = await JobModel.find({ companyId }).lean();
    const permittedJobs =
      actorMembershipRole === 'hiring_manager'
        ? jobs.filter((j) =>
            (j.assignedHiringManagers || []).some((id) => String(id) === String(actorUserId)),
          )
        : jobs;
    const permittedJobIds = new Set(permittedJobs.map((j) => String(j._id)));

    const interviews = await InterviewModel.find({ companyId }).lean();
    const filtered = interviews.filter((iv) => {
      if (!permittedJobIds.has(String(iv.jobId))) return false;
      if (statusFilter && iv.status !== statusFilter) return false;
      if (query.applicationId && String(iv.applicationId) !== String(query.applicationId)) {
        return false;
      }
      if (query.jobId && String(iv.jobId) !== String(query.jobId)) {
        return false;
      }
      return true;
    });

    const sorted = [...filtered].sort(
      (a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt),
    );

    const userIds = [
      ...new Set(
        sorted.flatMap((iv) => [String(iv.candidateId), ...(iv.interviewerIds || []).map(String)]),
      ),
    ];
    const [users, feedbacks] = await Promise.all([
      userIds.length ? UserModel.find({ _id: { $in: userIds } }).select('name email').lean() : [],
      sorted.length
        ? InterviewFeedbackModel.find({
            interviewId: { $in: sorted.map((iv) => iv._id) },
          }).lean()
        : [],
    ]);

    const userMap = new Map(users.map((u) => [String(u._id), u]));
    const jobMap = new Map(jobs.map((j) => [String(j._id), j]));
    const feedbackCountMap = new Map();
    for (const fb of feedbacks) {
      const k = String(fb.interviewId);
      feedbackCountMap.set(k, (feedbackCountMap.get(k) || 0) + 1);
    }

    return {
      interviews: sorted.map((iv) =>
        sanitizeCompanyInterview(iv, { jobMap, userMap, feedbackCountMap }),
      ),
    };
  };

  const getCompanyInterviewDetails = async ({
    companyId,
    interviewId,
    actorUserId,
    actorMembershipRole,
  }) => {
    const interview = await InterviewModel.findOne({ _id: interviewId, companyId });
    if (!interview) {
      throw new AppError('Interview not found.', 404, 'INTERVIEW_NOT_FOUND');
    }

    const job = await assertCompanyJobAccess({
      companyId,
      jobId: interview.jobId,
      actorUserId,
      actorMembershipRole,
    });

    const feedbacks = await InterviewFeedbackModel.find({ interviewId: interview._id }).lean();
    const userIds = [
      ...new Set([
        String(interview.candidateId),
        ...(interview.interviewerIds || []).map(String),
        ...feedbacks.map((f) => String(f.reviewerId)),
      ]),
    ];
    const users = await UserModel.find({ _id: { $in: userIds } }).select('name email').lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));
    const jobMap = new Map([[String(job._id), job]]);

    return {
      interview: sanitizeCompanyInterview(interview, {
        jobMap,
        userMap,
        feedbackCountMap: new Map([[String(interview._id), feedbacks.length]]),
      }),
      feedbacks: feedbacks
        .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
        .map((fb) => sanitizeInterviewFeedback(fb, userMap)),
    };
  };

  const upsertInterviewFeedback = async ({
    companyId,
    interviewId,
    actorUserId,
    actorMembershipRole,
    payload = {},
    ipAddress,
  }) => {
    const interview = await InterviewModel.findOne({ _id: interviewId, companyId });
    if (!interview) {
      throw new AppError('Interview not found.', 404, 'INTERVIEW_NOT_FOUND');
    }

    await assertCompanyJobAccess({
      companyId,
      jobId: interview.jobId,
      actorUserId,
      actorMembershipRole,
    });

    const isDesignatedInterviewer = (interview.interviewerIds || []).some(
      (id) => String(id) === String(actorUserId),
    );
    const canEvaluateByRole = ['owner', 'company_admin', 'recruiter'].includes(actorMembershipRole);
    if (!canEvaluateByRole && !isDesignatedInterviewer) {
      throw new AppError(
        'Only designated interviewers or authorized recruiting team members can submit feedback.',
        403,
        'INTERVIEWER_FORBIDDEN',
      );
    }

    if (interview.status === 'cancelled') {
      throw new AppError(
        'Feedback cannot be submitted for a cancelled interview.',
        409,
        'INVALID_INTERVIEW_STATUS',
      );
    }

    const overallRecommendation = String(payload.overallRecommendation || '').trim();
    if (!RECOMMENDATIONS.includes(overallRecommendation)) {
      throw new AppError(
        "overallRecommendation must be 'hire', 'hold', or 'no_hire'.",
        400,
        'VALIDATION_ERROR',
      );
    }

    const technicalScore = parseRating(payload.technicalScore, 'technicalScore');
    const communicationScore = parseRating(payload.communicationScore, 'communicationScore');
    const problemSolvingScore = parseRating(payload.problemSolvingScore, 'problemSolvingScore');
    const cultureFitScore = parseRating(payload.cultureFitScore, 'cultureFitScore');

    const strengths = String(payload.strengths || '').trim().slice(0, 2000) || undefined;
    const concerns = String(payload.concerns || '').trim().slice(0, 2000) || undefined;
    const summary = String(payload.summary || '').trim().slice(0, 3000) || undefined;
    const privateNotes = String(payload.privateNotes || '').trim().slice(0, 3000) || undefined;

    let feedback = await InterviewFeedbackModel.findOne({
      interviewId: interview._id,
      reviewerId: actorUserId,
    });

    if (feedback) {
      feedback.technicalScore = technicalScore;
      feedback.communicationScore = communicationScore;
      feedback.problemSolvingScore = problemSolvingScore;
      feedback.cultureFitScore = cultureFitScore;
      feedback.overallRecommendation = overallRecommendation;
      feedback.strengths = strengths;
      feedback.concerns = concerns;
      feedback.summary = summary;
      feedback.privateNotes = privateNotes;
      await feedback.save();
    } else {
      feedback = await InterviewFeedbackModel.create({
        interviewId: interview._id,
        applicationId: interview.applicationId,
        reviewerId: actorUserId,
        technicalScore,
        communicationScore,
        problemSolvingScore,
        cultureFitScore,
        overallRecommendation,
        strengths,
        concerns,
        summary,
        privateNotes,
      });
    }

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'recruiter',
      action: 'INTERVIEW_FEEDBACK_SUBMITTED',
      resourceType: 'InterviewFeedback',
      resourceId: feedback._id,
      companyId,
      metadata: {
        interviewId: String(interview._id),
        overallRecommendation,
      },
      ipAddress,
    });

    const reviewer = await UserModel.findById(actorUserId).select('name email').lean();
    return sanitizeInterviewFeedback(
      feedback,
      new Map([[String(actorUserId), reviewer || { name: 'Interviewer' }]]),
    );
  };

  const listCandidateInterviews = async ({ candidateId, applicationId = '' } = {}) => {
    const query = { candidateId };
    if (applicationId) query.applicationId = applicationId;

    const interviews = await InterviewModel.find(query).lean();
    const sorted = [...interviews].sort(
      (a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt),
    );

    const jobIds = [...new Set(sorted.map((i) => String(i.jobId)))];
    const companyIds = [...new Set(sorted.map((i) => String(i.companyId)))];
    const [jobs, companies] = await Promise.all([
      jobIds.length ? JobModel.find({ _id: { $in: jobIds } }).lean() : [],
      companyIds.length ? CompanyModel.find({ _id: { $in: companyIds } }).lean() : [],
    ]);

    return {
      interviews: sorted.map((iv) =>
        sanitizeCandidateInterview(
          iv,
          new Map(jobs.map((j) => [String(j._id), j])),
          new Map(companies.map((c) => [String(c._id), c])),
        ),
      ),
    };
  };

  const getCandidateInterviewDetails = async ({ candidateId, interviewId }) => {
    const interview = await InterviewModel.findById(interviewId);
    if (!interview) {
      throw new AppError('Interview not found.', 404, 'INTERVIEW_NOT_FOUND');
    }
    if (String(interview.candidateId) !== String(candidateId)) {
      throw new AppError('You do not have access to this interview.', 403, 'FORBIDDEN');
    }
    const [job, company] = await Promise.all([
      JobModel.findById(interview.jobId).lean(),
      CompanyModel.findById(interview.companyId).lean(),
    ]);
    return sanitizeCandidateInterview(
      interview,
      job ? new Map([[String(job._id), job]]) : new Map(),
      company ? new Map([[String(company._id), company]]) : new Map(),
    );
  };

  return {
    scheduleInterview,
    updateInterview,
    cancelInterview,
    listCompanyInterviews,
    getCompanyInterviewDetails,
    upsertInterviewFeedback,
    listCandidateInterviews,
    getCandidateInterviewDetails,
  };
};

export const interviewService = createInterviewService({
  notificationService: defaultNotificationService,
});
