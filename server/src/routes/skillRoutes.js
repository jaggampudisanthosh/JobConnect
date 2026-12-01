import { Router } from 'express';
import { skillController as defaultController } from '../controllers/skillController.js';
import {
  authenticate as defaultAuthenticate,
  authorizeRoles as defaultAuthorizeRoles,
  requireVerifiedEmail as defaultRequireVerified,
} from '../middleware/authMiddleware.js';

export const createSkillRoutes = ({
  controller = defaultController,
  authenticate = defaultAuthenticate,
  requireVerifiedEmail = defaultRequireVerified,
  authorizeRoles = defaultAuthorizeRoles,
} = {}) => {
  const router = Router();

  router.get('/', controller.listSkills);

  router.post(
    '/requests',
    authenticate,
    requireVerifiedEmail,
    authorizeRoles('candidate', 'recruiter'),
    controller.submitCustomSkillRequest,
  );
  router.get(
    '/requests/mine',
    authenticate,
    requireVerifiedEmail,
    authorizeRoles('candidate', 'recruiter'),
    controller.listMySkillRequests,
  );

  return router;
};

export default createSkillRoutes();
