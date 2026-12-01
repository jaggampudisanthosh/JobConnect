import mongoose from 'mongoose';
import { candidateMediaService as defaultCandidateMediaService } from '../services/candidateMediaService.js';
import { AppError } from '../utils/AppError.js';
import { sendBinaryAsset } from '../utils/binaryResponse.js';

export const createCandidateController = ({
  candidateMediaService = defaultCandidateMediaService,
} = {}) => ({
  getProfile: async (req, res, next) => {
    try {
      const profile = await candidateMediaService.getProfile(req.user._id);
      res.status(200).json({ success: true, profile });
    } catch (error) {
      next(error);
    }
  },

  updateProfile: async (req, res, next) => {
    try {
      const profile = await candidateMediaService.updateProfile(req.user._id, req.body || {});
      res.status(200).json({ success: true, profile });
    } catch (error) {
      next(error);
    }
  },

  listResumes: async (req, res, next) => {
    try {
      const result = await candidateMediaService.listResumes(req.user._id);
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  uploadResume: async (req, res, next) => {
    try {
      const setAsDefault = req.body?.setAsDefault !== 'false' && req.body?.setAsDefault !== false;
      const resume = await candidateMediaService.uploadResume({
        candidateId: req.user._id,
        file: req.file,
        setAsDefault,
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, resume });
    } catch (error) {
      next(error);
    }
  },

  setDefaultResume: async (req, res, next) => {
    try {
      const resume = await candidateMediaService.setDefaultResume({
        candidateId: req.user._id,
        resumeId: req.params.resumeId,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, resume });
    } catch (error) {
      next(error);
    }
  },

  replaceResume: async (req, res, next) => {
    try {
      const resume = await candidateMediaService.replaceResume({
        candidateId: req.user._id,
        resumeId: req.params.resumeId,
        file: req.file,
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, resume });
    } catch (error) {
      next(error);
    }
  },

  archiveResume: async (req, res, next) => {
    try {
      const resume = await candidateMediaService.archiveResume({
        candidateId: req.user._id,
        resumeId: req.params.resumeId,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, resume });
    } catch (error) {
      next(error);
    }
  },

  deleteResume: async (req, res, next) => {
    try {
      const result = await candidateMediaService.deleteResume({
        candidateId: req.user._id,
        resumeId: req.params.resumeId,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  downloadResumeFile: async (req, res, next) => {
    try {
      const fileData = await candidateMediaService.getCandidateResumeFile({
        candidateId: req.user._id,
        resumeId: req.params.resumeId,
        ipAddress: req.ip,
      });
      sendBinaryAsset(res, { ...fileData, inline: req.query?.download !== '1' });
    } catch (error) {
      next(error);
    }
  },

  createProject: async (req, res, next) => {
    try {
      const project = await candidateMediaService.createProject(req.user._id, req.body || {});
      res.status(201).json({ success: true, project });
    } catch (error) {
      next(error);
    }
  },

  updateProject: async (req, res, next) => {
    try {
      const project = await candidateMediaService.updateProject(
        req.user._id,
        req.params.projectId,
        req.body || {},
      );
      res.status(200).json({ success: true, project });
    } catch (error) {
      next(error);
    }
  },

  deleteProject: async (req, res, next) => {
    try {
      const result = await candidateMediaService.deleteProject(req.user._id, req.params.projectId);
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  uploadProjectImage: async (req, res, next) => {
    try {
      const project = await candidateMediaService.uploadProjectImage({
        candidateId: req.user._id,
        projectId: req.params.projectId,
        file: req.file,
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, project });
    } catch (error) {
      next(error);
    }
  },

  replaceProjectImage: async (req, res, next) => {
    try {
      const project = await candidateMediaService.replaceProjectImage({
        candidateId: req.user._id,
        projectId: req.params.projectId,
        assetId: req.params.assetId,
        file: req.file,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, project });
    } catch (error) {
      next(error);
    }
  },

  deleteProjectImage: async (req, res, next) => {
    try {
      const project = await candidateMediaService.deleteProjectImage({
        candidateId: req.user._id,
        projectId: req.params.projectId,
        assetId: req.params.assetId,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, project });
    } catch (error) {
      next(error);
    }
  },

  getProjectImageFile: async (req, res, next) => {
    try {
      const fileData = await candidateMediaService.getProjectImageFile({
        candidateId: req.user._id,
        projectId: req.params.projectId,
        assetId: req.params.assetId,
      });
      sendBinaryAsset(res, { ...fileData, inline: true });
    } catch (error) {
      next(error);
    }
  },

  createCertification: async (req, res, next) => {
    try {
      const certification = await candidateMediaService.createCertification(
        req.user._id,
        req.body || {},
      );
      res.status(201).json({ success: true, certification });
    } catch (error) {
      next(error);
    }
  },

  updateCertification: async (req, res, next) => {
    try {
      const certification = await candidateMediaService.updateCertification(
        req.user._id,
        req.params.certId,
        req.body || {},
      );
      res.status(200).json({ success: true, certification });
    } catch (error) {
      next(error);
    }
  },

  deleteCertification: async (req, res, next) => {
    try {
      const result = await candidateMediaService.deleteCertification(
        req.user._id,
        req.params.certId,
      );
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  uploadCertificationFile: async (req, res, next) => {
    try {
      const certification = await candidateMediaService.uploadCertificationFile({
        candidateId: req.user._id,
        certId: req.params.certId,
        file: req.file,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, certification });
    } catch (error) {
      next(error);
    }
  },

  deleteCertificationFile: async (req, res, next) => {
    try {
      const certification = await candidateMediaService.deleteCertificationFile({
        candidateId: req.user._id,
        certId: req.params.certId,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, certification });
    } catch (error) {
      next(error);
    }
  },

  getCertificationFile: async (req, res, next) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.certId)) {
        throw new AppError('Invalid certification ID.', 400, 'INVALID_ID');
      }
      const fileData = await candidateMediaService.getCertificationFile({
        candidateId: req.user._id,
        certId: req.params.certId,
      });
      sendBinaryAsset(res, { ...fileData, inline: req.query?.download !== '1' });
    } catch (error) {
      next(error);
    }
  },
});

export const candidateController = createCandidateController();
