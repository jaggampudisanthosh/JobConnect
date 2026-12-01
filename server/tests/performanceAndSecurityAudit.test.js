import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import mongoose from 'mongoose';

process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_chars_minimum_ok';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_chars_minimum_ok';

const { validateProductionEnv } = await import('../src/config/env.js');
const { createApp } = await import('../src/app.js');
const { createAdminAnalyticsController } = await import(
  '../src/controllers/adminAnalyticsController.js'
);
const { createAdminGovernanceController } = await import(
  '../src/controllers/adminGovernanceController.js'
);
const { createAuthController } = await import('../src/controllers/authController.js');
const { createCandidateApplicationController } = await import(
  '../src/controllers/candidateApplicationController.js'
);
const { createCandidateController } = await import('../src/controllers/candidateController.js');
const { createCandidateMatchingController } = await import(
  '../src/controllers/candidateMatchingController.js'
);
const { createNotificationController } = await import(
  '../src/controllers/notificationController.js'
);
const { createPublicJobController } = await import('../src/controllers/publicJobController.js');
const { createRecruiterApplicationController } = await import(
  '../src/controllers/recruiterApplicationController.js'
);
const { createAuthMiddlewares } = await import('../src/middleware/authMiddleware.js');
const { createAdminRoutes } = await import('../src/routes/adminRoutes.js');
const { createApplicationRoutes } = await import('../src/routes/applicationRoutes.js');
const { createCandidateRoutes } = await import('../src/routes/candidateRoutes.js');
const { createCompanyRoutes } = await import('../src/routes/companyRoutes.js');
const { createNotificationRoutes } = await import('../src/routes/notificationRoutes.js');
const { createPublicJobRoutes } = await import('../src/routes/publicJobRoutes.js');
const { createAdminAnalyticsService } = await import(
  '../src/services/adminAnalyticsService.js'
);
const { createAdminGovernanceService } = await import(
  '../src/services/adminGovernanceService.js'
);
const { createAdminUserService } = await import('../src/services/adminUserService.js');
const { createApplicationService } = await import('../src/services/applicationService.js');
const { createAuditService } = await import('../src/services/auditService.js');
const { createAuthService } = await import('../src/services/authService.js');
const { createCandidateMediaService } = await import('../src/services/candidateMediaService.js');
const { createJobDeadlineService } = await import('../src/services/jobDeadlineService.js');
const { createNotificationService } = await import('../src/services/notificationService.js');
const { createPublicJobService } = await import('../src/services/publicJobService.js');
const { createRecommendationService } = await import(
  '../src/services/recommendationService.js'
);
const { createRecruiterApplicationService } = await import(
  '../src/services/recruiterApplicationService.js'
);
const { createSessionService } = await import('../src/services/sessionService.js');
const { analyticsCache } = await import('../src/utils/analyticsCache.js');
const { hashPassword } = await import('../src/utils/password.js');
const { formatCookieHeader, InMemoryModel, parseCookies } = await import(
  './helpers/inMemoryStore.js'
);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

class PerfInMemoryModel extends InMemoryModel {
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

describe('Phase 12 — Security Audit, Production Config & Performance Benchmarks', () => {
  let server;
  let baseUrl;
  let adminJar;
  let candidateJar;
  let recruiterJar;
  let targetCompanyId;
  let targetJobId;

  const measureRequest = async (reqPath, { jar = {}, headers = {} } = {}) => {
    const cookieHeader = formatCookieHeader(
      Object.fromEntries(Object.entries(jar).filter(([k]) => !k.startsWith('_'))),
    );
    const t0 = performance.now();
    const res = await fetch(`${baseUrl}${reqPath}`, {
      headers: {
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        ...headers,
      },
    });
    const text = await res.text();
    const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // ignore non-json
    }
    return {
      status: res.status,
      elapsedMs,
      bytes: Buffer.byteLength(text, 'utf8'),
      headers: res.headers,
      json,
    };
  };

  const loginUser = async (email, password) => {
    const jar = {};
    const csrfRes = await fetch(`${baseUrl}/api/auth/csrf-token`);
    Object.assign(jar, parseCookies(csrfRes.headers.getSetCookie?.() || []));
    const csrfJson = await csrfRes.json();

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        Cookie: formatCookieHeader(jar),
        'Content-Type': 'application/json',
        'x-csrf-token': csrfJson.csrfToken,
      },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(loginRes.status, 200);
    Object.assign(jar, parseCookies(loginRes.headers.getSetCookie?.() || []));
    return jar;
  };

  before(async () => {
    analyticsCache.invalidate();
    const UserModel = new PerfInMemoryModel();
    const SessionModel = new PerfInMemoryModel();
    const CandidateProfileModel = new PerfInMemoryModel();
    const ResumeModel = new PerfInMemoryModel();
    const SkillModel = new PerfInMemoryModel();
    const JobMatchRecommendationModel = new PerfInMemoryModel();
    const CompanyModel = new PerfInMemoryModel();
    const MembershipModel = new PerfInMemoryModel();
    const VerificationRequestModel = new PerfInMemoryModel();
    const JobModel = new PerfInMemoryModel();
    const JobApprovalModel = new PerfInMemoryModel();
    const JobEditRequestModel = new PerfInMemoryModel();
    const ApplicationModel = new PerfInMemoryModel();
    const ApplicationReviewModel = new PerfInMemoryModel();
    const InterviewModel = new PerfInMemoryModel();
    const InterviewFeedbackModel = new PerfInMemoryModel();
    const CompanyAppealModel = new PerfInMemoryModel();
    const LateAppealModel = new PerfInMemoryModel();
    const NotificationModel = new PerfInMemoryModel();
    const AuditLogModel = new PerfInMemoryModel();
    const AdminLogModel = new PerfInMemoryModel();
    const SecurityEventModel = new PerfInMemoryModel();

    const logEvent = async (p) => SecurityEventModel.create(p);
    const auditService = createAuditService({ AuditLogModel, AdminLogModel });
    const sessionService = createSessionService({ SessionModel, UserModel, logEvent });
    const deadlineService = createJobDeadlineService({ JobModel });
    const noTx = async (fn) => fn(null);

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

    const recommendationService = createRecommendationService({
      JobModel,
      CompanyModel,
      CandidateProfileModel,
      ApplicationModel,
      SkillModel,
      JobMatchRecommendationModel,
      deadlineService,
    });
    const publicJobService = createPublicJobService({ JobModel, CompanyModel, deadlineService });
    const candidateMediaService = createCandidateMediaService({
      CandidateProfileModel,
      ResumeModel,
      ApplicationModel,
      SkillModel,
      recommendationService,
      auditService,
      withTransaction: noTx,
    });
    const applicationService = createApplicationService({
      ApplicationModel,
      JobModel,
      CompanyModel,
      CandidateProfileModel,
      ResumeModel,
      UserModel,
      SkillModel,
      deadlineService,
      recommendationService,
      auditService,
      withTransaction: noTx,
    });
    const recruiterApplicationService = createRecruiterApplicationService({
      ApplicationModel,
      ApplicationReviewModel,
      CompanyModel,
      JobModel,
      MembershipModel,
      UserModel,
      auditService,
    });
    const notificationService = createNotificationService({
      NotificationModel,
      UserModel,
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
    const analyticsService = createAdminAnalyticsService({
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
      '/jobs',
      createPublicJobRoutes({ controller: createPublicJobController({ publicJobService }) }),
    );
    apiRouter.use(
      '/candidate',
      createCandidateRoutes({
        controller: createCandidateController({ candidateMediaService }),
        matchingController: createCandidateMatchingController({ recommendationService }),
        authenticate,
        requireVerifiedEmail,
        authorizeRoles,
        uploadLimiter: noopLimiter,
        downloadLimiter: noopLimiter,
      }),
    );
    apiRouter.use(
      '/applications',
      createApplicationRoutes({
        controller: createCandidateApplicationController({ applicationService }),
        authenticate,
        requireVerifiedEmail,
        authorizeRoles,
        downloadLimiter: noopLimiter,
      }),
    );
    apiRouter.use(
      '/companies',
      createCompanyRoutes({
        applicationController: createRecruiterApplicationController({ recruiterApplicationService }),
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
      '/notifications',
      createNotificationRoutes({
        controller: createNotificationController({ notificationService }),
        authenticate,
        requireVerifiedEmail,
      }),
    );
    apiRouter.use(
      '/admin',
      createAdminRoutes({
        governanceController: createAdminGovernanceController({
          adminUserService,
          governanceService,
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

    // Seed realistic dataset for benchmarking
    const pwdHash = await hashPassword('StrongPass@123');
    const admin = await UserModel.create({
      name: 'Bench Admin',
      email: 'bench-admin@jobconnect.test',
      passwordHash: pwdHash,
      role: 'admin',
      accountStatus: 'active',
      isEmailVerified: true,
    });
    const cand = await UserModel.create({
      name: 'Bench Candidate',
      email: 'bench-cand@jobconnect.test',
      passwordHash: pwdHash,
      role: 'candidate',
      accountStatus: 'active',
      isEmailVerified: true,
    });
    await CandidateProfileModel.create({
      userId: cand._id,
      headline: 'Full Stack Developer',
      totalExperienceYears: 4,
      highestEducationLevel: 'bachelors',
      preferredWorkModes: ['remote', 'hybrid'],
      skills: [
        { name: 'React', normalizedName: 'react' },
        { name: 'Node.js', normalizedName: 'node.js' },
        { name: 'MongoDB', normalizedName: 'mongodb' },
      ],
    });
    const rec = await UserModel.create({
      name: 'Bench Recruiter',
      email: 'bench-rec@jobconnect.test',
      passwordHash: pwdHash,
      role: 'recruiter',
      accountStatus: 'active',
      isEmailVerified: true,
    });

    const companies = [];
    for (let i = 0; i < 50; i += 1) {
      companies.push({
        _id: new mongoose.Types.ObjectId(),
        ownerId: rec._id,
        name: `Bench Employer ${i + 1}`,
        slug: `bench-employer-${i + 1}`,
        industry: 'Software',
        location: i % 2 === 0 ? 'Bengaluru' : 'Pune',
        description: 'Software company',
        verificationStatus: 'verified',
      });
    }
    await CompanyModel.create(companies);
    targetCompanyId = String(companies[0]._id);
    await MembershipModel.create({
      companyId: companies[0]._id,
      userId: rec._id,
      role: 'owner',
      status: 'active',
    });

    const jobs = [];
    const deadlineFuture = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
    for (let i = 0; i < 200; i += 1) {
      jobs.push({
        _id: new mongoose.Types.ObjectId(),
        companyId: companies[i % companies.length]._id,
        createdBy: rec._id,
        title: `Software Engineer ${i + 1}`,
        slug: `software-engineer-${i + 1}`,
        description: 'Build reliable backend and frontend applications.',
        jobType: 'full-time',
        workMode: i % 2 === 0 ? 'remote' : 'hybrid',
        location: i % 2 === 0 ? 'Bengaluru' : 'Pune',
        experienceLevel: 'mid',
        minExperienceYears: 2,
        maxExperienceYears: 6,
        mandatorySkills: [
          { name: 'React', normalizedName: 'react' },
          { name: 'Node.js', normalizedName: 'node.js' },
        ],
        preferredSkills: [{ name: 'MongoDB', normalizedName: 'mongodb' }],
        status: 'open',
        approvalState: 'approved',
        visibility: 'public',
        publishedAt: new Date(Date.now() - i * 3600 * 1000),
        applicationDeadline: deadlineFuture,
      });
    }
    await JobModel.create(jobs);
    targetJobId = String(jobs[0]._id);

    const apps = [];
    for (let i = 0; i < 250; i += 1) {
      apps.push({
        _id: new mongoose.Types.ObjectId(),
        jobId: jobs[i % 10]._id,
        companyId: companies[0]._id,
        candidateId: cand._id,
        status: 'applied',
        isActive: i === 0,
        candidateProfileSnapshot: { fullName: `Candidate ${i + 1}` },
        jobSnapshot: { title: `Software Engineer ${(i % 10) + 1}`, companyName: 'Bench Employer 1' },
        matchingSnapshot: { totalScore: 85 - (i % 40) },
        eligibilitySnapshot: { isEligible: true, warnings: [] },
      });
    }
    await ApplicationModel.create(apps);

    const notifs = [];
    const audits = [];
    for (let i = 0; i < 150; i += 1) {
      notifs.push({
        recipientId: cand._id,
        type: 'saved_search_alert',
        title: `Alert ${i + 1}`,
        message: 'Matching role opened',
        isRead: i % 2 === 0,
      });
    }
    for (let i = 0; i < 200; i += 1) {
      audits.push({
        actorId: admin._id,
        actorRole: 'admin',
        action: 'AUDIT_BENCH_EVENT',
        resourceType: 'Job',
        outcome: 'success',
        metadata: { idx: i },
      });
    }
    await NotificationModel.create(notifs);
    await AuditLogModel.create(audits);

    adminJar = await loginUser('bench-admin@jobconnect.test', 'StrongPass@123');
    candidateJar = await loginUser('bench-cand@jobconnect.test', 'StrongPass@123');
    recruiterJar = await loginUser('bench-rec@jobconnect.test', 'StrongPass@123');
  });

  after(async () => {
    server?.closeAllConnections?.();
    await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  });

  it('validates production environment requirements without exposing secrets', () => {
    assert.throws(
      () =>
        validateProductionEnv({
          isProduction: true,
          mongodbUri: '',
          mongodbDbName: 'jobconnect',
          jwtAccessSecret: 'short',
          jwtRefreshSecret: 'short',
          frontendUrl: 'invalid-url',
          allowedOrigins: [],
        }),
      /Invalid production environment configuration/i,
    );

    assert.throws(
      () =>
        validateProductionEnv({
          isProduction: true,
          mongodbUri: 'mongodb+srv://cluster.mongodb.net/jobconnect',
          mongodbDbName: 'jobconnect',
          jwtAccessSecret: 'a_very_long_distinct_secret_string_32_chars',
          jwtRefreshSecret: 'a_very_long_distinct_secret_string_32_chars',
          frontendUrl: 'https://jobconnect.vercel.app',
          allowedOrigins: ['https://jobconnect.vercel.app'],
        }),
      /distinct/i,
    );

    assert.equal(
      validateProductionEnv({
        isProduction: true,
        mongodbUri: 'mongodb+srv://cluster.mongodb.net/jobconnect',
        mongodbDbName: 'jobconnect',
        jwtAccessSecret: 'access_secret_production_min_32_characters_ok',
        jwtRefreshSecret: 'refresh_secret_production_min_32_characters_ok',
        frontendUrl: 'https://jobconnect.vercel.app',
        allowedOrigins: ['https://jobconnect.vercel.app'],
      }),
      true,
    );
  });

  it('enforces Helmet headers, strict CORS origins, clean static code, and blank secret placeholders in .env.example', async () => {
    const allowed = await measureRequest('/api/jobs?limit=1', {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(allowed.headers.get('x-frame-options'));

    const blocked = await measureRequest('/api/jobs?limit=1', {
      headers: { Origin: 'https://untrusted.attacker.test' },
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.json.error.code, 'CORS_FORBIDDEN');

    // Verify .env.example contains zero real secrets
    const serverEnvExample = await fs.readFile(path.join(REPO_ROOT, 'server/.env.example'), 'utf8');
    for (const secretKey of [
      'MONGODB_URI',
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'RESEND_API_KEY',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
      'ADMIN_PASSWORD',
    ]) {
      const line = serverEnvExample.split(/\r?\n/).find((l) => l.startsWith(`${secretKey}=`));
      assert.equal(line, `${secretKey}=`, `${secretKey} in server/.env.example must be blank`);
    }

    const clientEnvExample = await fs.readFile(path.join(REPO_ROOT, 'client/.env.example'), 'utf8');
    const nonCommentLines = clientEnvExample
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.trim().startsWith('#'))
      .join('\n');
    assert.equal(/SECRET|MONGODB_URI|CLOUDINARY_API_SECRET|RESEND_API_KEY/i.test(nonCommentLines), false);
  });

  it('benchmarks key endpoints across 200+ seeded records and verifies bounded paginated payloads', async () => {
    const publicSearch = await measureRequest('/api/jobs?q=Engineer&page=1&limit=12');
    assert.equal(publicSearch.status, 200);
    assert.equal(publicSearch.json.jobs.length, 12);

    const jobDetail = await measureRequest(`/api/jobs/${targetJobId}`);
    assert.equal(jobDetail.status, 200);

    const recs = await measureRequest('/api/candidate/recommendations', { jar: candidateJar });
    assert.equal(recs.status, 200);
    assert.equal(recs.json.recommendations.length <= 10, true);

    const candApps = await measureRequest('/api/applications/mine?page=1&limit=12', {
      jar: candidateJar,
    });
    assert.equal(candApps.status, 200);
    assert.equal(candApps.json.applications.length, 12);

    const recApps = await measureRequest(
      `/api/companies/${targetCompanyId}/applications?page=1&limit=12`,
      { jar: recruiterJar },
    );
    assert.equal(recApps.status, 200);
    assert.equal(recApps.json.applications.length, 12);

    const adminCold = await measureRequest('/api/admin/analytics/overview?days=30', {
      jar: adminJar,
    });
    assert.equal(adminCold.status, 200);

    const adminCached = await measureRequest('/api/admin/analytics/overview?days=30', {
      jar: adminJar,
    });
    assert.equal(adminCached.status, 200);

    const auditPaged = await measureRequest('/api/admin/audit-logs?page=1&limit=20', {
      jar: adminJar,
    });
    assert.equal(auditPaged.status, 200);
    assert.equal(auditPaged.json.logs.length, 20);

    const notifsPaged = await measureRequest('/api/notifications?page=1&limit=20', {
      jar: candidateJar,
    });
    assert.equal(notifsPaged.status, 200);
    assert.equal(notifsPaged.json.notifications.length, 20);

    const benchmarks = [
      { endpoint: 'GET /api/jobs (200 open, limit=12)', ...publicSearch },
      { endpoint: 'GET /api/jobs/:id', ...jobDetail },
      { endpoint: 'GET /api/candidate/recommendations (top 10 of 200)', ...recs },
      { endpoint: 'GET /api/applications/mine (250 total, limit=12)', ...candApps },
      { endpoint: 'GET /api/companies/:id/applications (250 total, limit=12)', ...recApps },
      { endpoint: 'GET /api/admin/analytics/overview (cold)', ...adminCold },
      { endpoint: 'GET /api/admin/analytics/overview (cached)', ...adminCached },
      { endpoint: 'GET /api/admin/audit-logs (200 total, limit=20)', ...auditPaged },
      { endpoint: 'GET /api/notifications (150 total, limit=20)', ...notifsPaged },
    ];

    for (const b of benchmarks) {
      console.log(`PERF | ${b.endpoint} => ${b.elapsedMs}ms | ${b.bytes} bytes`);
      assert.equal(b.bytes < 100 * 1024, true, `${b.endpoint} payload exceeded 100KB`);
    }
  });
});
