import { jobService as defaultJobService } from '../services/jobService.js';

export const createRecruiterJobController = ({ jobService = defaultJobService } = {}) => ({
  listCompanyJobs: async (req, res, next) => {
    try {
      const jobs = await jobService.listCompanyJobs({
        companyId: req.params.companyId,
        status: req.query?.status,
      });
      res.status(200).json({
        success: true,
        jobs,
        membershipRole: req.companyMembership.role,
      });
    } catch (error) {
      next(error);
    }
  },

  getCompanyJobDetails: async (req, res, next) => {
    try {
      const details = await jobService.getCompanyJobDetails({
        companyId: req.params.companyId,
        jobId: req.params.jobId,
      });
      res.status(200).json({
        success: true,
        ...details,
        membershipRole: req.companyMembership.role,
      });
    } catch (error) {
      next(error);
    }
  },

  createJobDraft: async (req, res, next) => {
    try {
      const job = await jobService.createJobDraft({
        companyId: req.params.companyId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        payload: req.body || {},
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, job });
    } catch (error) {
      next(error);
    }
  },

  updateJob: async (req, res, next) => {
    try {
      const result = await jobService.updateJob({
        companyId: req.params.companyId,
        jobId: req.params.jobId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        payload: req.body || {},
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  submitJobForPublication: async (req, res, next) => {
    try {
      const result = await jobService.submitJobForPublication({
        companyId: req.params.companyId,
        jobId: req.params.jobId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  closeJob: async (req, res, next) => {
    try {
      const job = await jobService.closeJob({
        companyId: req.params.companyId,
        jobId: req.params.jobId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, job });
    } catch (error) {
      next(error);
    }
  },
});

export const recruiterJobController = createRecruiterJobController();
