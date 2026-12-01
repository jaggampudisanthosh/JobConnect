import { Router } from 'express';
import mongoose from 'mongoose';
import { companyAppealController as defaultAppealController } from '../controllers/companyAppealController.js';
import { companyController as defaultCompanyController } from '../controllers/companyController.js';
import { interviewController as defaultInterviewController } from '../controllers/interviewController.js';
import { recruiterApplicationController as defaultApplicationController } from '../controllers/recruiterApplicationController.js';
import { recruiterJobController as defaultJobController } from '../controllers/recruiterJobController.js';
import {
  authenticate as defaultAuthenticate,
  authorizeRoles as defaultAuthorizeRoles,
  requireCompanyMembership as defaultRequireMembership,
  requireVerifiedEmail as defaultRequireVerified,
} from '../middleware/authMiddleware.js';
import {
  invitationLimiter as defaultInvitationLimiter,
  mediaDownloadLimiter as defaultDownloadLimiter,
  mediaUploadLimiter as defaultUploadLimiter,
  verificationSubmissionLimiter as defaultVerificationLimiter,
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

export const createCompanyRoutes = ({
  controller = defaultCompanyController,
  appealController = defaultAppealController,
  jobController = defaultJobController,
  applicationController = defaultApplicationController,
  interviewController = defaultInterviewController,
  authenticate = defaultAuthenticate,
  requireVerifiedEmail = defaultRequireVerified,
  authorizeRoles = defaultAuthorizeRoles,
  requireCompanyMembership = defaultRequireMembership,
  invitationLimiter = defaultInvitationLimiter,
  verificationSubmissionLimiter = defaultVerificationLimiter,
  mediaUploadLimiter = defaultUploadLimiter,
  mediaDownloadLimiter = defaultDownloadLimiter,
} = {}) => {
  const router = Router();

  router.use(authenticate, requireVerifiedEmail, authorizeRoles('recruiter'));

  // Non-company-scoped recruiter routes
  router.get('/mine', controller.listMyCompanies);
  router.post('/', controller.createCompany);
  router.get('/invitations/mine', controller.listMyInvitations);
  router.post('/invitations/accept', controller.acceptInvitationByToken);
  router.post(
    '/invitations/:invitationId/respond',
    validateObjectId('invitationId'),
    controller.respondToInvitationById,
  );

  // Company-scoped routes (strict membership & role checks)
  router.get('/:companyId', requireCompanyMembership(), controller.getCompany);
  router.patch(
    '/:companyId',
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin'] }),
    controller.updateCompany,
  );
  router.post(
    '/:companyId/logo',
    mediaUploadLimiter,
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin'] }),
    singleFileUpload('file'),
    controller.uploadLogo,
  );
  router.delete(
    '/:companyId/logo',
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin'] }),
    controller.deleteLogo,
  );
  router.get(
    '/:companyId/logo/file',
    mediaDownloadLimiter,
    requireCompanyMembership(),
    controller.getLogoFile,
  );

  router.get('/:companyId/verification', requireCompanyMembership(), controller.getVerificationOverview);
  router.post(
    '/:companyId/verification-documents',
    mediaUploadLimiter,
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin'] }),
    singleFileUpload('file'),
    controller.uploadVerificationDocument,
  );
  router.get(
    '/:companyId/verification-requests/:requestId/documents/:assetId/file',
    mediaDownloadLimiter,
    validateObjectId('requestId'),
    requireCompanyMembership(),
    controller.getVerificationDocumentFile,
  );
  router.post(
    '/:companyId/verification-requests',
    verificationSubmissionLimiter,
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin'] }),
    controller.submitVerificationRequest,
  );
  router.get(
    '/:companyId/appeals',
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin', 'recruiter'] }),
    appealController.listCompanyAppeals,
  );
  router.post(
    '/:companyId/appeals',
    verificationSubmissionLimiter,
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin'] }),
    appealController.submitAppeal,
  );
  router.post(
    '/:companyId/late-appeals',
    verificationSubmissionLimiter,
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin'] }),
    appealController.submitLateAppealPermissionRequest,
  );
  router.get(
    '/:companyId/appeals/:appealId/documents/:assetId/file',
    mediaDownloadLimiter,
    validateObjectId('appealId'),
    requireCompanyMembership(),
    appealController.getAppealDocumentFile,
  );

  router.get('/:companyId/team', requireCompanyMembership(), controller.listTeamOverview);
  router.post(
    '/:companyId/invitations',
    invitationLimiter,
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin'] }),
    controller.inviteMember,
  );
  router.post(
    '/:companyId/invitations/:invitationId/resend',
    invitationLimiter,
    validateObjectId('invitationId'),
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin'] }),
    controller.resendInvitation,
  );
  router.delete(
    '/:companyId/invitations/:invitationId',
    validateObjectId('invitationId'),
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin'] }),
    controller.revokeInvitation,
  );

  router.patch(
    '/:companyId/members/:membershipId/role',
    validateObjectId('membershipId'),
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin'] }),
    controller.updateMemberRole,
  );
  router.delete(
    '/:companyId/members/:membershipId',
    validateObjectId('membershipId'),
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin'] }),
    controller.removeMember,
  );

  router.post(
    '/:companyId/ownership-transfers',
    requireCompanyMembership({ allowedRoles: ['owner'] }),
    controller.initiateOwnershipTransfer,
  );
  router.post(
    '/:companyId/ownership-transfers/:transferId/respond',
    validateObjectId('transferId'),
    requireCompanyMembership(),
    controller.respondOwnershipTransfer,
  );

  // Company-scoped Job Management routes
  router.get('/:companyId/jobs', requireCompanyMembership(), jobController.listCompanyJobs);
  router.post(
    '/:companyId/jobs',
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin', 'recruiter'] }),
    jobController.createJobDraft,
  );
  router.get(
    '/:companyId/jobs/:jobId',
    validateObjectId('jobId'),
    requireCompanyMembership(),
    jobController.getCompanyJobDetails,
  );
  router.patch(
    '/:companyId/jobs/:jobId',
    validateObjectId('jobId'),
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin', 'recruiter'] }),
    jobController.updateJob,
  );
  router.post(
    '/:companyId/jobs/:jobId/submit',
    validateObjectId('jobId'),
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin', 'recruiter'] }),
    jobController.submitJobForPublication,
  );
  router.post(
    '/:companyId/jobs/:jobId/close',
    validateObjectId('jobId'),
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin', 'recruiter'] }),
    jobController.closeJob,
  );
  router.patch(
    '/:companyId/jobs/:jobId/hiring-managers',
    validateObjectId('jobId'),
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin', 'recruiter'] }),
    applicationController.assignHiringManagers,
  );

  // Company-scoped Application & Applicant Review routes
  router.get(
    '/:companyId/applications',
    requireCompanyMembership(),
    applicationController.listCompanyApplications,
  );
  router.get(
    '/:companyId/applications/:applicationId',
    validateObjectId('applicationId'),
    requireCompanyMembership(),
    applicationController.getCompanyApplicationDetails,
  );
  router.get(
    '/:companyId/applications/:applicationId/resume',
    validateObjectId('applicationId'),
    requireCompanyMembership(),
    applicationController.getAuthorizedResumeAccess,
  );
  router.get(
    '/:companyId/applications/:applicationId/resume/file',
    mediaDownloadLimiter,
    validateObjectId('applicationId'),
    requireCompanyMembership(),
    applicationController.downloadAuthorizedResumeFile,
  );
  router.patch(
    '/:companyId/applications/:applicationId/status',
    validateObjectId('applicationId'),
    requireCompanyMembership(),
    applicationController.updateApplicationStatus,
  );
  router.post(
    '/:companyId/applications/:applicationId/reviews',
    validateObjectId('applicationId'),
    requireCompanyMembership(),
    applicationController.upsertApplicationReview,
  );

  // Company-scoped Interview Scheduling & Evaluation Feedback
  router.post(
    '/:companyId/applications/:applicationId/interviews',
    validateObjectId('applicationId'),
    requireCompanyMembership(),
    interviewController.scheduleInterview,
  );
  router.get(
    '/:companyId/interviews',
    requireCompanyMembership(),
    interviewController.listCompanyInterviews,
  );
  router.get(
    '/:companyId/interviews/:interviewId',
    validateObjectId('interviewId'),
    requireCompanyMembership(),
    interviewController.getCompanyInterviewDetails,
  );
  router.patch(
    '/:companyId/interviews/:interviewId',
    validateObjectId('interviewId'),
    requireCompanyMembership(),
    interviewController.updateInterview,
  );
  router.post(
    '/:companyId/interviews/:interviewId/cancel',
    validateObjectId('interviewId'),
    requireCompanyMembership(),
    interviewController.cancelInterview,
  );
  router.post(
    '/:companyId/interviews/:interviewId/feedback',
    validateObjectId('interviewId'),
    requireCompanyMembership(),
    interviewController.upsertInterviewFeedback,
  );

  return router;
};

export default createCompanyRoutes();
