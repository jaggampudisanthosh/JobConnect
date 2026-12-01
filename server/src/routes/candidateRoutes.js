import { Router } from 'express';
import mongoose from 'mongoose';
import { candidateController as defaultController } from '../controllers/candidateController.js';
import { candidateMatchingController as defaultMatchingController } from '../controllers/candidateMatchingController.js';
import { interviewController as defaultInterviewController } from '../controllers/interviewController.js';
import { savedSearchController as defaultSavedSearchController } from '../controllers/savedSearchController.js';
import {
  authenticate as defaultAuthenticate,
  authorizeRoles as defaultAuthorizeRoles,
  requireVerifiedEmail as defaultRequireVerified,
} from '../middleware/authMiddleware.js';
import {
  mediaDownloadLimiter as defaultDownloadLimiter,
  mediaUploadLimiter as defaultUploadLimiter,
} from '../middleware/rateLimiters.js';
import { singleFileUpload } from '../middleware/uploadMiddleware.js';
import { AppError } from '../utils/AppError.js';

const validateObjectId = (paramName) => (req, _res, next) => {
  const val = req.params[paramName];
  if (!val || !mongoose.Types.ObjectId.isValid(val)) {
    next(new AppError(`Invalid ${paramName} format.`, 400, 'INVALID_ID'));
    return;
  }
  next();
};

export const createCandidateRoutes = ({
  controller = defaultController,
  matchingController = defaultMatchingController,
  interviewController = defaultInterviewController,
  savedSearchController = defaultSavedSearchController,
  authenticate = defaultAuthenticate,
  requireVerifiedEmail = defaultRequireVerified,
  authorizeRoles = defaultAuthorizeRoles,
  uploadLimiter = defaultUploadLimiter,
  downloadLimiter = defaultDownloadLimiter,
} = {}) => {
  const router = Router();

  router.use(authenticate, requireVerifiedEmail, authorizeRoles('candidate'));

  router.get('/profile', controller.getProfile);
  router.patch('/profile', controller.updateProfile);

  // Resume management
  router.get('/resumes', controller.listResumes);
  router.post('/resumes', uploadLimiter, singleFileUpload('file'), controller.uploadResume);
  router.patch('/resumes/:resumeId/default', validateObjectId('resumeId'), controller.setDefaultResume);
  router.post(
    '/resumes/:resumeId/replace',
    uploadLimiter,
    validateObjectId('resumeId'),
    singleFileUpload('file'),
    controller.replaceResume,
  );
  router.post('/resumes/:resumeId/archive', validateObjectId('resumeId'), controller.archiveResume);
  router.delete('/resumes/:resumeId', validateObjectId('resumeId'), controller.deleteResume);
  router.get(
    '/resumes/:resumeId/file',
    downloadLimiter,
    validateObjectId('resumeId'),
    controller.downloadResumeFile,
  );

  // Projects & images
  router.post('/projects', controller.createProject);
  router.patch('/projects/:projectId', validateObjectId('projectId'), controller.updateProject);
  router.delete('/projects/:projectId', validateObjectId('projectId'), controller.deleteProject);
  router.post(
    '/projects/:projectId/images',
    uploadLimiter,
    validateObjectId('projectId'),
    singleFileUpload('file'),
    controller.uploadProjectImage,
  );
  router.post(
    '/projects/:projectId/images/:assetId/replace',
    uploadLimiter,
    validateObjectId('projectId'),
    singleFileUpload('file'),
    controller.replaceProjectImage,
  );
  router.delete(
    '/projects/:projectId/images/:assetId',
    validateObjectId('projectId'),
    controller.deleteProjectImage,
  );
  router.get(
    '/projects/:projectId/images/:assetId/file',
    downloadLimiter,
    validateObjectId('projectId'),
    controller.getProjectImageFile,
  );

  // Certifications & documents
  router.post('/certifications', controller.createCertification);
  router.patch('/certifications/:certId', validateObjectId('certId'), controller.updateCertification);
  router.delete('/certifications/:certId', validateObjectId('certId'), controller.deleteCertification);
  router.post(
    '/certifications/:certId/file',
    uploadLimiter,
    validateObjectId('certId'),
    singleFileUpload('file'),
    controller.uploadCertificationFile,
  );
  router.delete(
    '/certifications/:certId/file',
    validateObjectId('certId'),
    controller.deleteCertificationFile,
  );
  router.get(
    '/certifications/:certId/file',
    downloadLimiter,
    validateObjectId('certId'),
    controller.getCertificationFile,
  );

  // Matching, recommendations, skill gaps & learning guidance
  router.get('/matches/:jobId', validateObjectId('jobId'), matchingController.getJobMatch);
  router.get('/recommendations', matchingController.getRecommendations);
  router.post('/recommendations/refresh', matchingController.refreshRecommendations);
  router.post(
    '/recommendations/:jobId/dismiss',
    validateObjectId('jobId'),
    matchingController.dismissRecommendation,
  );
  router.get('/skill-gaps', matchingController.getSkillGaps);
  router.get('/learning-resources', matchingController.listLearningCatalog);
  router.get('/learning-items', matchingController.listMyLearningItems);
  router.post('/learning-items', matchingController.saveLearningItem);
  router.patch(
    '/learning-items/:itemId',
    validateObjectId('itemId'),
    matchingController.updateLearningItem,
  );
  router.delete(
    '/learning-items/:itemId',
    validateObjectId('itemId'),
    matchingController.removeLearningItem,
  );

  // Candidate interviews (read-only fixed slots)
  router.get('/interviews', interviewController.listCandidateInterviews);
  router.get(
    '/interviews/:interviewId',
    validateObjectId('interviewId'),
    interviewController.getCandidateInterviewDetails,
  );

  // Saved searches & job alerts
  router.get('/saved-searches', savedSearchController.listMySavedSearches);
  router.post('/saved-searches', savedSearchController.createSavedSearch);
  router.patch(
    '/saved-searches/:searchId',
    validateObjectId('searchId'),
    savedSearchController.updateSavedSearch,
  );
  router.delete(
    '/saved-searches/:searchId',
    validateObjectId('searchId'),
    savedSearchController.deleteSavedSearch,
  );

  return router;
};

export default createCandidateRoutes();
