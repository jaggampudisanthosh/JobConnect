import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { AuthSession } from '../models/AuthSession.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { generateSecureToken, hashToken } from '../utils/cryptoTokens.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/jwt.js';
import { logSecurityEvent } from './securityEventService.js';

export const createSessionService = ({
  SessionModel = AuthSession,
  UserModel = User,
  logEvent = logSecurityEvent,
} = {}) => {
  const createSession = async ({
    user,
    familyId = generateSecureToken(16),
    ipAddress,
    userAgent,
    dbSession,
  }) => {
    const sessionId = new mongoose.Types.ObjectId();
    const jti = generateSecureToken(16);

    const refreshToken = signRefreshToken({
      userId: user._id,
      role: user.role,
      familyId,
      sessionId,
      jti,
    });
    const accessToken = signAccessToken({
      userId: user._id,
      role: user.role,
      sessionId,
    });

    const tokenHash = hashToken(refreshToken);
    const expiresAt = new Date(Date.now() + env.refreshTokenMaxAgeMs);

    const docPayload = {
      _id: sessionId,
      userId: user._id,
      tokenHash,
      familyId,
      ipAddress,
      userAgent,
      expiresAt,
    };

    const [created] = await SessionModel.create([docPayload], dbSession ? { session: dbSession } : {});

    return {
      session: created,
      accessToken,
      refreshToken,
    };
  };

  const revokeFamily = async (familyId, reason, ipAddress, userAgent, userId) => {
    await SessionModel.updateMany(
      { familyId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date(), revokedReason: reason } },
    );
    if (reason === 'reuse_detected') {
      await logEvent({
        eventType: 'refresh_token_reuse',
        severity: 'high',
        userId,
        ipAddress,
        userAgent,
        details: { familyId },
      });
    }
  };

  const rotateRefreshSession = async ({ rawRefreshToken, ipAddress, userAgent }) => {
    if (!rawRefreshToken) {
      throw new AppError('Refresh token is missing.', 401, 'REFRESH_TOKEN_MISSING');
    }

    const payload = verifyRefreshToken(rawRefreshToken);
    const incomingHash = hashToken(rawRefreshToken);

    const existingSession = await SessionModel.findOne({ tokenHash: incomingHash });

    if (!existingSession) {
      if (payload.fid) {
        await revokeFamily(payload.fid, 'reuse_detected', ipAddress, userAgent, payload.sub);
      }
      throw new AppError('Refresh token is invalid or reused.', 401, 'REFRESH_TOKEN_REUSE_DETECTED');
    }

    if (existingSession.revokedAt) {
      await revokeFamily(
        existingSession.familyId,
        'reuse_detected',
        ipAddress,
        userAgent,
        existingSession.userId,
      );
      throw new AppError(
        'Refresh token reuse detected. All sessions in this family have been revoked.',
        401,
        'REFRESH_TOKEN_REUSE_DETECTED',
      );
    }

    if (existingSession.expiresAt <= new Date()) {
      existingSession.revokedAt = new Date();
      existingSession.revokedReason = 'rotated';
      await existingSession.save();
      throw new AppError('Refresh token expired.', 401, 'REFRESH_TOKEN_EXPIRED');
    }

    const user = await UserModel.findById(existingSession.userId).select(
      'name email role accountStatus isEmailVerified',
    );
    if (!user) {
      throw new AppError('User account not found.', 401, 'UNAUTHORIZED');
    }
    if (user.accountStatus === 'suspended') {
      await revokeFamily(existingSession.familyId, 'account_suspended', ipAddress, userAgent, user._id);
      throw new AppError('Your account has been suspended.', 403, 'ACCOUNT_SUSPENDED');
    }
    if (!user.isEmailVerified) {
      throw new AppError('Email verification required.', 403, 'EMAIL_NOT_VERIFIED');
    }

    const nextTokens = await createSession({
      user,
      familyId: existingSession.familyId,
      ipAddress,
      userAgent,
    });

    existingSession.revokedAt = new Date();
    existingSession.revokedReason = 'rotated';
    existingSession.replacedBySessionId = nextTokens.session._id;
    await existingSession.save();

    return {
      user,
      accessToken: nextTokens.accessToken,
      refreshToken: nextTokens.refreshToken,
      session: nextTokens.session,
    };
  };

  const revokeSessionByRefreshToken = async (rawRefreshToken, reason = 'logout') => {
    if (!rawRefreshToken) return;
    const tokenHash = hashToken(rawRefreshToken);
    await SessionModel.updateOne(
      { tokenHash, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date(), revokedReason: reason } },
    );
  };

  const revokeAllUserSessions = async (userId, reason = 'password_changed') => {
    await SessionModel.updateMany(
      { userId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date(), revokedReason: reason } },
    );
    await logEvent({
      eventType: 'session_revoked',
      severity: 'medium',
      userId,
      details: { reason },
    });
  };

  return {
    createSession,
    rotateRefreshSession,
    revokeSessionByRefreshToken,
    revokeAllUserSessions,
  };
};

export const sessionService = createSessionService();
