import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { Router } from 'express';
import mongoose from 'mongoose';
import { io as ioClient } from '../../client/node_modules/socket.io-client/build/esm/index.js';

process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_chars_minimum_ok';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_chars_minimum_ok';

const { createApp } = await import('../src/app.js');
const { createAdminCompanyController } = await import('../src/controllers/adminCompanyController.js');
const { createAdminJobController } = await import('../src/controllers/adminJobController.js');
const { createAuthController } = await import('../src/controllers/authController.js');
const { createCandidateController } = await import('../src/controllers/candidateController.js');
const { createCompanyController } = await import('../src/controllers/companyController.js');
const { createInterviewController } = await import('../src/controllers/interviewController.js');
const { createNotificationController } = await import(
  '../src/controllers/notificationController.js'
);
const { createRecruiterApplicationController } = await import(
  '../src/controllers/recruiterApplicationController.js'
);
const { createRecruiterJobController } = await import('../src/controllers/recruiterJobController.js');
const { createSavedSearchController } = await import('../src/controllers/savedSearchController.js');
const { createAuthMiddlewares } = await import('../src/middleware/authMiddleware.js');
const { createAdminRoutes } = await import('../src/routes/adminRoutes.js');
const { createCandidateRoutes } = await import('../src/routes/candidateRoutes.js');
const { createCompanyRoutes } = await import('../src/routes/companyRoutes.js');
const { createNotificationRoutes } = await import('../src/routes/notificationRoutes.js');
const { createAuditService } = await import('../src/services/auditService.js');
const { createAuthService } = await import('../src/services/authService.js');
const { createBackgroundSchedulerService } = await import(
  '../src/services/backgroundSchedulerService.js'
);
const { createCandidateMediaService } = await import('../src/services/candidateMediaService.js');
const { createCompanyService } = await import('../src/services/companyService.js');
const { createCompanyVerificationService } = await import(
  '../src/services/companyVerificationService.js'
);
const { createEmailService } = await import('../src/services/emailService.js');
const { createInterviewService } = await import('../src/services/interviewService.js');
const { createJobDeadlineService } = await import('../src/services/jobDeadlineService.js');
const { createJobModerationService } = await import('../src/services/jobModerationService.js');
const { createJobService } = await import('../src/services/jobService.js');
const { createNotificationService } = await import('../src/services/notificationService.js');
const { createRealtimeService } = await import('../src/services/realtimeService.js');
const { createRecruiterApplicationService } = await import(
  '../src/services/recruiterApplicationService.js'
);
const { createSavedSearchService } = await import('../src/services/savedSearchService.js');
const { createSessionService } = await import('../src/services/sessionService.js');
const { hashPassword } = await import('../src/utils/password.js');
const { formatCookieHeader, InMemoryModel, parseCookies } = await import(
  './helpers/inMemoryStore.js'
);

class Phase10InMemoryModel extends InMemoryModel {
  _wrap(raw) {
    const doc = super._wrap(raw);
    if (!doc) return null;
    const originalSave = doc.save;
    doc.save = async () => {
      doc.updatedAt = new Date();
      return originalSave();
    };
    return doc;
  }

  async create(input) {
    const now = new Date();
    const withTimestamps = Array.isArray(input)
      ? input.map((item) => ({ createdAt: now, updatedAt: now, ...item }))
      : { createdAt: now, updatedAt: now, ...input };
    return super.create(withTimestamps);
  }

  async deleteOne(query = {}) {
    const target = await this.findOne(query);
    if (!target) return { deletedCount: 0 };
    const idx = this.docs.findIndex((d) => String(d._id) === String(target._id));
    if (idx >= 0) {
      this.docs.splice(idx, 1);
      return { deletedCount: 1 };
    }
    return { deletedCount: 0 };
  }
}

describe('Phase 10 — Interviews, Notifications, Real-Time Socket.IO, Email & Saved Searches', () => {
  let server;
  let baseUrl;
  let realtimeService;

  let UserModel;
  let SessionModel;
  let CandidateProfileModel;
  let CompanyModel;
  let MembershipModel;
  let VerificationRequestModel;
  let JobModel;
  let JobApprovalModel;
  let ApplicationModel;
  let ApplicationReviewModel;
  let InterviewModel;
  let InterviewFeedbackModel;
  let NotificationModel;
  let EmailDeliveryRecordModel;
  let SavedSearchModel;
  let LockModel;

  let adminUser;
  let ownerUser;
  let hmAssignedUser;
  let hmUnassignedUser;
  let candidateUser;
  let outsiderUser;

  let companyId;
  let jobId;
  let applicationId;

  let adminJar;
  let ownerJar;
  let hmAssignedJar;
  let hmUnassignedJar;
  let candidateJar;
  let outsiderJar;

  let emailShouldFail = false;
  let sentEmails = [];

  let emailService;
  let notificationService;
  let savedSearchService;
  let schedulerA;
  let schedulerB;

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
    if (json?.csrfToken) {
      jar._csrfToken = json.csrfToken;
    }
    return { status: res.status, json };
  };

  const loginUser = async (email, password) => {
    const jar = {};
    const csrf1 = await request('/api/auth/csrf-token', { jar });
    jar._csrfToken = csrf1.json.csrfToken;
    const res = await request('/api/auth/login', {
      method: 'POST',
      jar,
      body: { email, password },
    });
    assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.json)}`);
    const csrf2 = await request('/api/auth/csrf-token', { jar });
    jar._csrfToken = csrf2.json.csrfToken;
    return jar;
  };

  const connectSocket = (jar) =>
    new Promise((resolve, reject) => {
      const cookieHeader = formatCookieHeader(
        Object.fromEntries(Object.entries(jar).filter(([k]) => !k.startsWith('_'))),
      );
      const client = ioClient(baseUrl, {
        extraHeaders: cookieHeader ? { Cookie: cookieHeader } : {},
        transports: ['websocket'],
        reconnection: false,
        timeout: 3000,
      });
      const timer = setTimeout(() => {
        client.disconnect();
        reject(new Error('Socket connection timed out'));
      }, 3000);
      client.on('connect', () => {
        clearTimeout(timer);
        resolve(client);
      });
      client.on('connect_error', (err) => {
        clearTimeout(timer);
        client.disconnect();
        reject(err);
      });
    });

  before(async () => {
    UserModel = new Phase10InMemoryModel();
    SessionModel = new Phase10InMemoryModel();
    CandidateProfileModel = new Phase10InMemoryModel();
    CompanyModel = new Phase10InMemoryModel();
    MembershipModel = new Phase10InMemoryModel();
    VerificationRequestModel = new Phase10InMemoryModel();
    JobModel = new Phase10InMemoryModel();
    JobApprovalModel = new Phase10InMemoryModel();
    ApplicationModel = new Phase10InMemoryModel();
    ApplicationReviewModel = new Phase10InMemoryModel();
    InterviewModel = new Phase10InMemoryModel();
    InterviewFeedbackModel = new Phase10InMemoryModel();
    NotificationModel = new Phase10InMemoryModel();
    EmailDeliveryRecordModel = new Phase10InMemoryModel();
    SavedSearchModel = new Phase10InMemoryModel();
    LockModel = new Phase10InMemoryModel();

    const SecurityEventModel = new Phase10InMemoryModel();
    const logEvent = async (payload) => SecurityEventModel.create(payload);

    const auditService = createAuditService({
      AuditLogModel: new Phase10InMemoryModel(),
      AdminLogModel: new Phase10InMemoryModel(),
    });
    const sessionService = createSessionService({ SessionModel, UserModel, logEvent });
    const deadlineService = createJobDeadlineService({ JobModel });

    class MockResend {
      constructor() {
        this.emails = {
          send: async (payload) => {
            if (emailShouldFail) {
              return { error: { message: 'Mock transient 503 failure' } };
            }
            sentEmails.push(payload);
            return { data: { id: `mock-msg-${sentEmails.length}` } };
          },
        };
      }
    }

    emailService = createEmailService({
      resendApiKey: 're_test_mock_key',
      DeliveryRecordModel: EmailDeliveryRecordModel,
      ResendClient: MockResend,
      emailFrom: 'JobConnect <noreply@jobconnect.test>',
    });

    realtimeService = createRealtimeService({
      UserModel,
      SessionModel,
      allowedOrigin: true,
    });

    notificationService = createNotificationService({
      NotificationModel,
      UserModel,
      emailService,
      realtimeService,
    });

    savedSearchService = createSavedSearchService({
      SavedSearchModel,
      JobModel,
      CompanyModel,
      UserModel,
      deadlineService,
      notificationService,
      emailService,
    });

    const interviewService = createInterviewService({
      InterviewModel,
      InterviewFeedbackModel,
      ApplicationModel,
      JobModel,
      CompanyModel,
      MembershipModel,
      UserModel,
      auditService,
      notificationService,
      emailService,
      withTransaction: async (fn) => fn(null),
    });

    const recruiterApplicationService = createRecruiterApplicationService({
      ApplicationModel,
      ApplicationReviewModel,
      CompanyModel,
      JobModel,
      MembershipModel,
      UserModel,
      auditService,
      notificationService,
      emailService,
    });

    const companyService = createCompanyService({
      CompanyModel,
      MembershipModel,
      auditService,
      withTransaction: async (fn) => fn(null),
    });

    const companyVerificationService = createCompanyVerificationService({
      CompanyModel,
      MembershipModel,
      VerificationRequestModel,
      notificationService,
      auditService,
      withTransaction: async (fn) => fn(null),
    });

    const jobService = createJobService({
      JobModel,
      CompanyModel,
      JobApprovalModel,
      JobEditRequestModel: new Phase10InMemoryModel(),
      savedSearchService,
      auditService,
      withTransaction: async (fn) => fn(null),
    });

    const jobModerationService = createJobModerationService({
      JobModel,
      CompanyModel,
      JobApprovalModel,
      JobEditRequestModel: new Phase10InMemoryModel(),
      notificationService,
      savedSearchService,
      auditService,
      withTransaction: async (fn) => fn(null),
    });

    const authService = createAuthService({
      UserModel,
      CandidateProfileModel,
      CompanyModel,
      MembershipModel,
      SessionModel,
      sessionService,
      emailService,
      logEvent,
    });

    const commonDeps = {
      UserModel,
      CompanyModel,
      CompanyMembershipModel: MembershipModel,
      InterviewModel,
      JobModel,
      NotificationModel,
      SavedSearchModel,
      EmailDeliveryRecordModel,
      BackgroundJobLockModel: LockModel,
      deadlineService,
      notificationService,
      emailService,
      savedSearchService,
    };

    schedulerA = createBackgroundSchedulerService({
      instanceId: 'worker-instance-a',
      ...commonDeps,
      LockModel,
    });
    schedulerB = createBackgroundSchedulerService({
      instanceId: 'worker-instance-b',
      ...commonDeps,
      LockModel,
    });

    const {
      authenticate,
      requireVerifiedEmail,
      authorizeRoles,
      requireCompanyMembership,
    } = createAuthMiddlewares({
      UserModel,
      SessionModel,
      MembershipModel,
    });

    const noopLimiter = (_req, _res, next) => next();
    const authController = createAuthController({ authService, sessionService });
    const authRouter = Router();
    authRouter.get('/csrf-token', authController.getCsrfToken);
    authRouter.post('/login', authController.login);
    authRouter.post('/logout', authenticate, authController.logout);

    const candidateMediaService = createCandidateMediaService({
      CandidateProfileModel,
      ResumeModel: new Phase10InMemoryModel(),
      ApplicationModel,
      auditService,
      withTransaction: async (fn) => fn(null),
    });

    const apiRouter = Router();
    apiRouter.use('/auth', authRouter);
    apiRouter.use(
      '/candidate',
      createCandidateRoutes({
        controller: createCandidateController({ candidateMediaService }),
        interviewController: createInterviewController({ interviewService }),
        savedSearchController: createSavedSearchController({ savedSearchService }),
        authenticate,
        requireVerifiedEmail,
        authorizeRoles,
        uploadLimiter: noopLimiter,
        downloadLimiter: noopLimiter,
      }),
    );
    apiRouter.use(
      '/companies',
      createCompanyRoutes({
        controller: createCompanyController({
          companyService,
          verificationService: companyVerificationService,
        }),
        jobController: createRecruiterJobController({ jobService }),
        applicationController: createRecruiterApplicationController({
          recruiterApplicationService,
        }),
        interviewController: createInterviewController({ interviewService }),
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
        controller: createAdminCompanyController({
          verificationService: companyVerificationService,
          companyService,
        }),
        jobController: createAdminJobController({
          moderationService: jobModerationService,
          deadlineService,
        }),
        authenticate,
        requireVerifiedEmail,
        authorizeRoles,
        downloadLimiter: noopLimiter,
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

    const app = createApp({ customApiRouter: apiRouter, enableGlobalLimiter: false });

    server = createServer(app);
    realtimeService.attachToServer(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Seed baseline users
    const pwdHash = await hashPassword('StrongPass@123');
    adminUser = await UserModel.create({
      name: 'Platform Admin',
      email: 'admin@jobconnect.test',
      passwordHash: pwdHash,
      role: 'admin',
      accountStatus: 'active',
      isEmailVerified: true,
    });
    ownerUser = await UserModel.create({
      name: 'Company Owner',
      email: 'owner@acme.test',
      passwordHash: pwdHash,
      role: 'recruiter',
      accountStatus: 'active',
      isEmailVerified: true,
    });
    hmAssignedUser = await UserModel.create({
      name: 'Assigned HM',
      email: 'hm-assigned@acme.test',
      passwordHash: pwdHash,
      role: 'recruiter',
      accountStatus: 'active',
      isEmailVerified: true,
    });
    hmUnassignedUser = await UserModel.create({
      name: 'Unassigned HM',
      email: 'hm-unassigned@acme.test',
      passwordHash: pwdHash,
      role: 'recruiter',
      accountStatus: 'active',
      isEmailVerified: true,
    });
    candidateUser = await UserModel.create({
      name: 'Alice Candidate',
      email: 'alice@candidate.test',
      passwordHash: pwdHash,
      role: 'candidate',
      accountStatus: 'active',
      isEmailVerified: true,
      notificationPreferences: {
        inAppEnabled: true,
        emailEnabled: true,
        jobAlertsEmailEnabled: true,
      },
    });
    outsiderUser = await UserModel.create({
      name: 'Bob Outsider',
      email: 'bob@outsider.test',
      passwordHash: pwdHash,
      role: 'candidate',
      accountStatus: 'active',
      isEmailVerified: true,
    });

    const companyDoc = await CompanyModel.create({
      name: 'Acme Cloud Corp',
      slug: 'acme-cloud-corp',
      industry: 'Cloud Software',
      location: 'Bengaluru',
      verificationStatus: 'pending',
      isTrustedForAutoPublish: false,
      ownerUserId: ownerUser._id,
    });
    companyId = String(companyDoc._id);

    await MembershipModel.create([
      { companyId: companyDoc._id, userId: ownerUser._id, role: 'owner', status: 'active' },
      {
        companyId: companyDoc._id,
        userId: hmAssignedUser._id,
        role: 'hiring_manager',
        status: 'active',
      },
      {
        companyId: companyDoc._id,
        userId: hmUnassignedUser._id,
        role: 'hiring_manager',
        status: 'active',
      },
    ]);

    const verifReq = await VerificationRequestModel.create({
      companyId: companyDoc._id,
      submittedBy: ownerUser._id,
      status: 'pending',
      submittedSnapshot: { name: 'Acme Cloud Corp' },
    });

    const jobDoc = await JobModel.create({
      companyId: companyDoc._id,
      createdBy: ownerUser._id,
      title: 'Senior React Platform Engineer',
      slug: 'senior-react-platform-engineer',
      description: 'Build reliable distributed interfaces.',
      jobType: 'full-time',
      workMode: 'remote',
      location: 'Bengaluru',
      experienceLevel: 'senior',
      mandatorySkills: [{ name: 'React' }, { name: 'Node.js' }],
      assignedHiringManagers: [hmAssignedUser._id],
      status: 'pending_approval',
      approvalState: 'pending',
      visibility: 'hidden',
      applicationDeadline: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    });
    jobId = String(jobDoc._id);

    const appDoc = await ApplicationModel.create({
      jobId: jobDoc._id,
      companyId: companyDoc._id,
      candidateId: candidateUser._id,
      status: 'shortlisted',
      isActive: true,
      candidateProfileSnapshot: { fullName: 'Alice Candidate', email: 'alice@candidate.test' },
      jobSnapshot: { title: jobDoc.title, companyName: companyDoc.name },
      timeline: [{ status: 'applied', timestamp: new Date() }],
    });
    applicationId = String(appDoc._id);

    adminJar = await loginUser('admin@jobconnect.test', 'StrongPass@123');
    ownerJar = await loginUser('owner@acme.test', 'StrongPass@123');
    hmAssignedJar = await loginUser('hm-assigned@acme.test', 'StrongPass@123');
    hmUnassignedJar = await loginUser('hm-unassigned@acme.test', 'StrongPass@123');
    candidateJar = await loginUser('alice@candidate.test', 'StrongPass@123');
    outsiderJar = await loginUser('bob@outsider.test', 'StrongPass@123');

    // Verify company via Admin controller endpoint (verifies notification hook too)
    const verifRes = await request(`/api/admin/verification-requests/${verifReq._id}/review`, {
      method: 'PATCH',
      jar: adminJar,
      body: { decision: 'approved', reason: 'All documents checked' },
    });
    assert.equal(verifRes.status, 200, JSON.stringify(verifRes.json));
  });

  after(async () => {
    await realtimeService?.close();
    server?.closeAllConnections?.();
    await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
  });

  describe('1. Interview Scheduling, Validation, RBAC & Duplicate Prevention', () => {
    let firstInterviewId;
    const futureIso = () => new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();

    it('rejects invalid timezone, past slot, non-company interviewer, and unassigned Hiring Manager', async () => {
      const badTz = await request(
        `/api/companies/${companyId}/applications/${applicationId}/interviews`,
        {
          method: 'POST',
          jar: ownerJar,
          body: {
            scheduledAt: futureIso(),
            timezone: 'Mars/OlympusMons',
            durationMinutes: 45,
            mode: 'online',
            meetingLink: 'https://meet.jobconnect.test/room1',
          },
        },
      );
      assert.equal(badTz.status, 400);
      assert.equal(badTz.json.error.code, 'INVALID_TIMEZONE');

      const pastSlot = await request(
        `/api/companies/${companyId}/applications/${applicationId}/interviews`,
        {
          method: 'POST',
          jar: ownerJar,
          body: {
            scheduledAt: new Date(Date.now() - 3600000).toISOString(),
            timezone: 'Asia/Kolkata',
            durationMinutes: 45,
            mode: 'online',
            meetingLink: 'https://meet.jobconnect.test/room1',
          },
        },
      );
      assert.equal(pastSlot.status, 400);

      const outsiderInterviewer = await request(
        `/api/companies/${companyId}/applications/${applicationId}/interviews`,
        {
          method: 'POST',
          jar: ownerJar,
          body: {
            scheduledAt: futureIso(),
            timezone: 'Asia/Kolkata',
            durationMinutes: 45,
            mode: 'online',
            meetingLink: 'https://meet.jobconnect.test/room1',
            interviewerIds: [String(outsiderUser._id)],
          },
        },
      );
      assert.equal(outsiderInterviewer.status, 400);
      assert.equal(outsiderInterviewer.json.error.code, 'INVALID_INTERVIEWER');

      const unassignedHm = await request(
        `/api/companies/${companyId}/applications/${applicationId}/interviews`,
        {
          method: 'POST',
          jar: hmUnassignedJar,
          body: {
            scheduledAt: futureIso(),
            timezone: 'Asia/Kolkata',
            durationMinutes: 45,
            mode: 'online',
            meetingLink: 'https://meet.jobconnect.test/room1',
          },
        },
      );
      assert.equal(unassignedHm.status, 403);
    });

    it('creates fixed slot with multiple interviewers, moves status to interview_scheduled, and prevents duplicate active slots', async () => {
      const created = await request(
        `/api/companies/${companyId}/applications/${applicationId}/interviews`,
        {
          method: 'POST',
          jar: ownerJar,
          body: {
            scheduledAt: futureIso(),
            timezone: 'Asia/Kolkata',
            durationMinutes: 60,
            mode: 'online',
            meetingLink: 'https://meet.jobconnect.test/alice-panel',
            instructions: 'Prepare architecture walkthrough.',
            interviewerIds: [String(ownerUser._id), String(hmAssignedUser._id)],
          },
        },
      );
      assert.equal(created.status, 201);
      firstInterviewId = created.json.interview.id;
      assert.equal(created.json.interview.status, 'scheduled');
      assert.equal(created.json.interview.timezone, 'Asia/Kolkata');
      assert.equal(created.json.interview.interviewerIds.length, 2);

      const appAfter = await ApplicationModel.findById(applicationId).lean();
      assert.equal(appAfter.status, 'interview_scheduled');

      // Duplicate active slot rejected
      const dup = await request(
        `/api/companies/${companyId}/applications/${applicationId}/interviews`,
        {
          method: 'POST',
          jar: hmAssignedJar,
          body: {
            scheduledAt: futureIso(),
            timezone: 'UTC',
            durationMinutes: 30,
            mode: 'in-person',
            physicalLocation: 'HQ Room 2',
          },
        },
      );
      assert.equal(dup.status, 409);
      assert.equal(dup.json.error.code, 'INTERVIEW_ALREADY_SCHEDULED');
    });

    it('updates slot incrementing revision and cancels with mandatory reason while preserving history', async () => {
      const updated = await request(`/api/companies/${companyId}/interviews/${firstInterviewId}`, {
        method: 'PATCH',
        jar: hmAssignedJar,
        body: {
          durationMinutes: 75,
          mode: 'in-person',
          physicalLocation: 'Tower B, Level 6, Bengaluru',
        },
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.json.interview.revision, 2);
      assert.equal(updated.json.interview.mode, 'in-person');

      const missingReason = await request(
        `/api/companies/${companyId}/interviews/${firstInterviewId}/cancel`,
        {
          method: 'POST',
          jar: ownerJar,
          body: { reason: '   ' },
        },
      );
      assert.equal(missingReason.status, 400);

      const cancelled = await request(
        `/api/companies/${companyId}/interviews/${firstInterviewId}/cancel`,
        {
          method: 'POST',
          jar: ownerJar,
          body: { reason: 'Panel unavailability on original day' },
        },
      );
      assert.equal(cancelled.status, 200);
      assert.equal(cancelled.json.interview.status, 'cancelled');

      // Rescheduling after cancel succeeds and keeps historical cancelled record
      const secondSlot = await request(
        `/api/companies/${companyId}/applications/${applicationId}/interviews`,
        {
          method: 'POST',
          jar: ownerJar,
          body: {
            scheduledAt: futureIso(),
            timezone: 'America/New_York',
            durationMinutes: 45,
            mode: 'online',
            meetingLink: 'https://meet.jobconnect.test/alice-rescheduled',
            interviewerIds: [String(ownerUser._id), String(hmAssignedUser._id)],
          },
        },
      );
      assert.equal(secondSlot.status, 201);
      const listRes = await request(`/api/companies/${companyId}/interviews`, { jar: ownerJar });
      assert.equal(listRes.status, 200);
      assert.equal(listRes.json.interviews.length, 2);
    });

    it('enforces single-slot read-only candidate view (no confirm or reschedule endpoints)', async () => {
      const candList = await request('/api/candidate/interviews', { jar: candidateJar });
      assert.equal(candList.status, 200);
      assert.equal(candList.json.interviews.length, 2);

      const activeSlot = candList.json.interviews.find((i) => i.status === 'scheduled');
      const confirmAttempt = await request(`/api/candidate/interviews/${activeSlot.id}/confirm`, {
        method: 'POST',
        jar: candidateJar,
        body: {},
      });
      assert.equal(confirmAttempt.status, 404);
    });
  });

  describe('2. Multi-Interviewer Feedback Uniqueness & Candidate Privacy', () => {
    it('supports multiple reviewers, prevents duplicate per reviewer, and never exposes feedback to candidates', async () => {
      const listRes = await request(`/api/companies/${companyId}/interviews?status=scheduled`, {
        jar: ownerJar,
      });
      const activeInterview = listRes.json.interviews[0];
      assert.ok(activeInterview);

      const fbOwner = await request(
        `/api/companies/${companyId}/interviews/${activeInterview.id}/feedback`,
        {
          method: 'POST',
          jar: ownerJar,
          body: {
            technicalScore: 5,
            communicationScore: 4,
            problemSolvingScore: 5,
            cultureFitScore: 4,
            overallRecommendation: 'hire',
            strengths: 'Deep React internals mastery',
            concerns: 'None notable',
            summary: 'Strong hire signal.',
            privateNotes: 'CONFIDENTIAL COMPENSATION BENCHMARK NOTE',
          },
        },
      );
      assert.equal(fbOwner.status, 200);

      // Same reviewer updates existing feedback (1 doc per reviewer)
      const fbOwnerUpdate = await request(
        `/api/companies/${companyId}/interviews/${activeInterview.id}/feedback`,
        {
          method: 'POST',
          jar: ownerJar,
          body: {
            technicalScore: 4,
            communicationScore: 5,
            overallRecommendation: 'hire',
            privateNotes: 'CONFIDENTIAL UPDATED NOTE',
          },
        },
      );
      assert.equal(fbOwnerUpdate.status, 200);

      // Second interviewer adds distinct feedback
      const fbHm = await request(
        `/api/companies/${companyId}/interviews/${activeInterview.id}/feedback`,
        {
          method: 'POST',
          jar: hmAssignedJar,
          body: {
            technicalScore: 4,
            communicationScore: 4,
            problemSolvingScore: 4,
            cultureFitScore: 5,
            overallRecommendation: 'hire',
            privateNotes: 'HM PRIVATE NOTE',
          },
        },
      );
      assert.equal(fbHm.status, 200);

      const detailCompany = await request(
        `/api/companies/${companyId}/interviews/${activeInterview.id}`,
        { jar: ownerJar },
      );
      assert.equal(detailCompany.status, 200);
      assert.equal(detailCompany.json.feedbacks.length, 2);

      // Candidate blocked from company interview/feedback routes
      const candBlocked = await request(
        `/api/companies/${companyId}/interviews/${activeInterview.id}`,
        { jar: candidateJar },
      );
      assert.equal(candBlocked.status, 403);

      // Candidate interview endpoint completely omits feedback and private notes
      const candView = await request(`/api/candidate/interviews/${activeInterview.id}`, {
        jar: candidateJar,
      });
      assert.equal(candView.status, 200);
      assert.equal(candView.json.interview.feedbacks, undefined);
      assert.equal(candView.json.interview.privateNotes, undefined);
      assert.equal(JSON.stringify(candView.json).includes('CONFIDENTIAL'), false);
    });
  });

  describe('3. Socket.IO Auth, Room Isolation & Persistent Notifications', () => {
    it('rejects unauthenticated and revoked-session Socket.IO handshakes', async () => {
      await assert.rejects(() => connectSocket({}));

      // Revoked session jar
      const tempUser = await UserModel.create({
        name: 'Temp Revoked',
        email: 'temp-revoked@test.com',
        passwordHash: await hashPassword('StrongPass@123'),
        role: 'candidate',
        accountStatus: 'active',
        isEmailVerified: true,
      });
      const tempJar = await loginUser('temp-revoked@test.com', 'StrongPass@123');
      await SessionModel.updateMany(
        { userId: tempUser._id },
        { $set: { revokedAt: new Date() } },
      );
      await assert.rejects(() => connectSocket(tempJar));
    });

    it('enforces strict user room isolation and streams real-time notification events to recipient only', async () => {
      const candSocket = await connectSocket(candidateJar);
      const outsiderSocket = await connectSocket(outsiderJar);

      const candEvents = [];
      const outsiderEvents = [];
      candSocket.on('notification:new', (p) => candEvents.push(p));
      candSocket.on('notification:read', (p) => candEvents.push({ read: p }));
      outsiderSocket.on('notification:new', (p) => outsiderEvents.push(p));

      // Trigger recruiter status change -> candidate notification + email
      const statusRes = await request(
        `/api/companies/${companyId}/applications/${applicationId}/status`,
        {
          method: 'PATCH',
          jar: ownerJar,
          body: { status: 'offered', note: 'Congratulations on clearing all rounds!' },
        },
      );
      assert.equal(statusRes.status, 200, JSON.stringify(statusRes.json));

      await new Promise((r) => setTimeout(r, 80));
      assert.equal(candEvents.length >= 1, true);
      assert.equal(outsiderEvents.length, 0);

      const latestNotificationId = candEvents[candEvents.length - 1].notification.id;

      // Ownership protection
      const stealRead = await request(`/api/notifications/${latestNotificationId}/read`, {
        method: 'PATCH',
        jar: outsiderJar,
      });
      assert.equal(stealRead.status, 403);

      // Legitimate mark read emits notification:read
      const markRead = await request(`/api/notifications/${latestNotificationId}/read`, {
        method: 'PATCH',
        jar: candidateJar,
      });
      assert.equal(markRead.status, 200);
      assert.equal(markRead.json.notification.isRead, true);

      // Notification preferences respected
      const prefRes = await request('/api/notifications/preferences', {
        method: 'PATCH',
        jar: candidateJar,
        body: { inAppEnabled: false, emailEnabled: false },
      });
      assert.equal(prefRes.status, 200);

      try {
        const skipped = await notificationService.notifyUser({
          recipientId: candidateUser._id,
          type: 'test_muted',
          title: 'Muted check',
          message: 'Should be skipped when both channels disabled.',
        });
        assert.equal(skipped.notification, null);
      } finally {
        // Restore defaults for saved search / scheduler tests
        await request('/api/notifications/preferences', {
          method: 'PATCH',
          jar: candidateJar,
          body: { inAppEnabled: true, emailEnabled: true, jobAlertsEmailEnabled: true },
        });
      }

      candSocket.disconnect();
      outsiderSocket.disconnect();
    });
  });

  describe('4. Resend Email Delivery Persistence, Failure Retry & Idempotency', () => {
    it('records failed Resend attempts with payload snapshot, succeeds on retry, and deduplicates by idempotencyKey', async () => {
      emailShouldFail = true;
      const failResult = await emailService.sendTransactionalEmail({
        to: candidateUser.email,
        userId: candidateUser._id,
        templateKey: 'retry_test',
        subject: 'Retryable Interview Email',
        html: '<p>Hello Retry</p>',
        text: 'Hello Retry',
        idempotencyKey: 'retry-unique-key-1',
      });
      assert.equal(failResult.sent, false);

      const failedRec = EmailDeliveryRecordModel.docs.find(
        (r) => r.idempotencyKey === 'retry-unique-key-1',
      );
      assert.ok(failedRec);
      assert.equal(failedRec.status, 'failed');
      assert.equal(failedRec.attempts, 1);

      emailShouldFail = false;
      const retrySummary = await emailService.retryFailedEmails({
        now: new Date(Date.now() + 10 * 60 * 1000),
      });
      assert.equal(retrySummary.retried, 1);
      assert.equal(retrySummary.sent, 1);

      const updatedRec = EmailDeliveryRecordModel.docs.find(
        (r) => r.idempotencyKey === 'retry-unique-key-1',
      );
      assert.equal(updatedRec.status, 'sent');
      assert.equal(updatedRec.attempts, 2);

      // Idempotent repeat does not resend
      const dupSend = await emailService.sendTransactionalEmail({
        to: candidateUser.email,
        userId: candidateUser._id,
        templateKey: 'retry_test',
        subject: 'Retryable Interview Email',
        html: '<p>Hello Retry</p>',
        idempotencyKey: 'retry-unique-key-1',
      });
      assert.equal(dupSend.deduplicated, true);
    });
  });

  describe('5. Saved Searches, Public Visibility Filtering & Multi-Instance Scheduler', () => {
    it('allows SavedSearch CRUD, ignores drafts/suspended/expired jobs, and prevents duplicate alerts', async () => {
      const created = await request('/api/candidate/saved-searches', {
        method: 'POST',
        jar: candidateJar,
        body: {
          name: 'Remote React Roles',
          alertEnabled: true,
          filters: { keyword: 'React', workMode: 'remote' },
        },
      });
      assert.equal(created.status, 201);
      const searchId = created.json.savedSearch.id;

      // Outsider blocked from updating candidate's saved search
      const forbiddenEdit = await request(`/api/candidate/saved-searches/${searchId}`, {
        method: 'PATCH',
        jar: outsiderJar,
        body: { alertEnabled: false },
      });
      assert.equal(forbiddenEdit.status, 403);

      // Create non-public / ineligible matching jobs that MUST NOT trigger alerts
      await JobModel.create({
        companyId: new mongoose.Types.ObjectId(companyId),
        title: 'React Draft Secret Role',
        jobType: 'full-time',
        workMode: 'remote',
        status: 'draft',
        visibility: 'hidden',
        approvalState: 'pending',
      });
      await JobModel.create({
        companyId: new mongoose.Types.ObjectId(companyId),
        title: 'React Expired Role',
        jobType: 'full-time',
        workMode: 'remote',
        status: 'open',
        visibility: 'public',
        approvalState: 'approved',
        applicationDeadline: new Date(Date.now() - 60000),
      });

      const unverifiedComp = await CompanyModel.create({
        name: 'Suspended Startup',
        slug: 'suspended-startup',
        verificationStatus: 'suspended',
      });
      await JobModel.create({
        companyId: unverifiedComp._id,
        title: 'React Suspended Company Role',
        jobType: 'full-time',
        workMode: 'remote',
        status: 'open',
        visibility: 'public',
        approvalState: 'approved',
      });

      // Approve the legitimate pending job via admin moderation -> triggers saved search alert for it ONLY
      const beforeAlertNotifs = NotificationModel.docs.filter(
        (n) => n.type === 'saved_search_alert',
      ).length;
      const approveRes = await request(`/api/admin/jobs/${jobId}/review`, {
        method: 'PATCH',
        jar: adminJar,
        body: { decision: 'approved', reason: 'Verified open role' },
      });
      assert.equal(approveRes.status, 200);

      const alertNotifs = NotificationModel.docs.filter(
        (n) => n.type === 'saved_search_alert',
      );
      assert.equal(alertNotifs.length, beforeAlertNotifs + 1);
      assert.equal(String(alertNotifs[alertNotifs.length - 1].entityId), jobId);

      // Re-running evaluation does not emit duplicate alerts
      const secondRun = await savedSearchService.evaluateSavedSearchAlerts();
      assert.equal(secondRun.alertsCreated, 0);

      const delRes = await request(`/api/candidate/saved-searches/${searchId}`, {
        method: 'DELETE',
        jar: candidateJar,
      });
      assert.equal(delRes.status, 200);
    });

    it('coordinates background scheduler lease across workers and sends 24h/1h interview reminders once', async () => {
      // Create a scheduled interview 30 minutes from now to trigger reminder window without colliding with test #1
      const soonApp = await ApplicationModel.create({
        jobId: new mongoose.Types.ObjectId(jobId),
        companyId: new mongoose.Types.ObjectId(companyId),
        candidateId: candidateUser._id,
        status: 'interview_scheduled',
        isActive: true,
      });
      const soonInterview = await InterviewModel.create({
        applicationId: soonApp._id,
        jobId: new mongoose.Types.ObjectId(jobId),
        companyId: new mongoose.Types.ObjectId(companyId),
        candidateId: candidateUser._id,
        recruiterId: ownerUser._id,
        interviewerIds: [ownerUser._id],
        scheduledAt: new Date(Date.now() + 30 * 60 * 1000),
        timezone: 'Asia/Kolkata',
        durationMinutes: 45,
        mode: 'online',
        meetingLink: 'https://meet.jobconnect.test/soon',
        status: 'scheduled',
      });

      const now = new Date();
      // Worker A acquires lease, runs reminder sweep, and releases lock on completion
      const runA = await schedulerA.runSweep({ now });
      assert.equal(runA.skippedByLock, false);
      assert.equal(runA.reminders.remindersSent, 1);

      // Verify atomic lock exclusivity while held by another worker instance
      await LockModel.updateOne(
        { lockName: 'phase10_periodic_sweep' },
        { $set: { ownerInstanceId: 'worker-instance-a', lockedUntil: new Date(now.getTime() + 60000) } },
      );
      const contestedB = await schedulerB.runSweep({ now });
      assert.equal(contestedB.skippedByLock, true);

      // Re-running after lock expiry must NOT resend 1h reminder
      const laterRun = await schedulerA.runSweep({ now: new Date(now.getTime() + 5 * 60 * 1000) });
      assert.equal(laterRun.skippedByLock, false);
      assert.equal(laterRun.reminders.remindersSent, 0);

      const updatedIv = await InterviewModel.findById(soonInterview._id).lean();
      assert.ok(updatedIv.reminder1hSentAt);
    });
  });
});
