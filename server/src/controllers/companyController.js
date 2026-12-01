import { companyMemberService as defaultMemberService } from '../services/companyMemberService.js';
import { companyService as defaultCompanyService } from '../services/companyService.js';
import { companyVerificationService as defaultVerificationService } from '../services/companyVerificationService.js';
import { sendBinaryAsset } from '../utils/binaryResponse.js';

export const createCompanyController = ({
  companyService = defaultCompanyService,
  memberService = defaultMemberService,
  verificationService = defaultVerificationService,
} = {}) => ({
  listMyCompanies: async (req, res, next) => {
    try {
      const companies = await companyService.listMyCompanies(req.user._id);
      res.status(200).json({ success: true, companies });
    } catch (error) {
      next(error);
    }
  },

  createCompany: async (req, res, next) => {
    try {
      const company = await companyService.createCompany({
        userId: req.user._id,
        payload: req.body || {},
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, company });
    } catch (error) {
      next(error);
    }
  },

  getCompany: async (req, res, next) => {
    try {
      const company = await companyService.getCompanyById({
        companyId: req.params.companyId,
        membershipRole: req.companyMembership.role,
      });
      res.status(200).json({ success: true, company });
    } catch (error) {
      next(error);
    }
  },

  updateCompany: async (req, res, next) => {
    try {
      const company = await companyService.updateCompany({
        companyId: req.params.companyId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        payload: req.body || {},
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, company });
    } catch (error) {
      next(error);
    }
  },

  getVerificationOverview: async (req, res, next) => {
    try {
      const result = await verificationService.getVerificationOverview({
        companyId: req.params.companyId,
      });
      res.status(200).json({
        success: true,
        ...result,
        membershipRole: req.companyMembership.role,
      });
    } catch (error) {
      next(error);
    }
  },

  submitVerificationRequest: async (req, res, next) => {
    try {
      const result = await verificationService.submitVerificationRequest({
        companyId: req.params.companyId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        supportingDocuments: req.body?.supportingDocuments || [],
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  listTeamOverview: async (req, res, next) => {
    try {
      const team = await memberService.listTeamOverview({
        companyId: req.params.companyId,
      });
      res.status(200).json({
        success: true,
        ...team,
        membershipRole: req.companyMembership.role,
      });
    } catch (error) {
      next(error);
    }
  },

  inviteMember: async (req, res, next) => {
    try {
      const invitation = await memberService.inviteMember({
        companyId: req.params.companyId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        email: req.body?.email,
        role: req.body?.role,
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, invitation });
    } catch (error) {
      next(error);
    }
  },

  resendInvitation: async (req, res, next) => {
    try {
      const invitation = await memberService.resendInvitation({
        companyId: req.params.companyId,
        invitationId: req.params.invitationId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, invitation });
    } catch (error) {
      next(error);
    }
  },

  revokeInvitation: async (req, res, next) => {
    try {
      const invitation = await memberService.revokeInvitation({
        companyId: req.params.companyId,
        invitationId: req.params.invitationId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, invitation });
    } catch (error) {
      next(error);
    }
  },

  listMyInvitations: async (req, res, next) => {
    try {
      const invitations = await memberService.listMyInvitations(req.user.email);
      res.status(200).json({ success: true, invitations });
    } catch (error) {
      next(error);
    }
  },

  acceptInvitationByToken: async (req, res, next) => {
    try {
      const membership = await memberService.acceptInvitationByToken({
        token: req.body?.token,
        user: req.user,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, membership });
    } catch (error) {
      next(error);
    }
  },

  respondToInvitationById: async (req, res, next) => {
    try {
      const result = await memberService.respondToInvitationById({
        invitationId: req.params.invitationId,
        action: req.body?.action,
        user: req.user,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, result });
    } catch (error) {
      next(error);
    }
  },

  updateMemberRole: async (req, res, next) => {
    try {
      const member = await memberService.updateMemberRole({
        companyId: req.params.companyId,
        targetMembershipId: req.params.membershipId,
        newRole: req.body?.role,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, member });
    } catch (error) {
      next(error);
    }
  },

  removeMember: async (req, res, next) => {
    try {
      const result = await memberService.removeMember({
        companyId: req.params.companyId,
        targetMembershipId: req.params.membershipId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  initiateOwnershipTransfer: async (req, res, next) => {
    try {
      const transfer = await memberService.initiateOwnershipTransfer({
        companyId: req.params.companyId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        toUserId: req.body?.toUserId,
        reason: req.body?.reason,
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, transfer });
    } catch (error) {
      next(error);
    }
  },

  respondOwnershipTransfer: async (req, res, next) => {
    try {
      const transfer = await memberService.respondOwnershipTransfer({
        companyId: req.params.companyId,
        transferId: req.params.transferId,
        action: req.body?.action,
        actorUserId: req.user._id,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, transfer });
    } catch (error) {
      next(error);
    }
  },

  uploadLogo: async (req, res, next) => {
    try {
      const company = await companyService.uploadCompanyLogo({
        companyId: req.params.companyId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        file: req.file,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, company });
    } catch (error) {
      next(error);
    }
  },

  deleteLogo: async (req, res, next) => {
    try {
      const company = await companyService.deleteCompanyLogo({
        companyId: req.params.companyId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, company });
    } catch (error) {
      next(error);
    }
  },

  getLogoFile: async (req, res, next) => {
    try {
      const fileData = await companyService.getCompanyLogoFile({
        companyId: req.params.companyId,
        mode: 'member',
        actorUserId: req.user._id,
        ipAddress: req.ip,
      });
      sendBinaryAsset(res, { ...fileData, inline: true });
    } catch (error) {
      next(error);
    }
  },

  uploadVerificationDocument: async (req, res, next) => {
    try {
      const result = await verificationService.uploadVerificationDocument({
        companyId: req.params.companyId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        file: req.file,
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  getVerificationDocumentFile: async (req, res, next) => {
    try {
      const fileData = await verificationService.getVerificationDocumentFile({
        requestId: req.params.requestId,
        assetId: req.params.assetId,
        companyId: req.params.companyId,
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

export const companyController = createCompanyController();
