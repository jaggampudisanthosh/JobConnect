import { companyService as defaultCompanyService } from '../services/companyService.js';
import { publicJobService as defaultPublicJobService } from '../services/publicJobService.js';
import { sendBinaryAsset } from '../utils/binaryResponse.js';

export const createPublicJobController = ({
  publicJobService = defaultPublicJobService,
  companyService = defaultCompanyService,
} = {}) => ({
  listPublicJobs: async (req, res, next) => {
    try {
      const result = await publicJobService.searchPublicJobs(req.query || {});
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  getPublicJobById: async (req, res, next) => {
    try {
      const job = await publicJobService.getPublicJobById(req.params.jobId);
      res.status(200).json({ success: true, job });
    } catch (error) {
      next(error);
    }
  },

  getVerifiedCompanyLogo: async (req, res, next) => {
    try {
      const fileData = await companyService.getCompanyLogoFile({
        companyId: req.params.companyId,
        mode: 'public',
      });
      sendBinaryAsset(res, { ...fileData, inline: true });
    } catch (error) {
      next(error);
    }
  },
});

export const publicJobController = createPublicJobController();
