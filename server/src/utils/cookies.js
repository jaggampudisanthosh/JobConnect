import { env } from '../config/env.js';

const buildCookieOptions = ({ maxAge, path = '/' } = {}) => ({
  httpOnly: true,
  secure: env.cookieSecure,
  sameSite: env.cookieSameSite,
  path,
  ...(env.cookieDomain ? { domain: env.cookieDomain } : {}),
  ...(maxAge !== undefined ? { maxAge } : {}),
});

export const setAuthCookies = (res, { accessToken, refreshToken }) => {
  res.cookie(
    env.accessCookieName,
    accessToken,
    buildCookieOptions({ maxAge: env.accessTokenMaxAgeMs, path: '/' }),
  );
  res.cookie(
    env.refreshCookieName,
    refreshToken,
    buildCookieOptions({ maxAge: env.refreshTokenMaxAgeMs, path: '/api/auth' }),
  );
};

export const clearAuthCookies = (res) => {
  res.clearCookie(env.accessCookieName, buildCookieOptions({ path: '/' }));
  res.clearCookie(env.refreshCookieName, buildCookieOptions({ path: '/api/auth' }));
};

export const setCsrfCookie = (res, csrfTokenHash) => {
  res.cookie(
    env.csrfCookieName,
    csrfTokenHash,
    buildCookieOptions({ maxAge: 24 * 60 * 60 * 1000, path: '/' }),
  );
};
