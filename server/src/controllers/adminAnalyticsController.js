import { adminAnalyticsService as defaultAnalyticsService } from '../services/adminAnalyticsService.js';

export const createAdminAnalyticsController = ({
  analyticsService = defaultAnalyticsService,
} = {}) => ({
  getOverview: async (req, res, next) => {
    try {
      const overview = await analyticsService.getOverviewAnalytics(req.query || {});
      res.status(200).json({ success: true, overview });
    } catch (error) {
      next(error);
    }
  },

  getUserStats: async (req, res, next) => {
    try {
      const stats = await analyticsService.getUserStatistics(req.query || {});
      res.status(200).json({ success: true, stats });
    } catch (error) {
      next(error);
    }
  },

  getCompanyStats: async (req, res, next) => {
    try {
      const stats = await analyticsService.getCompanyStatistics(req.query || {});
      res.status(200).json({ success: true, stats });
    } catch (error) {
      next(error);
    }
  },

  getJobStats: async (req, res, next) => {
    try {
      const stats = await analyticsService.getJobStatistics(req.query || {});
      res.status(200).json({ success: true, stats });
    } catch (error) {
      next(error);
    }
  },

  getApplicationStats: async (req, res, next) => {
    try {
      const stats = await analyticsService.getApplicationStatistics(req.query || {});
      res.status(200).json({ success: true, stats });
    } catch (error) {
      next(error);
    }
  },

  getInterviewStats: async (req, res, next) => {
    try {
      const stats = await analyticsService.getInterviewStatistics(req.query || {});
      res.status(200).json({ success: true, stats });
    } catch (error) {
      next(error);
    }
  },

  getTrends: async (req, res, next) => {
    try {
      const trends = await analyticsService.getTrendAnalytics(req.query || {});
      res.status(200).json({ success: true, trends });
    } catch (error) {
      next(error);
    }
  },

  getGovernanceActivity: async (req, res, next) => {
    try {
      const activity = await analyticsService.getGovernanceActivity({
        limit: req.query?.limit,
      });
      res.status(200).json({ success: true, activity });
    } catch (error) {
      next(error);
    }
  },
});

export const adminAnalyticsController = createAdminAnalyticsController();
