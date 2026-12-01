import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Router } from 'express';
import mongoose from 'mongoose';

// Configure test JWT secrets before importing app modules
process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_chars_minimum_ok';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_chars_minimum_ok';
process.env.ACCESS_TOKEN_EXPIRES_IN = '15m';
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d';

const { createApp } = await import('../src/app.js');
const { createAuthController } = await import('../src/controllers/authController.js');
const { createAuthMiddlewares } = await import('../src/middleware/authMiddleware.js');
const { createAuthRateLimiter } = await import('../src/middleware/rateLimiters.js');
const { createAuthService } = await import('../src/services/authService.js');
const { createSessionService } = await import('../src/services/sessionService.js');
const { seedAdmin } = await import('../scripts/seedAdmin.js');
const { signAccessToken, verifyAccessToken } = await import('../src/utils/jwt.js');
const { formatCookieHeader, InMemoryModel, parseCookies } = await import(
  './helpers/inMemoryStore.js'
);

const buildTestServer = () => {
  const UserModel = new InMemoryModel();
  const CandidateProfileModel = new InMemoryModel();
  const CompanyModel = new InMemoryModel();
  const MembershipModel = new InMemoryModel();
  const SessionModel = new InMemoryModel();
  const SecurityEventModel = new InMemoryModel();

  const sentEmails = [];
  const mockEmailService = {
    async sendVerificationEmail({ user, verificationToken }) {
      sentEmails.push({ type: 'verify', to: user.email, token: verificationToken });
      return { sent: true };
    },
    async sendPasswordResetEmail({ user, resetToken }) {
      sentEmails.push({ type: 'reset', to: user.email, token: resetToken });
      return { sent: true };
    },
  };

  const logEvent = async (payload) => SecurityEventModel.create(payload);

  const sessionService = createSessionService({
    SessionModel,
    UserModel,
    logEvent,
  });

  const authService = createAuthService({
    UserModel,
    CandidateProfileModel,
    CompanyModel,
    MembershipModel,
    emailService: mockEmailService,
    sessionService,
    logEvent,
    withTransaction: async (fn) => fn(null),
  });

  const authController = createAuthController({ authService, sessionService });
  const {
    authenticate,
    requireVerifiedEmail,
    authorizeRoles,
    requireCompanyMembership,
  } = createAuthMiddlewares({ UserModel, SessionModel, MembershipModel });

  const strictTestLimiter = createAuthRateLimiter({
    windowMs: 60_000,
    max: 3,
    endpointName: 'test_limit',
  });

  const apiRouter = Router();
  const authRouter = Router();
  authRouter.get('/csrf-token', authController.getCsrfToken);
  authRouter.post('/register/candidate', authController.registerCandidate);
  authRouter.post('/register/recruiter', authController.registerRecruiter);
  authRouter.post('/verify-email', authController.verifyEmail);
  authRouter.post('/resend-verification', authController.resendVerification);
  authRouter.post('/login', authController.login);
  authRouter.post('/refresh', authController.refresh);
  authRouter.post('/logout', authController.logout);
  authRouter.post('/forgot-password', authController.forgotPassword);
  authRouter.post('/reset-password', authController.resetPassword);
  authRouter.get('/me', authenticate, requireVerifiedEmail, authController.getMe);
  authRouter.post('/rate-limited-probe', strictTestLimiter, (_req, res) =>
    res.status(200).json({ ok: true }),
  );
  apiRouter.use('/auth', authRouter);

  // RBAC & company membership test endpoints
  apiRouter.get(
    '/rbac/candidate-only',
    authenticate,
    requireVerifiedEmail,
    authorizeRoles('candidate'),
    (_req, res) => res.json({ ok: true }),
  );
  apiRouter.get(
    '/rbac/recruiter-only',
    authenticate,
    requireVerifiedEmail,
    authorizeRoles('recruiter'),
    (_req, res) => res.json({ ok: true }),
  );
  apiRouter.get(
    '/rbac/admin-only',
    authenticate,
    requireVerifiedEmail,
    authorizeRoles('admin'),
    (_req, res) => res.json({ ok: true }),
  );
  apiRouter.get(
    '/rbac/companies/:companyId/manage',
    authenticate,
    requireVerifiedEmail,
    authorizeRoles('recruiter'),
    requireCompanyMembership({ allowedRoles: ['owner', 'company_admin'] }),
    (req, res) => res.json({ ok: true, memberRole: req.companyMembership.role }),
  );

  const app = createApp({ customApiRouter: apiRouter, enableGlobalLimiter: false });
  return {
    app,
    stores: {
      UserModel,
      CandidateProfileModel,
      CompanyModel,
      MembershipModel,
      SessionModel,
      SecurityEventModel,
    },
    sentEmails,
    logEvent,
  };
};

describe('Phase 4 Authentication, Security & Admin Seeding Suite (In-Memory & Mocked Email)', () => {
  let server;
  let baseUrl;
  let ctx;

  before(async () => {
    ctx = buildTestServer();
    server = await new Promise((resolve) => {
      const s = ctx.app.listen(0, '127.0.0.1', () => resolve(s));
    });
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  });

  after(() => {
    server?.closeAllConnections?.();
    server?.close();
  });

  const getCsrfSession = async () => {
    const res = await fetch(`${baseUrl}/auth/csrf-token`);
    const data = await res.json();
    const cookies = parseCookies(res.headers.getSetCookie());
    return { csrfToken: data.csrfToken, cookies };
  };

  const postJson = async (path, body, { cookies = {}, csrfToken } = {}) => {
    const headers = { 'Content-Type': 'application/json' };
    if (Object.keys(cookies).length) headers.Cookie = formatCookieHeader(cookies);
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const nextCookies = parseCookies(res.headers.getSetCookie());
    return { status: res.status, data: await res.json(), cookies: { ...cookies, ...nextCookies } };
  };

  it('1-3. Candidate & Recruiter registration + duplicate email rejection + no passwordHash leak', async () => {
    const { csrfToken, cookies } = await getCsrfSession();

    const candRes = await postJson(
      '/auth/register/candidate',
      { name: 'Alice Candidate', email: 'alice@example.com', experienceLevel: 'fresher', password: 'Password1' },
      { cookies, csrfToken },
    );
    assert.equal(candRes.status, 201);
    assert.equal(candRes.data.user.role, 'candidate');
    assert.equal(candRes.data.user.isEmailVerified, false);
    assert.equal('passwordHash' in candRes.data.user, false);
    assert.equal(ctx.stores.CandidateProfileModel.docs.length, 1);

    const recRes = await postJson(
      '/auth/register/recruiter',
      {
        name: 'Bob Recruiter',
        email: 'bob@acme.com',
        companyName: 'Acme Labs',
        companyWebsite: 'https://acme.com',
        password: 'Password1',
      },
      { cookies, csrfToken },
    );
    assert.equal(recRes.status, 201);
    assert.equal(recRes.data.user.role, 'recruiter');
    assert.equal(ctx.stores.CompanyModel.docs[0].verificationStatus, 'pending');
    assert.equal(ctx.stores.MembershipModel.docs[0].role, 'owner');

    const dupRes = await postJson(
      '/auth/register/candidate',
      { name: 'Dup User', email: 'ALICE@example.com', password: 'Password1' },
      { cookies, csrfToken },
    );
    assert.equal(dupRes.status, 409);
  });

  it('4-7. Unverified restrictions, email verification success, reused/expired token rejection, and login success/failure', async () => {
    const { csrfToken, cookies } = await getCsrfSession();

    // Unverified login blocked
    const unverifiedLogin = await postJson(
      '/auth/login',
      { email: 'alice@example.com', password: 'Password1' },
      { cookies, csrfToken },
    );
    assert.equal(unverifiedLogin.status, 403);
    assert.equal(unverifiedLogin.data.error.code, 'EMAIL_NOT_VERIFIED');

    // Wrong password returns generic error
    const badLogin = await postJson(
      '/auth/login',
      { email: 'alice@example.com', password: 'WrongPassword1' },
      { cookies, csrfToken },
    );
    assert.equal(badLogin.status, 401);
    assert.equal(badLogin.data.error.message, 'Invalid email or password.');

    // Verify Alice email
    const aliceVerify = ctx.sentEmails.find((e) => e.type === 'verify' && e.to === 'alice@example.com');
    assert.ok(aliceVerify?.token);
    const verifyRes = await postJson('/auth/verify-email', { token: aliceVerify.token }, { cookies, csrfToken });
    assert.equal(verifyRes.status, 200);

    // Reused verification token rejected
    const reusedRes = await postJson('/auth/verify-email', { token: aliceVerify.token }, { cookies, csrfToken });
    assert.equal(reusedRes.status, 400);

    // Expired verification token rejected (Bob)
    const bobUser = await ctx.stores.UserModel.findOne({ email: 'bob@acme.com' });
    bobUser.emailVerificationExpiresAt = new Date(Date.now() - 60_000);
    await bobUser.save();
    const bobVerify = ctx.sentEmails.find((e) => e.type === 'verify' && e.to === 'bob@acme.com');
    const expiredRes = await postJson('/auth/verify-email', { token: bobVerify.token }, { cookies, csrfToken });
    assert.equal(expiredRes.status, 400);

    // Resend verification for Bob & verify
    const resendRes = await postJson('/auth/resend-verification', { email: 'bob@acme.com' }, { cookies, csrfToken });
    assert.equal(resendRes.status, 200);
    const freshBobVerify = [...ctx.sentEmails]
      .reverse()
      .find((e) => e.type === 'verify' && e.to === 'bob@acme.com');
    const bobVerifyOk = await postJson('/auth/verify-email', { token: freshBobVerify.token }, { cookies, csrfToken });
    assert.equal(bobVerifyOk.status, 200);

    // Login Alice succeeds & sets HttpOnly cookies
    const loginRes = await postJson(
      '/auth/login',
      { email: 'alice@example.com', password: 'Password1' },
      { cookies, csrfToken },
    );
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.cookies.jc_access_token);
    assert.ok(loginRes.cookies.jc_refresh_token);

    // /api/auth/me works with cookie
    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: formatCookieHeader(loginRes.cookies) },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.user.email, 'alice@example.com');
  });

  it('8-11. Access token expiration, refresh rotation, reuse detection, and logout invalidation', async () => {
    const expiredToken = signAccessToken(
      { userId: new mongoose.Types.ObjectId(), role: 'candidate', sessionId: new mongoose.Types.ObjectId() },
      { expiresIn: '1ms' },
    );
    await new Promise((r) => setTimeout(r, 20));
    assert.throws(() => verifyAccessToken(expiredToken), /expired/);

    const { csrfToken, cookies: initCookies } = await getCsrfSession();
    const loginRes = await postJson(
      '/auth/login',
      { email: 'alice@example.com', password: 'Password1' },
      { cookies: initCookies, csrfToken },
    );
    const oldRefreshCookie = loginRes.cookies.jc_refresh_token;

    // Rotate refresh token
    const refreshRes = await postJson('/auth/refresh', {}, { cookies: loginRes.cookies, csrfToken });
    assert.equal(refreshRes.status, 200);
    assert.notEqual(refreshRes.cookies.jc_refresh_token, oldRefreshCookie);

    // Reuse of old refresh token triggers family revocation & SecurityEvent
    const reuseRes = await postJson(
      '/auth/refresh',
      {},
      { cookies: { ...loginRes.cookies, jc_refresh_token: oldRefreshCookie }, csrfToken },
    );
    assert.equal(reuseRes.status, 401);
    assert.equal(reuseRes.data.error.code, 'REFRESH_TOKEN_REUSE_DETECTED');
    assert.ok(
      ctx.stores.SecurityEventModel.docs.some((e) => e.eventType === 'refresh_token_reuse'),
    );

    // New login then logout invalidates session
    const login2 = await postJson(
      '/auth/login',
      { email: 'alice@example.com', password: 'Password1' },
      { cookies: initCookies, csrfToken },
    );
    const logoutRes = await postJson('/auth/logout', {}, { cookies: login2.cookies, csrfToken });
    assert.equal(logoutRes.status, 200);

    // Access token from logged-out session is rejected on /api/auth/me
    const meAfterLogout = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: formatCookieHeader(login2.cookies) },
    });
    assert.equal(meAfterLogout.status, 401);
  });

  it('12-13. Password reset success, token reuse failure, and old session invalidation', async () => {
    const { csrfToken, cookies: initCookies } = await getCsrfSession();
    const loginBefore = await postJson(
      '/auth/login',
      { email: 'alice@example.com', password: 'Password1' },
      { cookies: initCookies, csrfToken },
    );
    assert.equal(loginBefore.status, 200);

    const forgotRes = await postJson(
      '/auth/forgot-password',
      { email: 'alice@example.com' },
      { cookies: initCookies, csrfToken },
    );
    assert.equal(forgotRes.status, 200);
    const resetMail = [...ctx.sentEmails].reverse().find((e) => e.type === 'reset');
    assert.ok(resetMail?.token);

    const resetRes = await postJson(
      '/auth/reset-password',
      { token: resetMail.token, newPassword: 'NewPassword2' },
      { cookies: initCookies, csrfToken },
    );
    assert.equal(resetRes.status, 200);

    // Old session invalidated
    const meWithOldCookie = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: formatCookieHeader(loginBefore.cookies) },
    });
    assert.equal(meWithOldCookie.status, 401);

    // Reusing reset token fails
    const reuseReset = await postJson(
      '/auth/reset-password',
      { token: resetMail.token, newPassword: 'NewPassword3' },
      { cookies: initCookies, csrfToken },
    );
    assert.equal(reuseReset.status, 400);

    // Old password fails, new password succeeds
    const oldPassLogin = await postJson(
      '/auth/login',
      { email: 'alice@example.com', password: 'Password1' },
      { cookies: initCookies, csrfToken },
    );
    assert.equal(oldPassLogin.status, 401);

    const newPassLogin = await postJson(
      '/auth/login',
      { email: 'alice@example.com', password: 'NewPassword2' },
      { cookies: initCookies, csrfToken },
    );
    assert.equal(newPassLogin.status, 200);
  });

  it('14-15. Role-based access control & company membership permission enforcement', async () => {
    const { csrfToken, cookies: initCookies } = await getCsrfSession();

    const aliceLogin = await postJson(
      '/auth/login',
      { email: 'alice@example.com', password: 'NewPassword2' },
      { cookies: initCookies, csrfToken },
    );
    const bobLogin = await postJson(
      '/auth/login',
      { email: 'bob@acme.com', password: 'Password1' },
      { cookies: initCookies, csrfToken },
    );

    // Candidate cannot access recruiter or admin routes
    const candOnRec = await fetch(`${baseUrl}/rbac/recruiter-only`, {
      headers: { Cookie: formatCookieHeader(aliceLogin.cookies) },
    });
    assert.equal(candOnRec.status, 403);
    const candOnAdmin = await fetch(`${baseUrl}/rbac/admin-only`, {
      headers: { Cookie: formatCookieHeader(aliceLogin.cookies) },
    });
    assert.equal(candOnAdmin.status, 403);

    // Recruiter (owner) accesses own company, but NOT another company
    const bobCompanyId = String(ctx.stores.CompanyModel.docs[0]._id);
    const otherCompanyId = String(new mongoose.Types.ObjectId());

    const ownCompanyRes = await fetch(`${baseUrl}/rbac/companies/${bobCompanyId}/manage`, {
      headers: { Cookie: formatCookieHeader(bobLogin.cookies) },
    });
    assert.equal(ownCompanyRes.status, 200);
    const ownBody = await ownCompanyRes.json();
    assert.equal(ownBody.memberRole, 'owner');

    const foreignCompanyRes = await fetch(`${baseUrl}/rbac/companies/${otherCompanyId}/manage`, {
      headers: { Cookie: formatCookieHeader(bobLogin.cookies) },
    });
    assert.equal(foreignCompanyRes.status, 403);

    // Register a second recruiter who is 'recruiter' role (not owner/company_admin) in Bob's company -> denied owner/company_admin route
    const secondRec = await ctx.stores.UserModel.create({
      name: 'Carl Recruiter',
      email: 'carl@acme.com',
      passwordHash: ctx.stores.UserModel.docs.find((u) => u.email === 'bob@acme.com').passwordHash,
      role: 'recruiter',
      accountStatus: 'active',
      isEmailVerified: true,
    });
    await ctx.stores.MembershipModel.create({
      companyId: ctx.stores.CompanyModel.docs[0]._id,
      userId: secondRec._id,
      role: 'recruiter',
      status: 'active',
    });
    const carlLogin = await postJson(
      '/auth/login',
      { email: 'carl@acme.com', password: 'Password1' },
      { cookies: initCookies, csrfToken },
    );
    const carlManageRes = await fetch(`${baseUrl}/rbac/companies/${bobCompanyId}/manage`, {
      headers: { Cookie: formatCookieHeader(carlLogin.cookies) },
    });
    assert.equal(carlManageRes.status, 403);
  });

  it('16-18. CSRF rejection, rate limiting, and Admin seed duplicate prevention', async () => {
    // 16. CSRF rejection when token missing
    const noCsrfRes = await postJson('/auth/login', { email: 'alice@example.com', password: 'NewPassword2' });
    assert.equal(noCsrfRes.status, 403);
    assert.equal(noCsrfRes.data.error.code, 'CSRF_INVALID');

    // 17. Rate limiting
    const { csrfToken, cookies } = await getCsrfSession();
    for (let i = 0; i < 3; i += 1) {
      const ok = await postJson('/auth/rate-limited-probe', {}, { cookies, csrfToken });
      assert.equal(ok.status, 200);
    }
    const limited = await postJson('/auth/rate-limited-probe', {}, { cookies, csrfToken });
    assert.equal(limited.status, 429);
    assert.equal(limited.data.error.code, 'RATE_LIMIT_EXCEEDED');

    // 18. Admin seed & duplicate prevention
    const seeded = await seedAdmin({
      name: 'Chief Admin',
      email: 'admin@jobconnect.local',
      password: 'AdminPassword123',
      UserModel: ctx.stores.UserModel,
      logEvent: ctx.logEvent,
    });
    assert.equal(seeded.role, 'admin');

    await assert.rejects(
      () =>
        seedAdmin({
          name: 'Second Admin',
          email: 'admin2@jobconnect.local',
          password: 'AdminPassword123',
          UserModel: ctx.stores.UserModel,
          logEvent: ctx.logEvent,
        }),
      /already exists/,
    );

    server.close();
  });
});
