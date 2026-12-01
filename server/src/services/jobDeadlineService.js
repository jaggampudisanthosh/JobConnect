import { Job } from '../models/Job.js';

export const isJobExpired = (job, now = new Date()) => {
  if (!job?.applicationDeadline) return false;
  return new Date(job.applicationDeadline) <= now;
};

export const isJobPubliclyVisible = (job, company, now = new Date()) => {
  if (!job || !company) return false;
  if (company.verificationStatus !== 'verified') return false;
  if (job.status !== 'open') return false;
  if (job.visibility !== 'public') return false;
  if (job.approvalState !== 'approved') return false;
  if (isJobExpired(job, now)) return false;
  return true;
};

export const createJobDeadlineService = ({ JobModel = Job } = {}) => {
  const closeExpiredJobs = async ({ now = new Date() } = {}) => {
    const result = await JobModel.updateMany(
      {
        status: 'open',
        applicationDeadline: { $lte: now },
      },
      {
        $set: {
          status: 'expired',
          visibility: 'hidden',
          closedAt: now,
        },
      },
    );

    return {
      closedCount: result?.modifiedCount || 0,
      checkedAt: now,
    };
  };

  const startDeadlineScheduler = ({ intervalMs = 5 * 60 * 1000 } = {}) => {
    const timer = setInterval(() => {
      void closeExpiredJobs().catch((err) => {
        console.error('Deadline scheduler error:', err.message);
      });
    }, intervalMs);
    timer.unref?.();
    return () => clearInterval(timer);
  };

  return {
    closeExpiredJobs,
    startDeadlineScheduler,
  };
};

export const jobDeadlineService = createJobDeadlineService();
