import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { AuthSession } from '../models/AuthSession.js';
import { CompanyMembership } from '../models/CompanyMembership.js';
import { COMPANY_MEMBER_ROLES } from '../models/shared/constants.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { verifyAccessToken } from '../utils/jwt.js';

export const createAuthMiddlewares = ({
  UserModel = User,
  SessionModel = AuthSession,
  MembershipModel = CompanyMembership,
} = {}) => {
  const authenticate = async (req, _res, next) => {
    try {
      const token = req.cookies?.[env.accessCookieName];
      if (!token) {
        throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
      }

      const payload = verifyAccessToken(token);

      const [user, session] = await Promise.all([
        UserModel.findById(payload.sub).select(
          'name email role accountStatus isEmailVerified notificationPreferences',
        ),
        SessionModel.findById(payload.sid).select('userId revokedAt expiresAt'),
      ]);

      if (!user) {
        throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
      }

      if (
        !session ||
        String(session.userId) !== String(user._id) ||
        session.revokedAt ||
        session.expiresAt <= new Date()
      ) {
        throw new AppError('Session is invalid or has been revoked.', 401, 'SESSION_REVOKED');
      }

      if (user.accountStatus === 'suspended') {
        throw new AppError('Your account has been suspended.', 403, 'ACCOUNT_SUSPENDED');
      }

      req.user = user;
      req.auth = {
        userId: String(user._id),
        role: user.role,
        sessionId: String(session._id),
      };
      next();
    } catch (error) {
      next(error);
    }
  };

  const requireVerifiedEmail = (req, _res, next) => {
    if (!req.user?.isEmailVerified) {
      next(
        new AppError(
          'Email verification is required before accessing this feature.',
          403,
          'EMAIL_NOT_VERIFIED',
        ),
      );
      return;
    }
    next();
  };

  const authorizeRoles = (...allowedRoles) => (req, _res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      next(new AppError('You do not have permission to perform this action.', 403, 'FORBIDDEN'));
      return;
    }
    next();
  };

  const requireCompanyMembership = ({
    allowedRoles = COMPANY_MEMBER_ROLES,
    companyIdParam = 'companyId',
  } = {}) => async (req, _res, next) => {
    try {
      if (!req.user) {
        throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
      }

      const companyId =
        req.params?.[companyIdParam] ||
        req.body?.[companyIdParam] ||
        req.query?.[companyIdParam];

      if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
        throw new AppError('Valid company ID is required.', 400, 'INVALID_COMPANY_ID');
      }

      const membership = await MembershipModel.findOne({
        companyId,
        userId: req.user._id,
        status: 'active',
      });

      if (!membership || !allowedRoles.includes(membership.role)) {
        throw new AppError(
          'You do not have company membership permission for this resource.',
          403,
          'COMPANY_FORBIDDEN',
        );
      }

      req.companyMembership = membership;
      next();
    } catch (error) {
      next(error);
    }
  };

  return {
    authenticate,
    requireVerifiedEmail,
    authorizeRoles,
    requireCompanyMembership,
  };
};

export const {
  authenticate,
  requireVerifiedEmail,
  authorizeRoles,
  requireCompanyMembership,
} = createAuthMiddlewares();
