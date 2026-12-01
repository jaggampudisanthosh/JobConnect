import { adminGovernanceService as defaultGovernanceService } from '../services/adminGovernanceService.js';
import { adminUserService as defaultAdminUserService } from '../services/adminUserService.js';
import { companyAppealService as defaultAppealService } from '../services/companyAppealService.js';
import { sendBinaryAsset } from '../utils/binaryResponse.js';

export const createAdminGovernanceController = ({
  adminUserService = defaultAdminUserService,
  governanceService = defaultGovernanceService,
  appealService = defaultAppealService,
} = {}) => ({
  // User Management
  listUsers: async (req, res, next) => {
    try {
      const result = await adminUserService.adminListUsers(req.query || {});
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  getUserDetails: async (req, res, next) => {
    try {
      const details = await adminUserService.adminGetUserDetails({
        userId: req.params.userId,
        adminUserId: req.user._id,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, ...details });
    } catch (error) {
      next(error);
    }
  },

  updateUserStatus: async (req, res, next) => {
    try {
      const result = await adminUserService.adminUpdateUserStatus({
        userId: req.params.userId,
        adminUserId: req.user._id,
        action: req.body?.action,
        reason: req.body?.reason,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  // Company Appeals & Late Appeals
  listAppeals: async (req, res, next) => {
    try {
      const result = await appealService.adminListAppeals(req.query || {});
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  reviewAppeal: async (req, res, next) => {
    try {
      const result = await appealService.adminReviewAppeal({
        appealId: req.params.appealId,
        adminUserId: req.user._id,
        decision: req.body?.decision,
        reason: req.body?.reason || req.body?.decisionNotes,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  getAppealDocumentFile: async (req, res, next) => {
    try {
      const fileData = await appealService.getAppealDocumentFile({
        appealId: req.params.appealId,
        assetId: req.params.assetId,
        actorUserId: req.user._id,
        actorRole: 'admin',
        ipAddress: req.ip,
      });
      sendBinaryAsset(res, { ...fileData, inline: req.query?.download !== '1' });
    } catch (error) {
      next(error);
    }
  },

  listLateAppeals: async (req, res, next) => {
    try {
      const result = await appealService.adminListLateAppealRequests(req.query || {});
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  reviewLateAppeal: async (req, res, next) => {
    try {
      const result = await appealService.adminReviewLateAppealRequest({
        requestId: req.params.requestId,
        adminUserId: req.user._id,
        decision: req.body?.decision,
        reason: req.body?.reason || req.body?.reviewNote,
        grantWindowDays: req.body?.grantWindowDays ?? 7,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  // Audit Logs & Security Monitoring
  listAuditLogs: async (req, res, next) => {
    try {
      const result = await governanceService.listAuditLogs(req.query || {});
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  listSecurityEvents: async (req, res, next) => {
    try {
      const result = await governanceService.listSecurityEvents(req.query || {});
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  resolveSecurityEvent: async (req, res, next) => {
    try {
      const result = await governanceService.resolveSecurityEvent({
        eventId: req.params.eventId,
        adminUserId: req.user._id,
        note: req.body?.note || req.body?.reason,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },
});

export const adminGovernanceController = createAdminGovernanceController();
