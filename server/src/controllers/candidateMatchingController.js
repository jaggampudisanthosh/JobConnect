import { learningResourceService as defaultLearningService } from '../services/learningResourceService.js';
import { recommendationService as defaultRecommendationService } from '../services/recommendationService.js';
import { skillGapService as defaultSkillGapService } from '../services/skillGapService.js';

export const createCandidateMatchingController = ({
  recommendationService = defaultRecommendationService,
  skillGapService = defaultSkillGapService,
  learningResourceService = defaultLearningService,
} = {}) => ({
  getJobMatch: async (req, res, next) => {
    try {
      const result = await recommendationService.getJobMatchForCandidate({
        candidateId: req.user._id,
        jobId: req.params.jobId,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  getRecommendations: async (req, res, next) => {
    try {
      const result = await recommendationService.getRecommendations({
        candidateId: req.user._id,
        minScore: req.query?.minScore,
        limit: req.query?.limit,
        refresh: req.query?.refresh === 'true',
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  refreshRecommendations: async (req, res, next) => {
    try {
      const result = await recommendationService.getRecommendations({
        candidateId: req.user._id,
        minScore: req.body?.minScore ?? req.query?.minScore,
        limit: req.body?.limit ?? req.query?.limit,
        refresh: true,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  dismissRecommendation: async (req, res, next) => {
    try {
      const result = await recommendationService.dismissRecommendation({
        candidateId: req.user._id,
        jobId: req.params.jobId,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  getSkillGaps: async (req, res, next) => {
    try {
      const result = await skillGapService.analyzeSkillGaps({
        candidateId: req.user._id,
        jobId: req.query?.jobId,
        q: req.query?.q,
        jobType: req.query?.jobType,
        workMode: req.query?.workMode,
        limit: req.query?.limit,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  listLearningCatalog: async (req, res, next) => {
    try {
      const result = await learningResourceService.listCandidateCatalog({
        candidateId: req.user._id,
        skill: req.query?.skill,
        resourceType: req.query?.resourceType,
        difficulty: req.query?.difficulty,
        recommendedOnly: req.query?.recommendedOnly === 'true',
        page: req.query?.page,
        limit: req.query?.limit,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  listMyLearningItems: async (req, res, next) => {
    try {
      const result = await learningResourceService.listMyLearningItems({
        candidateId: req.user._id,
        status: req.query?.status,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  saveLearningItem: async (req, res, next) => {
    try {
      const item = await learningResourceService.saveLearningItem({
        candidateId: req.user._id,
        resourceId: req.body?.resourceId,
        targetSkillName: req.body?.targetSkillName,
        notes: req.body?.notes,
      });
      res.status(201).json({ success: true, item });
    } catch (error) {
      next(error);
    }
  },

  updateLearningItem: async (req, res, next) => {
    try {
      const item = await learningResourceService.updateLearningItem({
        candidateId: req.user._id,
        itemId: req.params.itemId,
        status: req.body?.status,
        progressPercent: req.body?.progressPercent,
        notes: req.body?.notes,
      });
      res.status(200).json({ success: true, item });
    } catch (error) {
      next(error);
    }
  },

  removeLearningItem: async (req, res, next) => {
    try {
      const result = await learningResourceService.removeLearningItem({
        candidateId: req.user._id,
        itemId: req.params.itemId,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },
});

export const candidateMatchingController = createCandidateMatchingController();
