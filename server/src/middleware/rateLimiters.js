import rateLimit from 'express-rate-limit';
import { logSecurityEvent } from '../services/securityEventService.js';

export const createAuthRateLimiter = ({
  windowMs,
  max,
  message = 'Too many authentication attempts. Please try again later.',
  endpointName = 'auth',
} = {}) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      void logSecurityEvent({
        eventType: 'rate_limit_exceeded',
        severity: 'medium',
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        route: req.originalUrl,
        details: { endpointName },
      });
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message,
        },
      });
    },
  });

export const loginLimiter = createAuthRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  endpointName: 'login',
  message: 'Too many login attempts. Please try again after 15 minutes.',
});

export const registerLimiter = createAuthRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  endpointName: 'register',
  message: 'Too many registration attempts. Please try again later.',
});

export const verificationLimiter = createAuthRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  endpointName: 'email_verification',
  message: 'Too many verification requests. Please wait before trying again.',
});

export const passwordResetLimiter = createAuthRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  endpointName: 'password_reset',
  message: 'Too many password reset requests. Please try again later.',
});

export const invitationLimiter = createAuthRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 20,
  endpointName: 'company_invitation',
  message: 'Too many invitation requests. Please try again later.',
});

export const verificationSubmissionLimiter = createAuthRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  endpointName: 'company_verification_submit',
  message: 'Too many verification submission attempts. Please try again later.',
});

export const mediaUploadLimiter = createAuthRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  endpointName: 'media_upload',
  message: 'Too many file upload attempts. Please wait a few minutes and try again.',
});

export const mediaDownloadLimiter = createAuthRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 120,
  endpointName: 'media_download',
  message: 'Too many document access requests. Please slow down.',
});
