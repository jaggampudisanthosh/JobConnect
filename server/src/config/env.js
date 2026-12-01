import 'dotenv/config';
import { parseDurationToMs } from '../utils/cryptoTokens.js';

const parseOrigins = (rawOrigins, fallbackUrl) => {
  const source = rawOrigins || fallbackUrl;
  return source
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

const toPositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const parseBoolean = (value, fallback) => {
  if (value === undefined || value === '') return fallback;
  return String(value).toLowerCase() === 'true';
};

const isProduction = process.env.NODE_ENV === 'production';
const frontendUrl =
  process.env.FRONTEND_URL?.trim() || process.env.CLIENT_URL?.trim() || 'http://localhost:5173';
const accessTokenExpiresIn = process.env.ACCESS_TOKEN_EXPIRES_IN?.trim() || '15m';
const refreshTokenExpiresIn = process.env.REFRESH_TOKEN_EXPIRES_IN?.trim() || '7d';
const emailVerificationTokenExpiry =
  process.env.EMAIL_VERIFICATION_TOKEN_EXPIRY?.trim() || '24h';
const passwordResetTokenExpiry = process.env.PASSWORD_RESET_TOKEN_EXPIRY?.trim() || '1h';

export const env = Object.freeze({
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction,
  port: toPositiveInt(process.env.PORT, 5000),
  frontendUrl,
  clientUrl: frontendUrl,
  allowedOrigins: parseOrigins(process.env.ALLOWED_ORIGINS, frontendUrl),
  rateLimitWindowMs: toPositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  rateLimitMax: toPositiveInt(process.env.RATE_LIMIT_MAX, 100),
  mongodbUri: process.env.MONGODB_URI?.trim() || '',
  mongodbDbName: process.env.MONGODB_DB_NAME?.trim() || 'jobconnect',
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET?.trim() || '',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET?.trim() || '',
  accessTokenExpiresIn,
  accessTokenMaxAgeMs: parseDurationToMs(accessTokenExpiresIn, 15 * 60 * 1000),
  refreshTokenExpiresIn,
  refreshTokenMaxAgeMs: parseDurationToMs(refreshTokenExpiresIn, 7 * 24 * 60 * 60 * 1000),
  cookieDomain: process.env.COOKIE_DOMAIN?.trim() || undefined,
  cookieSameSite: process.env.COOKIE_SAME_SITE?.trim().toLowerCase() || (isProduction ? 'none' : 'lax'),
  cookieSecure: parseBoolean(process.env.COOKIE_SECURE, isProduction),
  accessCookieName: process.env.ACCESS_COOKIE_NAME?.trim() || 'jc_access_token',
  refreshCookieName: process.env.REFRESH_COOKIE_NAME?.trim() || 'jc_refresh_token',
  csrfCookieName: process.env.CSRF_COOKIE_NAME?.trim() || 'jc_csrf_token',
  emailVerificationTokenExpiry,
  emailVerificationExpiryMs: parseDurationToMs(emailVerificationTokenExpiry, 24 * 60 * 60 * 1000),
  passwordResetTokenExpiry,
  passwordResetExpiryMs: parseDurationToMs(passwordResetTokenExpiry, 60 * 60 * 1000),
  resendApiKey: process.env.RESEND_API_KEY?.trim() || '',
  emailFrom: process.env.EMAIL_FROM?.trim() || 'JobConnect <no-reply@jobconnect.local>',
  adminName: process.env.ADMIN_NAME?.trim() || 'Platform Admin',
  adminEmail: process.env.ADMIN_EMAIL?.trim() || '',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() || '',
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY?.trim() || '',
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET?.trim() || '',
  cloudinaryUploadFolder: process.env.CLOUDINARY_UPLOAD_FOLDER?.trim() || 'jobconnect',
  mediaSignedUrlTtlSeconds: toPositiveInt(process.env.MEDIA_SIGNED_URL_TTL_SECONDS, 60),
  enableBackgroundScheduler: parseBoolean(process.env.ENABLE_BACKGROUND_SCHEDULER, true),
  schedulerIntervalMs: toPositiveInt(process.env.SCHEDULER_INTERVAL_MS, 60 * 1000),
});

export const validateProductionEnv = (config = env) => {
  const issues = [];
  if (!config.mongodbUri || !/^mongodb(\+srv)?:\/\/.+/.test(config.mongodbUri)) {
    issues.push('MONGODB_URI (valid mongodb:// or mongodb+srv:// connection string)');
  }
  if (!config.mongodbDbName) {
    issues.push('MONGODB_DB_NAME');
  }
  if (!config.jwtAccessSecret || config.jwtAccessSecret.length < 32) {
    issues.push('JWT_ACCESS_SECRET (minimum 32 characters)');
  }
  if (!config.jwtRefreshSecret || config.jwtRefreshSecret.length < 32) {
    issues.push('JWT_REFRESH_SECRET (minimum 32 characters)');
  }
  if (
    config.jwtAccessSecret &&
    config.jwtRefreshSecret &&
    config.jwtAccessSecret === config.jwtRefreshSecret
  ) {
    issues.push('JWT_REFRESH_SECRET must be distinct from JWT_ACCESS_SECRET');
  }
  if (!config.frontendUrl || !/^https?:\/\/.+/.test(config.frontendUrl)) {
    issues.push('FRONTEND_URL (valid http/https origin)');
  }
  if (!Array.isArray(config.allowedOrigins) || config.allowedOrigins.length === 0) {
    issues.push('ALLOWED_ORIGINS');
  }

  if (issues.length > 0) {
    throw new Error(
      `Invalid production environment configuration. Fix/set: ${issues.join(', ')}.`,
    );
  }
  return true;
};

export const validateDatabaseEnv = ({
  uri = env.mongodbUri,
  dbName = env.mongodbDbName,
} = {}) => {
  if (!uri) {
    throw new Error('MONGODB_URI environment variable is missing.');
  }
  if (!/^mongodb(\+srv)?:\/\/.+/.test(uri)) {
    throw new Error('MONGODB_URI must start with mongodb:// or mongodb+srv://.');
  }
  if (!dbName) {
    throw new Error('MONGODB_DB_NAME environment variable is missing.');
  }
  return { uri, dbName };
};
