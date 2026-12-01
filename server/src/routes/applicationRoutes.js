import { Router } from 'express';
import mongoose from 'mongoose';
import { candidateApplicationController as defaultController } from '../controllers/candidateApplicationController.js';
import {
  authenticate as defaultAuthenticate,
  authorizeRoles as defaultAuthorizeRoles,
  requireVerifiedEmail as defaultRequireVerified,
} from '../middleware/authMiddleware.js';
import { mediaDownloadLimiter as defaultDownloadLimiter } from '../middleware/rateLimiters.js';
import { AppError } from '../utils/AppError.js';

const validateObjectId = (paramName) => (req, _res, next) => {
  const val = req.params[paramName];
  if (!val || !mongoose.Types.ObjectId.isValid(val)) {
    next(new AppError(`Invalid ${paramName} format.`, 400, 'INVALID_ID'));
    return;
  }
  next();
};

export const createApplicationRoutes = ({
  controller = defaultController,
  authenticate = defaultAuthenticate,
  requireVerifiedEmail = defaultRequireVerified,
  authorizeRoles = defaultAuthorizeRoles,
  downloadLimiter = defaultDownloadLimiter,
} = {}) => {
  const router = Router();

  router.use(authenticate, requireVerifiedEmail, authorizeRoles('candidate'));

  router.get('/resumes', controller.listResumes);
  router.get('/prepare/:jobId', validateObjectId('jobId'), controller.prepareApplication);
  router.post('/', controller.applyToJob);
  router.get('/mine', controller.listMyApplications);
  router.get(
    '/:applicationId',
    validateObjectId('applicationId'),
    controller.getMyApplicationDetails,
  );
  router.get(
    '/:applicationId/resume/file',
    downloadLimiter,
    validateObjectId('applicationId'),
    controller.downloadMyApplicationResumeFile,
  );
  router.post(
    '/:applicationId/withdraw',
    validateObjectId('applicationId'),
    controller.withdrawApplication,
  );

  return router;
};

export default createApplicationRoutes();
