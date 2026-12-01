import { env } from '../config/env.js';
import { CandidateProfile } from '../models/CandidateProfile.js';
import { Company } from '../models/Company.js';
import { CompanyMembership } from '../models/CompanyMembership.js';
import { EMAIL_REGEX, isValidHttpUrl } from '../models/shared/constants.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { generateSecureToken, hashToken } from '../utils/cryptoTokens.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { runWithOptionalTransaction } from '../utils/transactions.js';
import { emailService as defaultEmailService } from './emailService.js';
import { logSecurityEvent as defaultLogEvent } from './securityEventService.js';
import { sessionService as defaultSessionService } from './sessionService.js';

const slugifyCompanyName = (name) => {
  const base = String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  const suffix = generateSecureToken(3);
  return `${base || 'company'}-${suffix}`;
};

export const sanitizeUser = (userDoc) => ({
  id: String(userDoc._id),
  name: userDoc.name,
  email: userDoc.email,
  role: userDoc.role,
  accountStatus: userDoc.accountStatus,
  isEmailVerified: Boolean(userDoc.isEmailVerified),
  notificationPreferences: {
    inAppEnabled: userDoc.notificationPreferences?.inAppEnabled !== false,
    emailEnabled: userDoc.notificationPreferences?.emailEnabled !== false,
    jobAlertsEmailEnabled: userDoc.notificationPreferences?.jobAlertsEmailEnabled !== false,
  },
});

export const createAuthService = ({
  UserModel = User,
  CandidateProfileModel = CandidateProfile,
  CompanyModel = Company,
  MembershipModel = CompanyMembership,
  emailService = defaultEmailService,
  sessionService = defaultSessionService,
  logEvent = defaultLogEvent,
  withTransaction = runWithOptionalTransaction,
} = {}) => {
  const validateRegistrationEmail = (email) => {
    const normalized = String(email || '').trim().toLowerCase();
    if (!EMAIL_REGEX.test(normalized)) {
      throw new AppError('Please provide a valid email address.', 400, 'INVALID_EMAIL');
    }
    return normalized;
  };

  const registerCandidate = async ({ name, email, experienceLevel, password }) => {
    const cleanName = String(name || '').trim();
    if (cleanName.length < 2) {
      throw new AppError('Full name must be at least 2 characters.', 400, 'VALIDATION_ERROR');
    }
    const cleanEmail = validateRegistrationEmail(email);

    const existing = await UserModel.findOne({ email: cleanEmail });
    if (existing) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    const passwordHash = await hashPassword(password);
    const rawVerificationToken = generateSecureToken(32);
    const tokenHash = hashToken(rawVerificationToken);
    const expiresAt = new Date(Date.now() + env.emailVerificationExpiryMs);

    const createdUser = await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};
      const [user] = await UserModel.create(
        [
          {
            name: cleanName,
            email: cleanEmail,
            passwordHash,
            role: 'candidate',
            accountStatus: 'active',
            isEmailVerified: false,
            emailVerificationTokenHash: tokenHash,
            emailVerificationExpiresAt: expiresAt,
          },
        ],
        opts,
      );

      await CandidateProfileModel.create(
        [
          {
            userId: user._id,
            totalExperienceYears: experienceLevel === 'experienced' ? 1 : 0,
          },
        ],
        opts,
      );

      return user;
    });

    void emailService
      .sendVerificationEmail({ user: createdUser, verificationToken: rawVerificationToken })
      .catch(() => {});

    return {
      user: sanitizeUser(createdUser),
      message: 'Registration successful. Please check your email to verify your account.',
    };
  };

  const registerRecruiter = async ({
    name,
    email,
    companyName,
    companyWebsite,
    password,
  }) => {
    const cleanName = String(name || '').trim();
    const cleanCompanyName = String(companyName || '').trim();
    const cleanWebsite = String(companyWebsite || '').trim();

    if (cleanName.length < 2) {
      throw new AppError('Full name must be at least 2 characters.', 400, 'VALIDATION_ERROR');
    }
    if (cleanCompanyName.length < 2) {
      throw new AppError('Company name must be at least 2 characters.', 400, 'VALIDATION_ERROR');
    }
    if (cleanWebsite && !isValidHttpUrl(cleanWebsite)) {
      throw new AppError('Company website must be a valid http/https URL.', 400, 'VALIDATION_ERROR');
    }

    const cleanEmail = validateRegistrationEmail(email);

    const existing = await UserModel.findOne({ email: cleanEmail });
    if (existing) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    const passwordHash = await hashPassword(password);
    const rawVerificationToken = generateSecureToken(32);
    const tokenHash = hashToken(rawVerificationToken);
    const expiresAt = new Date(Date.now() + env.emailVerificationExpiryMs);

    const createdUser = await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};
      const [user] = await UserModel.create(
        [
          {
            name: cleanName,
            email: cleanEmail,
            passwordHash,
            role: 'recruiter',
            accountStatus: 'active',
            isEmailVerified: false,
            emailVerificationTokenHash: tokenHash,
            emailVerificationExpiresAt: expiresAt,
          },
        ],
        opts,
      );

      const [company] = await CompanyModel.create(
        [
          {
            ownerId: user._id,
            name: cleanCompanyName,
            slug: slugifyCompanyName(cleanCompanyName),
            industry: 'Pending Setup',
            location: 'Pending Setup',
            website: cleanWebsite || undefined,
            description: 'Company profile awaiting recruiter completion.',
            verificationStatus: 'pending',
          },
        ],
        opts,
      );

      await MembershipModel.create(
        [
          {
            companyId: company._id,
            userId: user._id,
            role: 'owner',
            status: 'active',
          },
        ],
        opts,
      );

      return user;
    });

    void emailService
      .sendVerificationEmail({ user: createdUser, verificationToken: rawVerificationToken })
      .catch(() => {});

    return {
      user: sanitizeUser(createdUser),
      message:
        'Recruiter account created. Verify your email to sign in; company verification remains pending Admin review.',
    };
  };

  const verifyEmail = async ({ token }) => {
    const rawToken = String(token || '').trim();
    if (!rawToken) {
      throw new AppError('Verification token is required.', 400, 'INVALID_OR_EXPIRED_TOKEN');
    }

    const tokenHash = hashToken(rawToken);
    const user = await UserModel.findOne({
      emailVerificationTokenHash: tokenHash,
      emailVerificationExpiresAt: { $gt: new Date() },
    });

    if (!user) {
      throw new AppError(
        'Email verification link is invalid or has expired.',
        400,
        'INVALID_OR_EXPIRED_TOKEN',
      );
    }

    user.isEmailVerified = true;
    user.emailVerificationTokenHash = undefined;
    user.emailVerificationExpiresAt = undefined;
    await user.save();

    return {
      verified: true,
      message: 'Email verified successfully. You can now sign in.',
    };
  };

  const resendVerification = async ({ email }) => {
    const cleanEmail = validateRegistrationEmail(email);
    const user = await UserModel.findOne({ email: cleanEmail });

    if (user && !user.isEmailVerified && user.accountStatus === 'active') {
      const rawToken = generateSecureToken(32);
      user.emailVerificationTokenHash = hashToken(rawToken);
      user.emailVerificationExpiresAt = new Date(Date.now() + env.emailVerificationExpiryMs);
      await user.save();

      void emailService
        .sendVerificationEmail({ user, verificationToken: rawToken })
        .catch(() => {});
    }

    return {
      message:
        'If an unverified account exists for this email, a fresh verification link has been sent.',
    };
  };

  const login = async ({ email, password, ipAddress, userAgent }) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      throw new AppError('Email and password are required.', 400, 'VALIDATION_ERROR');
    }

    const user = await UserModel.findOne({ email: cleanEmail }).select('+passwordHash');
    const validCredentials = user ? await verifyPassword(password, user.passwordHash) : false;

    if (!user || !validCredentials) {
      void logEvent({
        eventType: 'login_failed',
        severity: 'low',
        userId: user?._id,
        ipAddress,
        userAgent,
        details: { userFound: Boolean(user) },
      });
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    if (user.accountStatus === 'suspended') {
      void logEvent({
        eventType: 'suspended_login_attempt',
        severity: 'medium',
        userId: user._id,
        ipAddress,
        userAgent,
      });
      throw new AppError('Your account has been suspended.', 403, 'ACCOUNT_SUSPENDED');
    }

    if (!user.isEmailVerified) {
      throw new AppError(
        'Please verify your email address before signing in.',
        403,
        'EMAIL_NOT_VERIFIED',
      );
    }

    user.lastLoginAt = new Date();
    await user.save();

    const { accessToken, refreshToken } = await sessionService.createSession({
      user,
      ipAddress,
      userAgent,
    });

    return {
      user: sanitizeUser(user),
      accessToken,
      refreshToken,
    };
  };

  const logout = async ({ rawRefreshToken }) => {
    await sessionService.revokeSessionByRefreshToken(rawRefreshToken, 'logout');
    return { message: 'Logged out successfully.' };
  };

  const forgotPassword = async ({ email }) => {
    const cleanEmail = validateRegistrationEmail(email);
    const user = await UserModel.findOne({ email: cleanEmail });

    if (user && user.accountStatus === 'active') {
      const rawResetToken = generateSecureToken(32);
      user.passwordResetTokenHash = hashToken(rawResetToken);
      user.passwordResetExpiresAt = new Date(Date.now() + env.passwordResetExpiryMs);
      await user.save();

      void emailService
        .sendPasswordResetEmail({ user, resetToken: rawResetToken })
        .catch(() => {});
    }

    return {
      message:
        'If an account exists for this email address, password reset instructions have been sent.',
    };
  };

  const resetPassword = async ({ token, newPassword }) => {
    const rawToken = String(token || '').trim();
    if (!rawToken) {
      throw new AppError('Password reset token is required.', 400, 'INVALID_OR_EXPIRED_TOKEN');
    }

    const newPasswordHash = await hashPassword(newPassword);
    const tokenHash = hashToken(rawToken);

    const user = await UserModel.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
    });

    if (!user) {
      throw new AppError(
        'Password reset link is invalid or has expired.',
        400,
        'INVALID_OR_EXPIRED_TOKEN',
      );
    }

    user.passwordHash = newPasswordHash;
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;
    await user.save();

    await sessionService.revokeAllUserSessions(user._id, 'password_changed');
    void logEvent({
      eventType: 'password_reset',
      severity: 'medium',
      userId: user._id,
      details: { reason: 'password_reset_completed' },
    });

    return {
      message: 'Password reset successful. Please sign in with your new password.',
    };
  };

  const getCurrentUser = async (userId) => {
    const user = await UserModel.findById(userId).select(
      'name email role accountStatus isEmailVerified',
    );
    if (!user) {
      throw new AppError('User account not found.', 404, 'NOT_FOUND');
    }

    const profile = sanitizeUser(user);
    if (user.role === 'recruiter') {
      const memberships = await MembershipModel.find({
        userId: user._id,
        status: 'active',
      })
        .select('companyId role')
        .lean();
      profile.companyMemberships = memberships.map((m) => ({
        companyId: String(m.companyId),
        role: m.role,
      }));
    }
    return profile;
  };

  return {
    registerCandidate,
    registerRecruiter,
    verifyEmail,
    resendVerification,
    login,
    logout,
    forgotPassword,
    resetPassword,
    getCurrentUser,
  };
};

export const authService = createAuthService();
