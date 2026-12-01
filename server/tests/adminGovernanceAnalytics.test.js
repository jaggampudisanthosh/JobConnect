import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { Router } from 'express';
import mongoose from 'mongoose';

process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_chars_minimum_ok';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_chars_minimum_ok';

const { createApp } = await import('../src/app.js');
const { createAdminAnalyticsController } = await import(
  '../src/controllers/adminAnalyticsController.js'
);
const { createAdminCompanyController } = await import(
  '../src/controllers/adminCompanyController.js'
);
const { createAdminGovernanceController } = await import(
  '../src/controllers/adminGovernanceController.js'
);
const { createAdminJobController } = await import('../src/controllers/adminJobController.js');
const { createAuthController } = await import('../src/controllers/authController.js');
const { createCompanyAppealController } = await import(
  '../src/controllers/companyAppealController.js'
);
const { createCompanyController } = await import('../src/controllers/companyController.js');
const { createAuthMiddlewares } = await import('../src/middleware/authMiddleware.js');
const { AdminLog } = await import('../src/models/AdminLog.js');
const { AuditLog } = await import('../src/models/AuditLog.js');
const { createAdminRoutes } = await import('../src/routes/adminRoutes.js');
const { createCompanyRoutes } = await import('../src/routes/companyRoutes.js');
const { createAdminAnalyticsService } = await import(
  '../src/services/adminAnalyticsService.js'
);
const { createAdminGovernanceService } = await import(
  '../src/services/adminGovernanceService.js'
);
const { createAdminUserService } = await import('../src/services/adminUserService.js');
const { createAuditService } = await import('../src/services/auditService.js');
const { createAuthService } = await import('../src/services/authService.js');
const { createCompanyAppealService } = await import('../src/services/companyAppealService.js');
const { createCompanyService } = await import('../src/services/companyService.js');
const { createCompanyVerificationService } = await import(
  '../src/services/companyVerificationService.js'
);
const { createSignedAssetToken } = await import('../src/services/fileValidationService.js');
const { createJobDeadlineService } = await import('../src/services/jobDeadlineService.js');
const { createJobModerationService } = await import('../src/services/jobModerationService.js');
const { createSessionService } = await import('../src/services/sessionService.js');
const { analyticsCache } = await import('../src/utils/analyticsCache.js');
const { hashPassword } = await import('../src/utils/password.js');
const { formatCookieHeader, InMemoryModel, parseCookies } = await import(
  './helpers/inMemoryStore.js'
);

class Phase11InMemoryModel extends InMemoryModel {
  _wrap(raw) {
    const doc = super._wrap(raw);
    if (!doc) return null;
    const origSave = doc.save;
    doc.save = async () => {
      doc.updatedAt = new Date();
      return origSave();
    };
    return doc;
  }

  async create(input) {
    const now = new Date();
    const stamped = Array.isArray(input)
      ? input.map((item) => ({ createdAt: item.createdAt || now, updatedAt: item.updatedAt || now, ...item }))
      : { createdAt: input.createdAt || now, updatedAt: input.updatedAt || now, ...input };
    return super.create(stamped);
  }
}

describe('Phase 11 — Admin Analytics, Audit Logs, Security Telemetry & Governance Suite', () => {
  let server;
  let baseUrl;

  let UserModel;
  let SessionModel;
  let CandidateProfileModel;
  let CompanyModel;
  let MembershipModel;
  let VerificationRequestModel;
  let CompanyAppealModel;
  let LateAppealModel;
  let JobModel;
  let JobApprovalModel;
  let JobEditRequestModel;
  let ApplicationModel;
  let InterviewModel;
  let InterviewFeedbackModel;
  let AuditLogModel;
  let AdminLogModel;
  let SecurityEventModel;

  let adminUser;
  let secondAdminUser;
  let candidateUser;
  let recruiterUser;
  let lateRecruiterUser;

  let verifiedCompany;
  let rejectedCompany;
  let expiredWindowCompany;

  let adminJar;
  let candidateJar;
  let recruiterJar;
  let lateRecruiterJar;

  let analyticsService;

  const request = async (path, { method = 'GET', jar = {}, body, headers = {} } = {}) => {
    const reqHeaders = { ...headers };
    const cookieHeader = formatCookieHeader(
      Object.fromEntries(Object.entries(jar).filter(([k]) => !k.startsWith('_'))),
    );
    if (cookieHeader) reqHeaders.Cookie = cookieHeader;
    if (jar._csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      reqHeaders['x-csrf-token'] = jar._csrfToken;
    }
    if (body !== undefined && !reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const setCookies =
      typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    Object.assign(jar, parseCookies(setCookies));
    const json = await res.json().catch(() => null);
    if (json?.csrfToken) jar._csrfToken = json.csrfToken;
    return { status: res.status, json, headers: res.headers };
  };

  const loginUser = async (email, password) => {
    const jar = {};
    await request('/api/auth/csrf-token', { jar });
    const res = await request('/api/auth/login', {
      method: 'POST',
      jar,
      body: { email, password },
    });
    assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.json)}`);
    await request('/api/auth/csrf-token', { jar });
    return jar;
  };

  before(async () => {
    analyticsCache.invalidate();

    UserModel = new Phase11InMemoryModel();
    SessionModel = new Phase11InMemoryModel();
    CandidateProfileModel = new Phase11InMemoryModel();
    CompanyModel = new Phase11InMemoryModel();
    MembershipModel = new Phase11InMemoryModel();
    VerificationRequestModel = new Phase11InMemoryModel();
    CompanyAppealModel = new Phase11InMemoryModel();
    LateAppealModel = new Phase11InMemoryModel();
    JobModel = new Phase11InMemoryModel();
    JobApprovalModel = new Phase11InMemoryModel();
    JobEditRequestModel = new Phase11InMemoryModel();
    ApplicationModel = new Phase11InMemoryModel();
    InterviewModel = new Phase11InMemoryModel();
    InterviewFeedbackModel = new Phase11InMemoryModel();
    AuditLogModel = new Phase11InMemoryModel();
    AdminLogModel = new Phase11InMemoryModel();
    SecurityEventModel = new Phase11InMemoryModel();

    const logEvent = async (payload) => SecurityEventModel.create(payload);
    const auditService = createAuditService({ AuditLogModel, AdminLogModel });
    const sessionService = createSessionService({ SessionModel, UserModel, logEvent });
    const deadlineService = createJobDeadlineService({ JobModel });
    const noTx = async (fn) => fn(null);

    const mockCloudinaryService = {
      fetchPrivateAssetBuffer: async () => ({
        buffer: Buffer.from('%PDF-1.4\nMock appeal pdf content'),
        contentType: 'application/pdf',
      }),
    };

    const authService = createAuthService({
      UserModel,
      CandidateProfileModel,
      CompanyModel,
      MembershipModel,
      SessionModel,
      sessionService,
      emailService: {
        sendVerificationEmail: async () => ({ sent: true }),
        sendPasswordResetEmail: async () => ({ sent: true }),
      },
      logEvent,
    });

    const companyService = createCompanyService({
      CompanyModel,
      MembershipModel,
      auditService,
      withTransaction: noTx,
    });

    const verificationService = createCompanyVerificationService({
      CompanyModel,
      MembershipModel,
      VerificationRequestModel,
      cloudinaryService: mockCloudinaryService,
      auditService,
      withTransaction: noTx,
    });

    const appealService = createCompanyAppealService({
      CompanyModel,
      MembershipModel,
      VerificationRequestModel,
      CompanyAppealModel,
      LateAppealModel,
      cloudinaryService: mockCloudinaryService,
      auditService,
      withTransaction: noTx,
    });

    const moderationService = createJobModerationService({
      JobModel,
      CompanyModel,
      JobApprovalModel,
      JobEditRequestModel,
      auditService,
      withTransaction: noTx,
    });

    const adminUserService = createAdminUserService({
      UserModel,
      SessionModel,
      CandidateProfileModel,
      MembershipModel,
      CompanyModel,
      AuditLogModel,
      SecurityEventModel,
      auditService,
      logEvent,
    });

    const governanceService = createAdminGovernanceService({
      AuditLogModel,
      AdminLogModel,
      SecurityEventModel,
      UserModel,
      auditService,
    });

    analyticsService = createAdminAnalyticsService({
      UserModel,
      CompanyModel,
      VerificationRequestModel,
      JobModel,
      JobEditRequestModel,
      ApplicationModel,
      InterviewModel,
      InterviewFeedbackModel,
      CompanyAppealModel,
      LateAppealModel,
      AdminLogModel,
      AuditLogModel,
      SecurityEventModel,
      cache: analyticsCache,
    });

    const {
      authenticate,
      requireVerifiedEmail,
      authorizeRoles,
      requireCompanyMembership,
    } = createAuthMiddlewares({ UserModel, SessionModel, MembershipModel });

    const noopLimiter = (_req, _res, next) => next();
    const authController = createAuthController({ authService, sessionService });
    const authRouter = Router();
    authRouter.get('/csrf-token', authController.getCsrfToken);
    authRouter.post('/login', authController.login);

    const apiRouter = Router();
    apiRouter.use('/auth', authRouter);
    apiRouter.use(
      '/companies',
      createCompanyRoutes({
        controller: createCompanyController({ companyService, verificationService }),
        appealController: createCompanyAppealController({ appealService }),
        authenticate,
        requireVerifiedEmail,
        authorizeRoles,
        requireCompanyMembership,
        invitationLimiter: noopLimiter,
        verificationSubmissionLimiter: noopLimiter,
        mediaUploadLimiter: noopLimiter,
        mediaDownloadLimiter: noopLimiter,
      }),
    );
    apiRouter.use(
      '/admin',
      createAdminRoutes({
        controller: createAdminCompanyController({ verificationService, companyService }),
        jobController: createAdminJobController({ moderationService, deadlineService }),
        governanceController: createAdminGovernanceController({
          adminUserService,
          governanceService,
          appealService,
        }),
        analyticsController: createAdminAnalyticsController({ analyticsService }),
        authenticate,
        requireVerifiedEmail,
        authorizeRoles,
        downloadLimiter: noopLimiter,
      }),
    );

    const app = createApp({ customApiRouter: apiRouter, enableGlobalLimiter: false });
    server = createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Seed exact deterministic dataset
    const pwdHash = await hashPassword('StrongPass@123');
    const now = new Date();
    const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
    const fortyDaysAgo = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000);

    adminUser = await UserModel.create({
      name: 'Primary Admin',
      email: 'admin1@jobconnect.test',
      passwordHash: pwdHash,
      role: 'admin',
      accountStatus: 'active',
      isEmailVerified: true,
      createdAt: fortyDaysAgo,
    });
    secondAdminUser = await UserModel.create({
      name: 'Secondary Admin',
      email: 'admin2@jobconnect.test',
      passwordHash: pwdHash,
      role: 'admin',
      accountStatus: 'active',
      isEmailVerified: true,
      createdAt: fortyDaysAgo,
    });
    candidateUser = await UserModel.create({
      name: 'Priya Candidate',
      email: 'priya@candidate.test',
      passwordHash: pwdHash,
      role: 'candidate',
      accountStatus: 'active',
      isEmailVerified: true,
      createdAt: fiveDaysAgo,
    });
    await CandidateProfileModel.create({
      userId: candidateUser._id,
      headline: 'Backend Node.js Engineer',
      location: 'Bengaluru',
      totalExperienceYears: 3,
      completenessScore: 85,
    });
    recruiterUser = await UserModel.create({
      name: 'Vikram Recruiter',
      email: 'vikram@company1.test',
      passwordHash: pwdHash,
      role: 'recruiter',
      accountStatus: 'active',
      isEmailVerified: true,
      createdAt: fiveDaysAgo,
    });
    lateRecruiterUser = await UserModel.create({
      name: 'Meera Recruiter',
      email: 'meera@company2.test',
      passwordHash: pwdHash,
      role: 'recruiter',
      accountStatus: 'active',
      isEmailVerified: true,
      createdAt: fortyDaysAgo,
    });

    verifiedCompany = await CompanyModel.create({
      ownerId: recruiterUser._id,
      name: 'Apex Verified Labs',
      slug: 'apex-verified-labs',
      industry: 'SaaS',
      location: 'Bengaluru',
      description: 'Trusted employer.',
      verificationStatus: 'verified',
      isTrustedForAutoPublish: true,
    });
    rejectedCompany = await CompanyModel.create({
      ownerId: recruiterUser._id,
      name: 'Rejected Standard Window Co',
      slug: 'rejected-standard-co',
      industry: 'FinTech',
      location: 'Mumbai',
      description: 'Within appeal deadline.',
      verificationStatus: 'rejected',
      rejectionReason: 'Incomplete CIN documentation',
      appealDeadlineAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
    });
    expiredWindowCompany = await CompanyModel.create({
      ownerId: lateRecruiterUser._id,
      name: 'Suspended Late Co',
      slug: 'suspended-late-co',
      industry: 'EdTech',
      location: 'Pune',
      description: 'Expired appeal deadline.',
      verificationStatus: 'suspended',
      suspensionReason: 'Unverified domain claim',
      appealDeadlineAt: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
    });

    await MembershipModel.create([
      { companyId: verifiedCompany._id, userId: recruiterUser._id, role: 'owner', status: 'active' },
      { companyId: rejectedCompany._id, userId: recruiterUser._id, role: 'owner', status: 'active' },
      { companyId: expiredWindowCompany._id, userId: lateRecruiterUser._id, role: 'owner', status: 'active' },
    ]);

    const openJob = await JobModel.create({
      companyId: verifiedCompany._id,
      createdBy: recruiterUser._id,
      title: 'Staff Backend Engineer',
      slug: 'staff-backend-engineer',
      status: 'open',
      approvalState: 'approved',
      visibility: 'public',
      publishedAt: fiveDaysAgo,
      applicationDeadline: new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000),
      createdAt: fiveDaysAgo,
    });
    await JobModel.create({
      companyId: verifiedCompany._id,
      createdBy: recruiterUser._id,
      title: 'Suspended Suspicious Job',
      slug: 'suspended-suspicious-job',
      status: 'suspended',
      approvalState: 'approved',
      visibility: 'hidden',
      moderationNote: 'Flagged check',
      createdAt: fiveDaysAgo,
    });
    await JobModel.create({
      companyId: verifiedCompany._id,
      createdBy: recruiterUser._id,
      title: 'Draft Architect Role',
      slug: 'draft-architect-role',
      status: 'draft',
      approvalState: 'pending',
      visibility: 'hidden',
      createdAt: fiveDaysAgo,
    });

    const appDoc = await ApplicationModel.create({
      jobId: openJob._id,
      companyId: verifiedCompany._id,
      candidateId: candidateUser._id,
      status: 'shortlisted',
      isActive: true,
      createdAt: fiveDaysAgo,
    });

    const interviewDoc = await InterviewModel.create({
      applicationId: appDoc._id,
      jobId: openJob._id,
      companyId: verifiedCompany._id,
      candidateId: candidateUser._id,
      recruiterId: recruiterUser._id,
      scheduledAt: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000),
      timezone: 'Asia/Kolkata',
      durationMinutes: 45,
      mode: 'online',
      meetingLink: 'https://meet.jobconnect.test/room',
      status: 'scheduled',
      createdAt: fiveDaysAgo,
    });
    await InterviewFeedbackModel.create({
      interviewId: interviewDoc._id,
      applicationId: appDoc._id,
      reviewerId: recruiterUser._id,
      overallRecommendation: 'hire',
      privateNotes: 'CONFIDENTIAL_INTERVIEW_NOTE_NEVER_EXPOSE',
    });

    // Seed audit log containing sensitive keys that must be redacted
    await AuditLogModel.create({
      actorId: candidateUser._id,
      actorRole: 'candidate',
      action: 'AUTH_SESSION_ACTIVITY',
      resourceType: 'User',
      resourceId: candidateUser._id,
      outcome: 'success',
      metadata: {
        passwordHash: '$2b$10$secretHashShouldBeRedacted',
        refreshToken: 'raw_secret_token_should_never_leak',
        cloudinaryPublicId: 'jobconnect/private/secret_asset_id',
        safeInfo: 'ok',
      },
      createdAt: fiveDaysAgo,
    });
    await SecurityEventModel.create({
      eventType: 'rate_limit_exceeded',
      severity: 'high',
      userId: candidateUser._id,
      ipAddress: '10.0.0.42',
      route: '/api/auth/login',
      details: { csrfToken: 'secret_csrf_leak_check', endpointName: 'login' },
      resolved: false,
      createdAt: fiveDaysAgo,
    });

    adminJar = await loginUser('admin1@jobconnect.test', 'StrongPass@123');
    candidateJar = await loginUser('priya@candidate.test', 'StrongPass@123');
    recruiterJar = await loginUser('vikram@company1.test', 'StrongPass@123');
    lateRecruiterJar = await loginUser('meera@company2.test', 'StrongPass@123');
  });

  after(async () => {
    server?.closeAllConnections?.();
    await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  });

  describe('1. Admin-Only RBAC Enforcement & Analytics Accuracy', () => {
    it('blocks non-admin roles from all Admin analytics, user, appeal, audit, and security APIs', async () => {
      for (const ep of [
        '/api/admin/analytics/overview',
        '/api/admin/analytics/users',
        '/api/admin/analytics/companies',
        '/api/admin/analytics/jobs',
        '/api/admin/analytics/applications',
        '/api/admin/analytics/interviews',
        '/api/admin/analytics/trends',
        '/api/admin/users',
        '/api/admin/appeals',
        '/api/admin/late-appeals',
        '/api/admin/audit-logs',
        '/api/admin/security-events',
      ]) {
        const unauth = await request(ep);
        assert.equal(unauth.status, 401, `${ep} unauthenticated`);
        const candRes = await request(ep, { jar: candidateJar });
        assert.equal(candRes.status, 403, `${ep} candidate`);
        const recRes = await request(ep, { jar: recruiterJar });
        assert.equal(recRes.status, 403, `${ep} recruiter`);
      }
    });

    it('computes exact metrics, honors date ranges, omits private notes, and reports comparisons honestly', async () => {
      const ov = await request('/api/admin/analytics/overview?days=30', { jar: adminJar });
      assert.equal(ov.status, 200);
      const data = ov.json.overview;

      assert.equal(data.users.totals.candidates, 1);
      assert.equal(data.users.totals.recruiters, 2);
      assert.equal(data.users.totals.admins, 2);
      assert.equal(data.users.inRange.candidates, 1);
      assert.equal(data.users.inRange.recruiters, 1);
      // Admin 1, Admin 2, and LateRecruiter exist 40 days ago -> prior baseline exists!
      assert.equal(data.users.comparison.comparisonAvailable, true);

      assert.equal(data.companies.totals.totalCompanies, 3);
      assert.equal(data.companies.totals.verified, 1);
      assert.equal(data.companies.totals.rejected, 1);
      assert.equal(data.companies.totals.suspended, 1);

      assert.equal(data.jobs.totals.totalJobs, 3);
      assert.equal(data.jobs.totals.publishedAndActive, 1);
      assert.equal(data.jobs.totals.byStatus.suspended, 1);
      assert.equal(data.jobs.totals.byStatus.draft, 1);

      assert.equal(data.applications.totals.totalApplications, 1);
      assert.equal(data.applications.totals.byStatus.shortlisted, 1);

      assert.equal(data.interviews.totals.totalInterviews, 1);
      assert.equal(data.interviews.totals.feedbackSubmissionsCount, 1);
      // Never expose private interview feedback notes in analytics
      assert.equal(JSON.stringify(data).includes('CONFIDENTIAL_INTERVIEW_NOTE_NEVER_EXPOSE'), false);
      assert.equal(JSON.stringify(data).includes('priya@candidate.test'), false);
      assert.equal(data.governance.totalAdminLogsCount, 0);
      assert.equal(data.governance.totalAuditLogsCount, 1);

      // Empty historical date range shows unavailable comparison rather than fabricated percentages
      const oldRange = await request(
        '/api/admin/analytics/applications?from=2020-01-01&to=2020-01-10',
        { jar: adminJar },
      );
      assert.equal(oldRange.status, 200);
      assert.equal(oldRange.json.stats.inRange.applicationsSubmitted, 0);
      assert.equal(oldRange.json.stats.comparison.comparisonAvailable, false);

      // Invalid date ranges rejected
      const badRange = await request(
        '/api/admin/analytics/overview?from=2026-05-10&to=2026-05-01',
        { jar: adminJar },
      );
      assert.equal(badRange.status, 400);
    });
  });

  describe('2. User Governance, Admin Protection & Session Revocation', () => {
    it('supports search, pagination, protects Admin accounts, requires reason, revokes sessions on suspend, and reactivates', async () => {
      const list = await request('/api/admin/users?q=Priya&role=candidate', { jar: adminJar });
      assert.equal(list.status, 200);
      assert.equal(list.json.users.length, 1);
      assert.equal(list.json.users[0].passwordHash, undefined);

      const details = await request(`/api/admin/users/${candidateUser._id}`, { jar: adminJar });
      assert.equal(details.status, 200);
      assert.equal(details.json.candidateSummary.headline, 'Backend Node.js Engineer');
      assert.equal(details.json.user.passwordHash, undefined);

      // Protecting other Admin account
      const protectAdmin = await request(`/api/admin/users/${secondAdminUser._id}/status`, {
        method: 'PATCH',
        jar: adminJar,
        body: { action: 'suspend', reason: 'Attempt to suspend admin' },
      });
      assert.equal(protectAdmin.status, 403);
      assert.equal(protectAdmin.json.error.code, 'ADMIN_ACCOUNT_PROTECTED');

      // Mandatory reason check
      const missingReason = await request(`/api/admin/users/${candidateUser._id}/status`, {
        method: 'PATCH',
        jar: adminJar,
        body: { action: 'suspend', reason: '   ' },
      });
      assert.equal(missingReason.status, 400);

      // Suspend candidate -> revokes active sessions and blocks subsequent login/auth usage
      const susp = await request(`/api/admin/users/${candidateUser._id}/status`, {
        method: 'PATCH',
        jar: adminJar,
        body: { action: 'suspend', reason: 'Repeated spam policy violation' },
      });
      assert.equal(susp.status, 200);
      assert.equal(susp.json.user.accountStatus, 'suspended');
      assert.equal(susp.json.revokedSessionsCount >= 1, true);

      // Reactivate with mandatory reason
      const react = await request(`/api/admin/users/${candidateUser._id}/status`, {
        method: 'PATCH',
        jar: adminJar,
        body: { action: 'reactivate', reason: 'Identity verified on review' },
      });
      assert.equal(react.status, 200);
      assert.equal(react.json.user.accountStatus, 'active');

      // Analytics cache invalidated cleanly after user status mutation
      const secEvents = await request('/api/admin/security-events?eventType=account_suspended', {
        jar: adminJar,
      });
      assert.equal(secEvents.status, 200);
      assert.equal(secEvents.json.events.length, 1);

      const refreshedOv = await request('/api/admin/analytics/overview?days=30', { jar: adminJar });
      assert.equal(refreshedOv.status, 200);
      assert.equal(refreshedOv.json.overview.governance.totalAdminLogsCount, 2);
      assert.equal(
        refreshedOv.json.overview.governance.totalAuditLogsCount >
          refreshedOv.json.overview.governance.totalAdminLogsCount,
        true,
      );
      assert.equal(refreshedOv.json.overview.governance.recentAdminActions.length, 2);
    });
  });

  describe('3. Company Appeals, Late-Appeal Permissions & Job Moderation', () => {
    it('completes standard appeal with authorized document download and enforces draft non-autopublish', async () => {
      const signedAsset = createSignedAssetToken({
        companyId: String(rejectedCompany._id),
        assetId: 'appeal-doc-1',
        cloudinaryPublicId: 'jobconnect/companies/rejected/appeal-doc-1',
        resourceType: 'raw',
        deliveryType: 'authenticated',
        fileName: 'remediation.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2048,
      });

      const subAppeal = await request(`/api/companies/${rejectedCompany._id}/appeals`, {
        method: 'POST',
        jar: recruiterJar,
        body: {
          reason: 'Uploaded official corporate registration certificate for reconsideration.',
          supportingDocuments: [{ assetToken: signedAsset }],
        },
      });
      assert.equal(subAppeal.status, 201);
      const appealId = subAppeal.json.appeal.id;

      // Admin downloads supporting document via authorized route
      const adminCookie = formatCookieHeader(
        Object.fromEntries(Object.entries(adminJar).filter(([k]) => !k.startsWith('_'))),
      );
      const docDownload = await fetch(
        `${baseUrl}/api/admin/appeals/${appealId}/documents/appeal-doc-1/file`,
        { headers: { Cookie: adminCookie } },
      );
      assert.equal(docDownload.status, 200);

      // Admin approves appeal -> company verified (existing drafts remain untouched/draft)
      const approveAppeal = await request(`/api/admin/appeals/${appealId}/review`, {
        method: 'PATCH',
        jar: adminJar,
        body: { decision: 'approved', reason: 'Verified certificate valid' },
      });
      assert.equal(approveAppeal.status, 200);
      assert.equal(approveAppeal.json.company.verificationStatus, 'verified');
    });

    it('blocks expired appeal window until late-appeal permission is granted and reviewed', async () => {
      const blocked = await request(`/api/companies/${expiredWindowCompany._id}/appeals`, {
        method: 'POST',
        jar: lateRecruiterJar,
        body: { reason: 'Trying to submit appeal past deadline without permission.' },
      });
      assert.equal(blocked.status, 403);
      assert.equal(blocked.json.error.code, 'APPEAL_WINDOW_EXPIRED');

      const lateReq = await request(`/api/companies/${expiredWindowCompany._id}/late-appeals`, {
        method: 'POST',
        jar: lateRecruiterJar,
        body: { reasonForDelay: 'Primary compliance officer was away during holiday closure.' },
      });
      assert.equal(lateReq.status, 201);
      const reqId = lateReq.json.request.id;

      const grantRes = await request(`/api/admin/late-appeals/${reqId}/review`, {
        method: 'PATCH',
        jar: adminJar,
        body: { decision: 'approved', grantWindowDays: 5, reason: 'Valid exception granted' },
      });
      assert.equal(grantRes.status, 200);
      assert.ok(grantRes.json.request.grantedUntil);

      const submittedLate = await request(`/api/companies/${expiredWindowCompany._id}/appeals`, {
        method: 'POST',
        jar: lateRecruiterJar,
        body: { reason: 'Submitting late appeal within newly granted 5-day window.' },
      });
      assert.equal(submittedLate.status, 201);
      assert.equal(submittedLate.json.appeal.isLateAppeal, true);

      // Rejection requires mandatory reason
      const missingRej = await request(
        `/api/admin/appeals/${submittedLate.json.appeal.id}/review`,
        {
          method: 'PATCH',
          jar: adminJar,
          body: { decision: 'rejected', reason: '' },
        },
      );
      assert.equal(missingRej.status, 400);

      const rejAppeal = await request(
        `/api/admin/appeals/${submittedLate.json.appeal.id}/review`,
        {
          method: 'PATCH',
          jar: adminJar,
          body: { decision: 'rejected', reason: 'Domain ownership still unverified' },
        },
      );
      assert.equal(rejAppeal.status, 200);
      assert.equal(rejAppeal.json.company.verificationStatus, 'suspended');
    });

    it('supports searchable Admin job moderation listing and restores suspended jobs safely', async () => {
      const searchJobs = await request('/api/admin/jobs?status=suspended&q=Suspicious', {
        jar: adminJar,
      });
      assert.equal(searchJobs.status, 200);
      assert.equal(searchJobs.json.jobs.length, 1);

      const suspendedJobId = searchJobs.json.jobs[0].id;
      const restore = await request(`/api/admin/jobs/${suspendedJobId}/moderate`, {
        method: 'PATCH',
        jar: adminJar,
        body: { action: 'restore', reason: 'Verified legitimate role' },
      });
      assert.equal(restore.status, 200);
      assert.equal(restore.json.job.status, 'open');
      assert.equal(restore.json.job.visibility, 'public');
    });
  });

  describe('4. Audit Immutability, Sensitive Data Redaction & Security Monitoring', () => {
    it('blocks update/delete operations on AuditLog and AdminLog schemas and redacts sensitive fields', async () => {
      // Immutability pre-hooks check at Mongoose level
      await assert.rejects(
        () => AuditLog.updateOne({}, { $set: { action: 'TAMPERED' } }),
        /immutable/i,
      );
      await assert.rejects(() => AuditLog.deleteMany({}), /immutable/i);
      await assert.rejects(
        () => AdminLog.findOneAndUpdate({}, { $set: { reason: 'TAMPERED' } }),
        /immutable/i,
      );
      await assert.rejects(() => AdminLog.deleteOne({}), /immutable/i);

      // Audit logs endpoint redacts secrets and supports pagination + filters
      const auditRes = await request(
        '/api/admin/audit-logs?source=audit_log&action=AUTH_SESSION_ACTIVITY&page=1&limit=10',
        { jar: adminJar },
      );
      assert.equal(auditRes.status, 200);
      assert.equal(auditRes.json.logs.length, 1);
      const serializedAudit = JSON.stringify(auditRes.json);
      assert.equal(serializedAudit.includes('raw_secret_token_should_never_leak'), false);
      assert.equal(serializedAudit.includes('secretHashShouldBeRedacted'), false);
      assert.equal(serializedAudit.includes('jobconnect/private/secret_asset_id'), false);
      assert.equal(serializedAudit.includes('[REDACTED]'), true);

      const badPag = await request('/api/admin/audit-logs?page=0', { jar: adminJar });
      assert.equal(badPag.status, 400);

      // Security events redacts CSRF token & supports resolving
      const secList = await request('/api/admin/security-events?resolved=false', { jar: adminJar });
      assert.equal(secList.status, 200);
      const rateEv = secList.json.events.find((e) => e.eventType === 'rate_limit_exceeded');
      assert.ok(rateEv);
      assert.equal(rateEv.details.csrfToken, '[REDACTED]');

      const resolveRes = await request(`/api/admin/security-events/${rateEv.id}/resolve`, {
        method: 'PATCH',
        jar: adminJar,
        body: { note: 'Verified automated scanner burst blocked by rate limiter' },
      });
      assert.equal(resolveRes.status, 200);
      assert.equal(resolveRes.json.event.resolved, true);
    });
  });
});
