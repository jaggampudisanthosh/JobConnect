import { BackgroundJobLock } from '../models/BackgroundJobLock.js';
import { Company } from '../models/Company.js';
import { Interview } from '../models/Interview.js';
import { Job } from '../models/Job.js';
import { User } from '../models/User.js';
import { generateSecureToken } from '../utils/cryptoTokens.js';
import { emailService as defaultEmailService } from './emailService.js';
import { jobDeadlineService as defaultDeadlineService } from './jobDeadlineService.js';
import { notificationService as defaultNotificationService } from './notificationService.js';
import { savedSearchService as defaultSavedSearchService } from './savedSearchService.js';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

export const createBackgroundSchedulerService = ({
  instanceId = `worker-${generateSecureToken(4)}`,
  LockModel = BackgroundJobLock,
  InterviewModel = Interview,
  JobModel = Job,
  CompanyModel = Company,
  UserModel = User,
  deadlineService = defaultDeadlineService,
  notificationService = defaultNotificationService,
  emailService = defaultEmailService,
  savedSearchService = defaultSavedSearchService,
} = {}) => {
  const acquireLease = async (lockName, { now = new Date(), ttlMs = 120000 } = {}) => {
    const lockedUntil = new Date(now.getTime() + ttlMs);

    if (typeof LockModel.findOneAndUpdate === 'function') {
      try {
        const doc = await LockModel.findOneAndUpdate(
          {
            lockName,
            $or: [{ lockedUntil: { $lte: now } }, { ownerInstanceId: instanceId }],
          },
          { $set: { ownerInstanceId: instanceId, lockedUntil } },
          { upsert: true, new: true },
        );
        return Boolean(doc && doc.ownerInstanceId === instanceId);
      } catch (err) {
        if (err?.code === 11000) return false;
        throw err;
      }
    }

    // In-memory atomic check-and-set path
    const existing = await LockModel.findOne({ lockName });
    if (existing) {
      if (new Date(existing.lockedUntil) > now && existing.ownerInstanceId !== instanceId) {
        return false;
      }
      existing.ownerInstanceId = instanceId;
      existing.lockedUntil = lockedUntil;
      await existing.save();
      return true;
    }

    try {
      await LockModel.create({ lockName, ownerInstanceId: instanceId, lockedUntil });
      return true;
    } catch (err) {
      if (err?.code === 11000) return false;
      throw err;
    }
  };

  const releaseLease = async (lockName) => {
    if (typeof LockModel.updateOne === 'function') {
      await LockModel.updateOne(
        { lockName, ownerInstanceId: instanceId },
        { $set: { lockedUntil: new Date(0) } },
      );
    }
  };

  const claimInterviewReminder = async (interviewId, fieldName, now) => {
    if (typeof InterviewModel.findOneAndUpdate === 'function') {
      return InterviewModel.findOneAndUpdate(
        {
          _id: interviewId,
          status: 'scheduled',
          $or: [{ [fieldName]: { $exists: false } }, { [fieldName]: null }],
        },
        { $set: { [fieldName]: now } },
        { new: true },
      );
    }

    const doc = await InterviewModel.findOne({ _id: interviewId, status: 'scheduled' });
    if (!doc || doc[fieldName]) return null;
    doc[fieldName] = now;
    await doc.save();
    return doc;
  };

  const processInterviewReminders = async ({ now = new Date() } = {}) => {
    const scheduled = await InterviewModel.find({ status: 'scheduled' }).lean();
    const due = scheduled.filter((iv) => {
      const diffMs = new Date(iv.scheduledAt).getTime() - now.getTime();
      if (diffMs <= 0) return false;
      if (diffMs <= ONE_HOUR_MS) return !iv.reminder1hSentAt;
      if (diffMs <= TWENTY_FOUR_HOURS_MS) return !iv.reminder24hSentAt;
      return false;
    });

    if (due.length === 0) return { remindersSent: 0 };

    const jobIds = [...new Set(due.map((i) => String(i.jobId)))];
    const companyIds = [...new Set(due.map((i) => String(i.companyId)))];
    const userIds = [...new Set(due.map((i) => String(i.candidateId)))];
    const [jobs, companies, users] = await Promise.all([
      JobModel.find({ _id: { $in: jobIds } }).lean(),
      CompanyModel.find({ _id: { $in: companyIds } }).lean(),
      UserModel.find({ _id: { $in: userIds } }).select('name email').lean(),
    ]);
    const jobMap = new Map(jobs.map((j) => [String(j._id), j]));
    const companyMap = new Map(companies.map((c) => [String(c._id), c]));
    const userMap = new Map(users.map((u) => [String(u._id), u]));

    let remindersSent = 0;

    for (const iv of due) {
      const diffMs = new Date(iv.scheduledAt).getTime() - now.getTime();
      const windowTag = diffMs <= ONE_HOUR_MS && !iv.reminder1hSentAt ? '1h' : '24h';
      const fieldName = windowTag === '1h' ? 'reminder1hSentAt' : 'reminder24hSentAt';

      const claimed = await claimInterviewReminder(iv._id, fieldName, now);
      if (!claimed) continue;

      const job = jobMap.get(String(iv.jobId)) || { title: 'Role' };
      const company = companyMap.get(String(iv.companyId)) || { name: 'Employer' };
      const candidate = userMap.get(String(iv.candidateId)) || { name: 'Candidate' };

      const emailTemplate = emailService?.buildInterviewEmailTemplate({
        eventType: 'reminder',
        candidateName: candidate.name,
        jobTitle: job.title,
        companyName: company.name,
        interview: iv,
        applicationId: iv.applicationId,
      });

      const res = await notificationService.notifyUser({
        recipientId: iv.candidateId,
        type: `interview_reminder_${windowTag}`,
        title: `Interview Reminder (${windowTag}): ${job.title}`,
        message: `Your ${iv.mode} interview with ${company.name} starts in under ${windowTag === '1h' ? '1 hour' : '24 hours'}.`,
        entityType: 'Interview',
        entityId: iv._id,
        actionUrl: `/candidate/applications/${iv.applicationId}`,
        dedupeKey: `interview_reminder_${windowTag}:${iv._id}`,
        emailTemplate,
      });

      if (res && !res.deduplicated) remindersSent += 1;
    }

    return { remindersSent };
  };

  const runSweep = async ({ now = new Date() } = {}) => {
    const acquired = await acquireLease('phase10_periodic_sweep', { now });
    if (!acquired) {
      return { skippedByLock: true, instanceId };
    }

    try {
      const [deadlines, reminders, alerts, emailRetries] = await Promise.all([
        deadlineService.closeExpiredJobs({ now }),
        processInterviewReminders({ now }),
        savedSearchService.evaluateSavedSearchAlerts({ now }),
        emailService.retryFailedEmails({ now }),
      ]);

      return {
        skippedByLock: false,
        instanceId,
        deadlines,
        reminders,
        alerts,
        emailRetries,
      };
    } finally {
      await releaseLease('phase10_periodic_sweep');
    }
  };

  const startScheduler = ({ intervalMs = 60 * 1000 } = {}) => {
    const timer = setInterval(() => {
      void runSweep().catch((err) => {
        console.error('Background scheduler sweep error:', err.message);
      });
    }, intervalMs);
    timer.unref?.();
    return () => clearInterval(timer);
  };

  return {
    acquireLease,
    releaseLease,
    processInterviewReminders,
    runSweep,
    startScheduler,
  };
};

export const backgroundSchedulerService = createBackgroundSchedulerService();
