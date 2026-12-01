import { Notification } from '../models/Notification.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { emailService as defaultEmailService } from './emailService.js';
import { realtimeService as defaultRealtimeService } from './realtimeService.js';

export const sanitizeNotification = (doc) => ({
  id: String(doc._id),
  recipientId: String(doc.recipientId),
  type: doc.type,
  title: doc.title,
  message: doc.message,
  entityType: doc.entityType || null,
  entityId: doc.entityId ? String(doc.entityId) : null,
  actionUrl: doc.actionUrl || null,
  isRead: Boolean(doc.isRead),
  readAt: doc.readAt || null,
  channels: {
    inApp: doc.channels?.inApp !== false,
    email: Boolean(doc.channels?.email),
  },
  createdAt: doc.createdAt,
});

export const createNotificationService = ({
  NotificationModel = Notification,
  UserModel = User,
  emailService = defaultEmailService,
  realtimeService = defaultRealtimeService,
} = {}) => {
  const countUnread = async (userId) => {
    const unread = await NotificationModel.find({ recipientId: userId, isRead: false }).lean();
    return unread.length;
  };

  const notifyUser = async ({
    recipientId,
    type,
    title,
    message,
    entityType,
    entityId,
    actionUrl,
    dedupeKey,
    emailTemplate = null,
    forceInApp = false,
    forceEmail = false,
  }) => {
    const user = await UserModel.findById(recipientId).select(
      'name email accountStatus isEmailVerified notificationPreferences',
    );
    if (!user) return null;

    const cleanDedupeKey = dedupeKey ? String(dedupeKey).trim().slice(0, 200) : undefined;
    if (cleanDedupeKey) {
      const existing = await NotificationModel.findOne({
        recipientId: user._id,
        dedupeKey: cleanDedupeKey,
      }).lean();
      if (existing) {
        return { notification: sanitizeNotification(existing), deduplicated: true };
      }
    }

    const prefs = user.notificationPreferences || {};
    const allowInApp = forceInApp || prefs.inAppEnabled !== false;
    const isJobAlert = type === 'saved_search_alert';
    const allowEmail =
      Boolean(emailTemplate) &&
      (forceEmail ||
        (prefs.emailEnabled !== false && (!isJobAlert || prefs.jobAlertsEmailEnabled !== false)));

    let notificationDoc = null;
    if (allowInApp) {
      try {
        notificationDoc = await NotificationModel.create({
          recipientId: user._id,
          type,
          title: String(title).trim().slice(0, 160),
          message: String(message).trim().slice(0, 1000),
          ...(entityType ? { entityType } : {}),
          ...(entityId ? { entityId } : {}),
          ...(actionUrl ? { actionUrl } : {}),
          isRead: false,
          channels: {
            inApp: true,
            email: allowEmail,
          },
          ...(cleanDedupeKey ? { dedupeKey: cleanDedupeKey } : {}),
        });
      } catch (err) {
        if (err?.code === 11000 && cleanDedupeKey) {
          const dup = await NotificationModel.findOne({
            recipientId: user._id,
            dedupeKey: cleanDedupeKey,
          }).lean();
          return {
            notification: dup ? sanitizeNotification(dup) : null,
            deduplicated: true,
          };
        }
        throw err;
      }
    }

    const sanitized = notificationDoc ? sanitizeNotification(notificationDoc) : null;

    if (sanitized && realtimeService) {
      const unreadCount = await countUnread(user._id).catch(() => undefined);
      realtimeService.emitToUser(String(user._id), 'notification:new', {
        notification: sanitized,
        ...(unreadCount !== undefined ? { unreadCount } : {}),
      });
    }

    if (allowEmail && emailService) {
      try {
        await emailService.sendTransactionalEmail({
          to: user.email,
          userId: user._id,
          notificationId: notificationDoc?._id,
          templateKey: emailTemplate.templateKey,
          subject: emailTemplate.subject,
          html: emailTemplate.html,
          text: emailTemplate.text,
          ...(cleanDedupeKey ? { idempotencyKey: `email:${cleanDedupeKey}` } : {}),
        });
      } catch (err) {
        // Provider failure never rolls back persistent notifications or domain actions
        console.warn('Notification email dispatch failed:', err.message);
      }
    }

    return { notification: sanitized, deduplicated: false };
  };

  const listMyNotifications = async ({
    userId,
    unreadOnly = false,
    type = '',
    page = 1,
    limit = 20,
  } = {}) => {
    const parsedPage = Number.parseInt(page, 10);
    const parsedLimit = Number.parseInt(limit, 10);
    if (!Number.isFinite(parsedPage) || parsedPage < 1) {
      throw new AppError('page must be a positive integer.', 400, 'VALIDATION_ERROR');
    }
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      throw new AppError('limit must be between 1 and 50.', 400, 'VALIDATION_ERROR');
    }

    const allMine = await NotificationModel.find({ recipientId: userId }).lean();
    const unreadCount = allMine.filter((n) => !n.isRead).length;

    const cleanType = String(type || '').trim();
    const filtered = allMine.filter((n) => {
      if (unreadOnly && n.isRead) return false;
      if (cleanType && n.type !== cleanType) return false;
      return true;
    });

    const sorted = [...filtered].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / parsedLimit));
    const offset = (parsedPage - 1) * parsedLimit;

    return {
      notifications: sorted.slice(offset, offset + parsedLimit).map(sanitizeNotification),
      unreadCount,
      pagination: { page: parsedPage, limit: parsedLimit, total, totalPages },
    };
  };

  const getUnreadCount = async (userId) => ({
    unreadCount: await countUnread(userId),
  });

  const markAsRead = async ({ userId, notificationId }) => {
    const notification = await NotificationModel.findById(notificationId);
    if (!notification) {
      throw new AppError('Notification not found.', 404, 'NOTIFICATION_NOT_FOUND');
    }
    if (String(notification.recipientId) !== String(userId)) {
      throw new AppError('You do not have access to this notification.', 403, 'FORBIDDEN');
    }

    if (!notification.isRead) {
      notification.isRead = true;
      notification.readAt = new Date();
      await notification.save();
    }

    const unreadCount = await countUnread(userId);
    realtimeService?.emitToUser(String(userId), 'notification:read', {
      notificationId: String(notification._id),
      unreadCount,
    });

    return {
      notification: sanitizeNotification(notification),
      unreadCount,
    };
  };

  const markAllAsRead = async (userId) => {
    const now = new Date();
    const result = await NotificationModel.updateMany(
      { recipientId: userId, isRead: false },
      { $set: { isRead: true, readAt: now } },
    );

    realtimeService?.emitToUser(String(userId), 'notification:read_all', {
      unreadCount: 0,
    });

    return {
      markedCount: result?.modifiedCount || 0,
      unreadCount: 0,
    };
  };

  const getPreferences = async (userId) => {
    const user = await UserModel.findById(userId).select('notificationPreferences').lean();
    if (!user) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }
    const prefs = user.notificationPreferences || {};
    return {
      inAppEnabled: prefs.inAppEnabled !== false,
      emailEnabled: prefs.emailEnabled !== false,
      jobAlertsEmailEnabled: prefs.jobAlertsEmailEnabled !== false,
    };
  };

  const updatePreferences = async ({ userId, payload = {} }) => {
    const user = await UserModel.findById(userId);
    if (!user) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }

    const current = user.notificationPreferences || {};
    user.notificationPreferences = {
      inAppEnabled:
        payload.inAppEnabled !== undefined
          ? Boolean(payload.inAppEnabled)
          : current.inAppEnabled !== false,
      emailEnabled:
        payload.emailEnabled !== undefined
          ? Boolean(payload.emailEnabled)
          : current.emailEnabled !== false,
      jobAlertsEmailEnabled:
        payload.jobAlertsEmailEnabled !== undefined
          ? Boolean(payload.jobAlertsEmailEnabled)
          : current.jobAlertsEmailEnabled !== false,
    };
    await user.save();

    return {
      notificationPreferences: user.notificationPreferences,
    };
  };

  return {
    notifyUser,
    listMyNotifications,
    getUnreadCount,
    markAsRead,
    markAllAsRead,
    getPreferences,
    updatePreferences,
  };
};

export const notificationService = createNotificationService();
