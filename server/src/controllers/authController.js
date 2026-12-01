import { env } from '../config/env.js';
import { authService as defaultAuthService, sanitizeUser } from '../services/authService.js';
import { sessionService as defaultSessionService } from '../services/sessionService.js';
import { clearAuthCookies, setAuthCookies, setCsrfCookie } from '../utils/cookies.js';
import { generateSecureToken, hashToken } from '../utils/cryptoTokens.js';

export const createAuthController = ({
  authService = defaultAuthService,
  sessionService = defaultSessionService,
} = {}) => {
  const getCsrfToken = (_req, res) => {
    const rawCsrfToken = generateSecureToken(32);
    setCsrfCookie(res, hashToken(rawCsrfToken));
    res.status(200).json({
      success: true,
      csrfToken: rawCsrfToken,
    });
  };

  const registerCandidate = async (req, res, next) => {
    try {
      const result = await authService.registerCandidate(req.body || {});
      res.status(201).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  };

  const registerRecruiter = async (req, res, next) => {
    try {
      const result = await authService.registerRecruiter(req.body || {});
      res.status(201).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  };

  const verifyEmail = async (req, res, next) => {
    try {
      const result = await authService.verifyEmail(req.body || {});
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  };

  const resendVerification = async (req, res, next) => {
    try {
      const result = await authService.resendVerification(req.body || {});
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  };

  const login = async (req, res, next) => {
    try {
      const result = await authService.login({
        ...(req.body || {}),
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      setAuthCookies(res, {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      });
      res.status(200).json({
        success: true,
        user: result.user,
      });
    } catch (error) {
      next(error);
    }
  };

  const refresh = async (req, res, next) => {
    try {
      const rawRefreshToken = req.cookies?.[env.refreshCookieName];
      const result = await sessionService.rotateRefreshSession({
        rawRefreshToken,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      setAuthCookies(res, {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      });
      res.status(200).json({
        success: true,
        user: sanitizeUser(result.user),
      });
    } catch (error) {
      clearAuthCookies(res);
      next(error);
    }
  };

  const logout = async (req, res, next) => {
    try {
      const rawRefreshToken = req.cookies?.[env.refreshCookieName];
      const result = await authService.logout({ rawRefreshToken });
      clearAuthCookies(res);
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      clearAuthCookies(res);
      next(error);
    }
  };

  const forgotPassword = async (req, res, next) => {
    try {
      const result = await authService.forgotPassword(req.body || {});
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  };

  const resetPassword = async (req, res, next) => {
    try {
      const result = await authService.resetPassword(req.body || {});
      clearAuthCookies(res);
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  };

  const getMe = async (req, res, next) => {
    try {
      const user = await authService.getCurrentUser(req.user._id);
      res.status(200).json({
        success: true,
        user,
      });
    } catch (error) {
      next(error);
    }
  };

  return {
    getCsrfToken,
    registerCandidate,
    registerRecruiter,
    verifyEmail,
    resendVerification,
    login,
    refresh,
    logout,
    forgotPassword,
    resetPassword,
    getMe,
  };
};

export const authController = createAuthController();
