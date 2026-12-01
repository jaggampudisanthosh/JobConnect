import { Router } from 'express';
import mongoose from 'mongoose';
import { publicJobController as defaultPublicJobController } from '../controllers/publicJobController.js';
import { AppError } from '../utils/AppError.js';

const validateObjectId = (paramName, code = 'INVALID_ID', msg) => (req, _res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params[paramName])) {
    next(new AppError(msg || `Invalid ${paramName} format.`, 400, code));
    return;
  }
  next();
};

export const createPublicJobRoutes = ({ controller = defaultPublicJobController } = {}) => {
  const router = Router();
  router.get('/', controller.listPublicJobs);
  router.get(
    '/companies/:companyId/logo',
    validateObjectId('companyId', 'COMPANY_NOT_FOUND', 'Company not found.'),
    controller.getVerifiedCompanyLogo,
  );
  router.get('/:jobId', validateObjectId('jobId', 'JOB_NOT_FOUND', 'Job not found.'), controller.getPublicJobById);
  return router;
};

export default createPublicJobRoutes();
