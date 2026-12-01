import { env } from '../config/env.js';
import { logSecurityEvent } from '../services/securityEventService.js';
import { AppError } from '../utils/AppError.js';
import { hashToken, timingSafeEqualHex } from '../utils/cryptoTokens.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const createCsrfProtection = ({ logEvent = logSecurityEvent } = {}) =>
  async (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }

    const cookieHash = req.cookies?.[env.csrfCookieName];
    const headerToken = req.get('X-CSRF-Token');

    if (!cookieHash || !headerToken) {
      void logEvent({
        eventType: 'csrf_failure',
        severity: 'medium',
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        route: req.originalUrl,
        details: { reason: 'missing_csrf_token_or_cookie' },
      });
      next(new AppError('Invalid or missing CSRF token.', 403, 'CSRF_INVALID'));
      return;
    }

    const headerHash = hashToken(headerToken);
    if (!timingSafeEqualHex(headerHash, cookieHash)) {
      void logEvent({
        eventType: 'csrf_failure',
        severity: 'high',
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        route: req.originalUrl,
        details: { reason: 'csrf_token_mismatch' },
      });
      next(new AppError('Invalid CSRF token.', 403, 'CSRF_INVALID'));
      return;
    }

    next();
  };

export const csrfProtection = createCsrfProtection();
