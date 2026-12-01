import { Router } from 'express';
import mongoose from 'mongoose';
import { adminAnalyticsController as defaultAdminAnalyticsController } from '../controllers/adminAnalyticsController.js';
import { adminCompanyController as defaultAdminCompanyController } from '../controllers/adminCompanyController.js';
import { adminGovernanceController as defaultAdminGovernanceController } from '../controllers/adminGovernanceController.js';
import { adminJobController as defaultAdminJobController } from '../controllers/adminJobController.js';
import { adminPhase9Controller as defaultAdminPhase9Controller } from '../controllers/adminPhase9Controller.js';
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

export const createAdminRoutes = ({
  controller = defaultAdminCompanyController,
  jobController = defaultAdminJobController,
  phase9Controller = defaultAdminPhase9Controller,
  governanceController = defaultAdminGovernanceController,
  analyticsController = defaultAdminAnalyticsController,
  authenticate = defaultAuthenticate,
  requireVerifiedEmail = defaultRequireVerified,
  authorizeRoles = defaultAuthorizeRoles,
  downloadLimiter = defaultDownloadLimiter,
} = {}) => {
  const router = Router();

  router.use(authenticate, requireVerifiedEmail, authorizeRoles('admin'));

  // Company Governance
  router.get('/companies', controller.listCompanies);
  router.get('/companies/:companyId', validateObjectId('companyId'), controller.getCompanyDetails);
  router.get(
    '/companies/:companyId/logo/file',
    downloadLimiter,
    validateObjectId('companyId'),
    controller.getCompanyLogoFile,
  );
  router.get(
    '/verification-requests/:requestId/documents/:assetId/file',
    downloadLimiter,
    validateObjectId('requestId'),
    controller.getVerificationDocumentFile,
  );
  router.patch(
    '/verification-requests/:requestId/review',
    validateObjectId('requestId'),
    controller.reviewVerificationRequest,
  );
  router.patch(
    '/companies/:companyId/suspend',
    validateObjectId('companyId'),
    controller.suspendCompany,
  );

  // Job Governance
  router.get('/jobs', jobController.listJobs);
  router.post('/jobs/close-expired', jobController.closeExpiredJobs);
  router.get('/jobs/:jobId', validateObjectId('jobId'), jobController.getJobDetails);
  router.patch('/jobs/:jobId/review', validateObjectId('jobId'), jobController.reviewJob);
  router.patch('/jobs/:jobId/moderate', validateObjectId('jobId'), jobController.moderateJob);
  router.get('/job-edit-requests', jobController.listEditRequests);
  router.patch(
    '/job-edit-requests/:requestId/review',
    validateObjectId('requestId'),
    jobController.reviewEditRequest,
  );

  // Skills & Learning Resources Governance
  router.get('/skills', phase9Controller.listSkills);
  router.post('/skills', phase9Controller.createSkill);
  router.patch('/skills/:skillId', validateObjectId('skillId'), phase9Controller.updateSkill);
  router.get('/skill-requests', phase9Controller.listSkillRequests);
  router.patch(
    '/skill-requests/:requestId/review',
    validateObjectId('requestId'),
    phase9Controller.reviewSkillRequest,
  );
  router.get('/learning-resources', phase9Controller.listLearningResources);
  router.post('/learning-resources', phase9Controller.createLearningResource);
  router.patch(
    '/learning-resources/:resourceId',
    validateObjectId('resourceId'),
    phase9Controller.updateLearningResource,
  );

  // User Governance
  router.get('/users', governanceController.listUsers);
  router.get('/users/:userId', validateObjectId('userId'), governanceController.getUserDetails);
  router.patch(
    '/users/:userId/status',
    validateObjectId('userId'),
    governanceController.updateUserStatus,
  );

  // Company Appeals & Late-Appeal Permission Governance
  router.get('/appeals', governanceController.listAppeals);
  router.get(
    '/appeals/:appealId/documents/:assetId/file',
    downloadLimiter,
    validateObjectId('appealId'),
    governanceController.getAppealDocumentFile,
  );
  router.patch(
    '/appeals/:appealId/review',
    validateObjectId('appealId'),
    governanceController.reviewAppeal,
  );
  router.get('/late-appeals', governanceController.listLateAppeals);
  router.patch(
    '/late-appeals/:requestId/review',
    validateObjectId('requestId'),
    governanceController.reviewLateAppeal,
  );

  // Immutable Audit Logs & Security Telemetry
  router.get('/audit-logs', governanceController.listAuditLogs);
  router.get('/security-events', governanceController.listSecurityEvents);
  router.patch(
    '/security-events/:eventId/resolve',
    validateObjectId('eventId'),
    governanceController.resolveSecurityEvent,
  );

  // Platform Analytics & Governance Activity
  router.get('/analytics/overview', analyticsController.getOverview);
  router.get('/analytics/users', analyticsController.getUserStats);
  router.get('/analytics/companies', analyticsController.getCompanyStats);
  router.get('/analytics/jobs', analyticsController.getJobStats);
  router.get('/analytics/applications', analyticsController.getApplicationStats);
  router.get('/analytics/interviews', analyticsController.getInterviewStats);
  router.get('/analytics/trends', analyticsController.getTrends);
  router.get('/analytics/governance-activity', analyticsController.getGovernanceActivity);

  return router;
};

export default createAdminRoutes();
