import { Router } from 'express';
import { authController } from '../controllers/authController.js';
import { authenticate, requireVerifiedEmail } from '../middleware/authMiddleware.js';
import {
  loginLimiter,
  passwordResetLimiter,
  registerLimiter,
  verificationLimiter,
} from '../middleware/rateLimiters.js';

const router = Router();

router.get('/csrf-token', authController.getCsrfToken);

router.post('/register/candidate', registerLimiter, authController.registerCandidate);
router.post('/register/recruiter', registerLimiter, authController.registerRecruiter);
router.post('/verify-email', verificationLimiter, authController.verifyEmail);
router.post('/resend-verification', verificationLimiter, authController.resendVerification);

router.post('/login', loginLimiter, authController.login);
router.post('/refresh', authController.refresh);
router.post('/logout', authController.logout);

router.post('/forgot-password', passwordResetLimiter, authController.forgotPassword);
router.post('/reset-password', passwordResetLimiter, authController.resetPassword);

router.get('/me', authenticate, requireVerifiedEmail, authController.getMe);

export default router;
