import { companyAppealService as defaultAppealService } from '../services/companyAppealService.js';
import { sendBinaryAsset } from '../utils/binaryResponse.js';

export const createCompanyAppealController = ({
  appealService = defaultAppealService,
} = {}) => ({
  listCompanyAppeals: async (req, res, next) => {
    try {
      const result = await appealService.listCompanyAppealsAndRequests({
        companyId: req.params.companyId,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  submitAppeal: async (req, res, next) => {
    try {
      const appeal = await appealService.submitAppeal({
        companyId: req.params.companyId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        payload: req.body || {},
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, appeal });
    } catch (error) {
      next(error);
    }
  },

  submitLateAppealPermissionRequest: async (req, res, next) => {
    try {
      const request = await appealService.submitLateAppealPermissionRequest({
        companyId: req.params.companyId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        payload: req.body || {},
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, request });
    } catch (error) {
      next(error);
    }
  },

  getAppealDocumentFile: async (req, res, next) => {
    try {
      const fileData = await appealService.getAppealDocumentFile({
        companyId: req.params.companyId,
        appealId: req.params.appealId,
        assetId: req.params.assetId,
        actorUserId: req.user._id,
        actorRole: 'recruiter',
        ipAddress: req.ip,
      });
      sendBinaryAsset(res, { ...fileData, inline: req.query?.download !== '1' });
    } catch (error) {
      next(error);
    }
  },
});

export const companyAppealController = createCompanyAppealController();
