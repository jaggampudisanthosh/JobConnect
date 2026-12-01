import mongoose from 'mongoose';
import { applicationService as defaultApplicationService } from '../services/applicationService.js';
import { AppError } from '../utils/AppError.js';
import { sendBinaryAsset } from '../utils/binaryResponse.js';

export const createCandidateApplicationController = ({
  applicationService = defaultApplicationService,
} = {}) => ({
  listResumes: async (req, res, next) => {
    try {
      const resumes = await applicationService.listCandidateResumes(req.user._id);
      res.status(200).json({ success: true, resumes });
    } catch (error) {
      next(error);
    }
  },

  prepareApplication: async (req, res, next) => {
    try {
      const readiness = await applicationService.prepareApplication({
        candidateId: req.user._id,
        jobId: req.params.jobId,
      });
      res.status(200).json({ success: true, ...readiness });
    } catch (error) {
      next(error);
    }
  },

  applyToJob: async (req, res, next) => {
    try {
      const { jobId, resumeId, coverLetter, acknowledgedWarning } = req.body || {};
      if (!jobId || !mongoose.Types.ObjectId.isValid(jobId)) {
        throw new AppError('Valid jobId is required.', 400, 'INVALID_ID');
      }
      if (resumeId && !mongoose.Types.ObjectId.isValid(resumeId)) {
        throw new AppError('Invalid resumeId format.', 400, 'INVALID_ID');
      }

      const application = await applicationService.applyToJob({
        candidateId: req.user._id,
        jobId,
        resumeId,
        coverLetter,
        acknowledgedWarning,
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, application });
    } catch (error) {
      next(error);
    }
  },

  listMyApplications: async (req, res, next) => {
    try {
      const result = await applicationService.listMyApplications({
        candidateId: req.user._id,
        status: req.query?.status,
        page: req.query?.page,
        limit: req.query?.limit,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  getMyApplicationDetails: async (req, res, next) => {
    try {
      const application = await applicationService.getMyApplicationDetails({
        candidateId: req.user._id,
        applicationId: req.params.applicationId,
      });
      res.status(200).json({ success: true, application });
    } catch (error) {
      next(error);
    }
  },

  withdrawApplication: async (req, res, next) => {
    try {
      const application = await applicationService.withdrawApplication({
        candidateId: req.user._id,
        applicationId: req.params.applicationId,
        reason: req.body?.reason,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, application });
    } catch (error) {
      next(error);
    }
  },

  downloadMyApplicationResumeFile: async (req, res, next) => {
    try {
      const fileData = await applicationService.getMyApplicationResumeFile({
        candidateId: req.user._id,
        applicationId: req.params.applicationId,
        ipAddress: req.ip,
      });
      sendBinaryAsset(res, { ...fileData, inline: req.query?.download !== '1' });
    } catch (error) {
      next(error);
    }
  },
});

export const candidateApplicationController = createCandidateApplicationController();
