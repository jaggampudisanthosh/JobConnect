import { Router } from 'express';
import mongoose from 'mongoose';
import { notificationController as defaultController } from '../controllers/notificationController.js';
import {
  authenticate as defaultAuthenticate,
  requireVerifiedEmail as defaultRequireVerified,
} from '../middleware/authMiddleware.js';
import { AppError } from '../utils/AppError.js';

const validateNotificationId = (req, _res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.notificationId)) {
    next(new AppError('Invalid notificationId format.', 400, 'INVALID_ID'));
    return;
  }
  next();
};

export const createNotificationRoutes = ({
  controller = defaultController,
  authenticate = defaultAuthenticate,
  requireVerifiedEmail = defaultRequireVerified,
} = {}) => {
  const router = Router();

  router.use(authenticate, requireVerifiedEmail);

  router.get('/', controller.listMyNotifications);
  router.get('/unread-count', controller.getUnreadCount);
  router.post('/read-all', controller.markAllAsRead);
  router.patch('/:notificationId/read', validateNotificationId, controller.markAsRead);
  router.get('/preferences', controller.getPreferences);
  router.patch('/preferences', controller.updatePreferences);

  return router;
};

export default createNotificationRoutes();
