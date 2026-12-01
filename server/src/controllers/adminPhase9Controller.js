import { learningResourceService as defaultLearningService } from '../services/learningResourceService.js';
import { skillService as defaultSkillService } from '../services/skillService.js';

export const createAdminPhase9Controller = ({
  skillService = defaultSkillService,
  learningResourceService = defaultLearningService,
} = {}) => ({
  listSkills: async (req, res, next) => {
    try {
      const result = await skillService.listSkills({
        q: req.query?.q,
        category: req.query?.category,
        includeInactive: req.query?.includeInactive !== 'false',
        page: req.query?.page,
        limit: req.query?.limit,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  createSkill: async (req, res, next) => {
    try {
      const skill = await skillService.createSkill({
        name: req.body?.name,
        category: req.body?.category,
        aliases: req.body?.aliases,
        actorUserId: req.user._id,
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, skill });
    } catch (error) {
      next(error);
    }
  },

  updateSkill: async (req, res, next) => {
    try {
      const skill = await skillService.updateSkill({
        skillId: req.params.skillId,
        payload: req.body || {},
        actorUserId: req.user._id,
        ipAddress: req.ip,
      });
      res.status(200).json({ success: true, skill });
    } catch (error) {
      next(error);
    }
  },

  listSkillRequests: async (req, res, next) => {
    try {
      const result = await skillService.adminListSkillRequests({
        status: req.query?.status,
        page: req.query?.page,
        limit: req.query?.limit,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  reviewSkillRequest: async (req, res, next) => {
    try {
      const result = await skillService.adminReviewSkillRequest({
        requestId: req.params.requestId,
        decision: req.body?.decision,
        mappedSkillId: req.body?.mappedSkillId,
        category: req.body?.category,
        reviewNote: req.body?.reviewNote,
        adminUserId: req.user._id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  listLearningResources: async (req, res, next) => {
    try {
      const result = await learningResourceService.adminListResources({
        isActive: req.query?.isActive,
        skill: req.query?.skill,
        resourceType: req.query?.resourceType,
        difficulty: req.query?.difficulty,
        page: req.query?.page,
        limit: req.query?.limit,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  createLearningResource: async (req, res, next) => {
    try {
      const resource = await learningResourceService.adminCreateResource({
        payload: req.body || {},
        adminUserId: req.user._id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(201).json({ success: true, resource });
    } catch (error) {
      next(error);
    }
  },

  updateLearningResource: async (req, res, next) => {
    try {
      const resource = await learningResourceService.adminUpdateResource({
        resourceId: req.params.resourceId,
        payload: req.body || {},
        adminUserId: req.user._id,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({ success: true, resource });
    } catch (error) {
      next(error);
    }
  },
});

export const adminPhase9Controller = createAdminPhase9Controller();
