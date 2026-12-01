import { notificationService as defaultNotificationService } from '../services/notificationService.js';

export const createNotificationController = ({
  notificationService = defaultNotificationService,
} = {}) => ({
  listMyNotifications: async (req, res, next) => {
    try {
      const result = await notificationService.listMyNotifications({
        userId: req.user._id,
        unreadOnly: req.query?.unreadOnly === 'true',
        type: req.query?.type,
        page: req.query?.page,
        limit: req.query?.limit,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  getUnreadCount: async (req, res, next) => {
    try {
      const result = await notificationService.getUnreadCount(req.user._id);
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  markAsRead: async (req, res, next) => {
    try {
      const result = await notificationService.markAsRead({
        userId: req.user._id,
        notificationId: req.params.notificationId,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  markAllAsRead: async (req, res, next) => {
    try {
      const result = await notificationService.markAllAsRead(req.user._id);
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  getPreferences: async (req, res, next) => {
    try {
      const notificationPreferences = await notificationService.getPreferences(req.user._id);
      res.status(200).json({ success: true, notificationPreferences });
    } catch (error) {
      next(error);
    }
  },

  updatePreferences: async (req, res, next) => {
    try {
      const result = await notificationService.updatePreferences({
        userId: req.user._id,
        payload: req.body || {},
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },
});

export const notificationController = createNotificationController();
