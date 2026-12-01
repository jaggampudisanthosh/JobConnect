import { interviewService as defaultInterviewService } from '../services/interviewService.js';

export const createInterviewController = ({
  interviewService = defaultInterviewService,
} = {}) => ({
  scheduleInterview: async (req, res, next) => {
    try {
      const interview = await interviewService.scheduleInterview({
        companyId: req.params.companyId,
        applicationId: req.params.applicationId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        payload: req.body || {},
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, interview });
    } catch (error) {
      next(error);
    }
  },

  listCompanyInterviews: async (req, res, next) => {
    try {
      const result = await interviewService.listCompanyInterviews({
        companyId: req.params.companyId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        query: req.query || {},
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

  getCompanyInterviewDetails: async (req, res, next) => {
    try {
      const result = await interviewService.getCompanyInterviewDetails({
        companyId: req.params.companyId,
        interviewId: req.params.interviewId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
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

  updateInterview: async (req, res, next) => {
    try {
      const interview = await interviewService.updateInterview({
        companyId: req.params.companyId,
        interviewId: req.params.interviewId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        payload: req.body || {},
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, interview });
    } catch (error) {
      next(error);
    }
  },

  cancelInterview: async (req, res, next) => {
    try {
      const interview = await interviewService.cancelInterview({
        companyId: req.params.companyId,
        interviewId: req.params.interviewId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        reason: req.body?.reason,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, interview });
    } catch (error) {
      next(error);
    }
  },

  upsertInterviewFeedback: async (req, res, next) => {
    try {
      const feedback = await interviewService.upsertInterviewFeedback({
        companyId: req.params.companyId,
        interviewId: req.params.interviewId,
        actorUserId: req.user._id,
        actorMembershipRole: req.companyMembership.role,
        payload: req.body || {},
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, feedback });
    } catch (error) {
      next(error);
    }
  },

  listCandidateInterviews: async (req, res, next) => {
    try {
      const result = await interviewService.listCandidateInterviews({
        candidateId: req.user._id,
        applicationId: req.query?.applicationId,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  getCandidateInterviewDetails: async (req, res, next) => {
    try {
      const interview = await interviewService.getCandidateInterviewDetails({
        candidateId: req.user._id,
        interviewId: req.params.interviewId,
      });
      res.status(200).json({ success: true, interview });
    } catch (error) {
      next(error);
    }
  },
});

export const interviewController = createInterviewController();
