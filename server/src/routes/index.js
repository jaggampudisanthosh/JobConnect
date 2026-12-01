import { Router } from 'express';
import adminRoutes from './adminRoutes.js';
import applicationRoutes from './applicationRoutes.js';
import authRoutes from './authRoutes.js';
import candidateRoutes from './candidateRoutes.js';
import companyRoutes from './companyRoutes.js';
import healthRoutes from './healthRoutes.js';
import mediaRoutes from './mediaRoutes.js';
import notificationRoutes from './notificationRoutes.js';
import publicJobRoutes from './publicJobRoutes.js';
import skillRoutes from './skillRoutes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/candidate', candidateRoutes);
router.use('/companies', companyRoutes);
router.use('/admin', adminRoutes);
router.use('/jobs', publicJobRoutes);
router.use('/applications', applicationRoutes);
router.use('/media', mediaRoutes);
router.use('/skills', skillRoutes);
router.use('/notifications', notificationRoutes);

export default router;
