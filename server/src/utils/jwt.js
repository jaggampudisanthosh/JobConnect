import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from './AppError.js';

const requireSecret = (secret, label) => {
  if (!secret) {
    throw new AppError(`${label} is not configured.`, 500, 'AUTH_CONFIG_ERROR');
  }
  return secret;
};

export const signAccessToken = (
  { userId, role, sessionId },
  { secret = env.jwtAccessSecret, expiresIn = env.accessTokenExpiresIn } = {},
) =>
  jwt.sign(
    { sub: String(userId), role, sid: String(sessionId), type: 'access' },
    requireSecret(secret, 'JWT_ACCESS_SECRET'),
    { expiresIn },
  );

export const signRefreshToken = (
  { userId, role, familyId, sessionId, jti },
  { secret = env.jwtRefreshSecret, expiresIn = env.refreshTokenExpiresIn } = {},
) =>
  jwt.sign(
    {
      sub: String(userId),
      role,
      fid: String(familyId),
      sid: String(sessionId),
      jti: String(jti),
      type: 'refresh',
    },
    requireSecret(secret, 'JWT_REFRESH_SECRET'),
    { expiresIn },
  );

const verifyToken = (token, secret, label, expectedType) => {
  const resolvedSecret = requireSecret(secret, label);
  try {
    const payload = jwt.verify(token, resolvedSecret);
    if (payload.type !== expectedType) {
      throw new AppError('Invalid token type.', 401, 'INVALID_TOKEN');
    }
    return payload;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error.name === 'TokenExpiredError') {
      throw new AppError('Authentication token expired.', 401, 'TOKEN_EXPIRED');
    }
    throw new AppError('Invalid authentication token.', 401, 'INVALID_TOKEN');
  }
};

export const verifyAccessToken = (token, { secret = env.jwtAccessSecret } = {}) =>
  verifyToken(token, secret, 'JWT_ACCESS_SECRET', 'access');

export const verifyRefreshToken = (token, { secret = env.jwtRefreshSecret } = {}) =>
  verifyToken(token, secret, 'JWT_REFRESH_SECRET', 'refresh');
