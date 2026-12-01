import { jobDeadlineService as defaultDeadlineService } from '../services/jobDeadlineService.js';
import { jobModerationService as defaultModerationService } from '../services/jobModerationService.js';

export const createAdminJobController = ({
  moderationService = defaultModerationService,
  deadlineService = defaultDeadlineService,
} = {}) => ({
  listJobs: async (req, res, next) => {
    try {
      const jobs = await moderationService.adminListJobs({
        status: req.query?.status,
        q: req.query?.q,
      });
      res.status(200).json({ success: true, jobs });
    } catch (error) {
      next(error);
    }
  },

  getJobDetails: async (req, res, next) => {
    try {
      const details = await moderationService.adminGetJobDetails({
        jobId: req.params.jobId,
        adminUserId: req.user._id,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, ...details });
    } catch (error) {
      next(error);
    }
  },

  reviewJob: async (req, res, next) => {
    try {
      const job = await moderationService.adminReviewJob({
        jobId: req.params.jobId,
        adminUserId: req.user._id,
        decision: req.body?.decision,
        reason: req.body?.reason,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({ success: true, job });
    } catch (error) {
      next(error);
    }
  },

  moderateJob: async (req, res, next) => {
    try {
      const job = await moderationService.adminModerateJob({
        jobId: req.params.jobId,
        adminUserId: req.user._id,
        action: req.body?.action,
        reason: req.body?.reason,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({ success: true, job });
    } catch (error) {
      next(error);
    }
  },

  listEditRequests: async (req, res, next) => {
    try {
      const editRequests = await moderationService.adminListEditRequests({
        status: req.query?.status ?? 'pending',
      });
      res.status(200).json({ success: true, editRequests });
    } catch (error) {
      next(error);
    }
  },

  reviewEditRequest: async (req, res, next) => {
    try {
      const result = await moderationService.adminReviewEditRequest({
        requestId: req.params.requestId,
        adminUserId: req.user._id,
        decision: req.body?.decision,
        reason: req.body?.reason,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  closeExpiredJobs: async (_req, res, next) => {
    try {
      const result = await deadlineService.closeExpiredJobs();
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },
});

export const adminJobController = createAdminJobController();
