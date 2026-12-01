import { recruiterApplicationService as defaultRecruiterApplicationService } from '../services/recruiterApplicationService.js';
import { sendBinaryAsset } from '../utils/binaryResponse.js';

export const createRecruiterApplicationController = ({
  recruiterApplicationService = defaultRecruiterApplicationService,
} = {}) => ({
  assignHiringManagers: async (req, res, next) => {
    try {
      const result = await recruiterApplicationService.assignHiringManagers({
        companyId: req.params.companyId,
        jobId: req.params.jobId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        hiringManagerIds: req.body?.hiringManagerIds,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  listCompanyApplications: async (req, res, next) => {
    try {
      const result = await recruiterApplicationService.listCompanyApplications({
        companyId: req.params.companyId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        query: req.query || {},
      });
      res.status(200).json({
        success: true,
        ...result,
        membershipRole: req.companyMembership.role,
      });
    } catch (error) {
      next(error);
    }
  },

  getCompanyApplicationDetails: async (req, res, next) => {
    try {
      const details = await recruiterApplicationService.getCompanyApplicationDetails({
        companyId: req.params.companyId,
        applicationId: req.params.applicationId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        ipAddress: req.ip,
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

  getAuthorizedResumeAccess: async (req, res, next) => {
    try {
      const resume = await recruiterApplicationService.getAuthorizedResumeAccess({
        companyId: req.params.companyId,
        applicationId: req.params.applicationId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, resume });
    } catch (error) {
      next(error);
    }
  },

  downloadAuthorizedResumeFile: async (req, res, next) => {
    try {
      const fileData = await recruiterApplicationService.getAuthorizedResumeFile({
        companyId: req.params.companyId,
        applicationId: req.params.applicationId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        ipAddress: req.ip,
      });
      sendBinaryAsset(res, { ...fileData, inline: req.query?.download !== '1' });
    } catch (error) {
      next(error);
    }
  },

  updateApplicationStatus: async (req, res, next) => {
    try {
      const application = await recruiterApplicationService.updateApplicationStatus({
        companyId: req.params.companyId,
        applicationId: req.params.applicationId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        nextStatus: req.body?.status,
        note: req.body?.note,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, application });
    } catch (error) {
      next(error);
    }
  },

  upsertApplicationReview: async (req, res, next) => {
    try {
      const review = await recruiterApplicationService.upsertApplicationReview({
        companyId: req.params.companyId,
        applicationId: req.params.applicationId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        payload: req.body || {},
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, review });
    } catch (error) {
      next(error);
    }
  },
});

export const recruiterApplicationController = createRecruiterApplicationController();
