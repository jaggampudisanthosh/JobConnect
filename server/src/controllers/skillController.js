import { skillService as defaultSkillService } from '../services/skillService.js';

export const createSkillController = ({ skillService = defaultSkillService } = {}) => ({
  listSkills: async (req, res, next) => {
    try {
      const result = await skillService.listSkills({
        q: req.query?.q,
        category: req.query?.category,
        includeInactive: false,
        page: req.query?.page,
        limit: req.query?.limit,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  submitCustomSkillRequest: async (req, res, next) => {
    try {
      const request = await skillService.submitCustomSkillRequest({
        requestedName: req.body?.requestedName,
        category: req.body?.category,
        justification: req.body?.justification,
        actorUserId: req.user._id,
        actorRole: req.user.role,
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, request });
    } catch (error) {
      next(error);
    }
  },

  listMySkillRequests: async (req, res, next) => {
    try {
      const requests = await skillService.listMySkillRequests(req.user._id);
      res.status(200).json({ success: true, requests });
    } catch (error) {
      next(error);
    }
  },
});

export const skillController = createSkillController();
