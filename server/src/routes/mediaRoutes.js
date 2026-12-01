import { Router } from 'express';
import {
  authenticate as defaultAuthenticate,
  requireVerifiedEmail as defaultRequireVerified,
} from '../middleware/authMiddleware.js';
import { mediaUploadLimiter as defaultUploadLimiter } from '../middleware/rateLimiters.js';
import { cloudinaryService as defaultCloudinaryService } from '../services/cloudinaryService.js';
import { AppError } from '../utils/AppError.js';

const SCOPE_CONFIG = Object.freeze({
  resume: { roles: ['candidate'], category: 'resumes', resourceType: 'raw' },
  project_image: { roles: ['candidate'], category: 'projects', resourceType: 'image' },
  certification: { roles: ['candidate'], category: 'certifications', resourceType: 'raw' },
  company_logo: { roles: ['recruiter'], category: 'company_logos', resourceType: 'image' },
  verification_document: {
    roles: ['recruiter'],
    category: 'company_verification',
    resourceType: 'raw',
  },
});

export const createMediaRoutes = ({
  cloudinaryService = defaultCloudinaryService,
  authenticate = defaultAuthenticate,
  requireVerifiedEmail = defaultRequireVerified,
  uploadLimiter = defaultUploadLimiter,
} = {}) => {
  const router = Router();

  router.post(
    '/upload-signature',
    authenticate,
    requireVerifiedEmail,
    uploadLimiter,
    (req, res, next) => {
      try {
        const scope = String(req.body?.scope || '').trim();
        const cfg = SCOPE_CONFIG[scope];
        if (!cfg) {
          throw new AppError('Invalid upload signature scope.', 400, 'VALIDATION_ERROR');
        }
        if (!cfg.roles.includes(req.user.role)) {
          throw new AppError(
            'Your role is not authorized to request an upload signature for this scope.',
            403,
            'FORBIDDEN',
          );
        }

        const resourceType =
          req.body?.resourceType === 'image' || req.body?.resourceType === 'raw'
            ? req.body.resourceType
            : cfg.resourceType;

        const authorization = cloudinaryService.generateUploadAuthorization({
          category: cfg.category,
          ownerId: String(req.user._id),
          resourceType,
          deliveryType: 'authenticated',
        });

        res.status(200).json({
          success: true,
          authorization: {
            cloudName: authorization.cloudName,
            apiKey: authorization.apiKey,
            timestamp: authorization.timestamp,
            signature: authorization.signature,
            folder: authorization.folder,
            publicId: authorization.publicId,
            resourceType: authorization.resourceType,
            deliveryType: authorization.deliveryType,
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
};

export default createMediaRoutes();
