import { companyService as defaultCompanyService } from '../services/companyService.js';
import { companyVerificationService as defaultVerificationService } from '../services/companyVerificationService.js';
import { sendBinaryAsset } from '../utils/binaryResponse.js';

export const createAdminCompanyController = ({
  verificationService = defaultVerificationService,
  companyService = defaultCompanyService,
} = {}) => ({
  listCompanies: async (req, res, next) => {
    try {
      const companies = await verificationService.adminListCompanies({
        status: req.query?.status,
      });
      res.status(200).json({ success: true, companies });
    } catch (error) {
      next(error);
    }
  },

  getCompanyDetails: async (req, res, next) => {
    try {
      const details = await verificationService.adminGetCompanyDetails({
        companyId: req.params.companyId,
        adminUserId: req.user._id,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, ...details });
    } catch (error) {
      next(error);
    }
  },

  reviewVerificationRequest: async (req, res, next) => {
    try {
      const result = await verificationService.adminReviewVerificationRequest({
        requestId: req.params.requestId,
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

  suspendCompany: async (req, res, next) => {
    try {
      const company = await verificationService.adminSuspendCompany({
        companyId: req.params.companyId,
        adminUserId: req.user._id,
        reason: req.body?.reason,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({ success: true, company });
    } catch (error) {
      next(error);
    }
  },

  getCompanyLogoFile: async (req, res, next) => {
    try {
      const fileData = await companyService.getCompanyLogoFile({
        companyId: req.params.companyId,
        mode: 'admin',
        actorUserId: req.user._id,
        ipAddress: req.ip,
      });
      sendBinaryAsset(res, { ...fileData, inline: true });
    } catch (error) {
      next(error);
    }
  },

  getVerificationDocumentFile: async (req, res, next) => {
    try {
      const fileData = await verificationService.getVerificationDocumentFile({
        requestId: req.params.requestId,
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
});

export const adminCompanyController = createAdminCompanyController();
