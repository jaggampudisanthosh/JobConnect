import { savedSearchService as defaultSavedSearchService } from '../services/savedSearchService.js';

export const createSavedSearchController = ({
  savedSearchService = defaultSavedSearchService,
} = {}) => ({
  listMySavedSearches: async (req, res, next) => {
    try {
      const result = await savedSearchService.listMySavedSearches(req.user._id);
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  createSavedSearch: async (req, res, next) => {
    try {
      const savedSearch = await savedSearchService.createSavedSearch({
        candidateId: req.user._id,
        payload: req.body || {},
      });
      res.status(201).json({ success: true, savedSearch });
    } catch (error) {
      next(error);
    }
  },

  updateSavedSearch: async (req, res, next) => {
    try {
      const savedSearch = await savedSearchService.updateSavedSearch({
        candidateId: req.user._id,
        searchId: req.params.searchId,
        payload: req.body || {},
      });
      res.status(200).json({ success: true, savedSearch });
    } catch (error) {
      next(error);
    }
  },

  deleteSavedSearch: async (req, res, next) => {
    try {
      const result = await savedSearchService.deleteSavedSearch({
        candidateId: req.user._id,
        searchId: req.params.searchId,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },
});

export const savedSearchController = createSavedSearchController();
