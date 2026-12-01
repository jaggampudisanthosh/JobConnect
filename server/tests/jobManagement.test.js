import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Router } from 'express';

process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_chars_minimum_ok';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_chars_minimum_ok';

const { createApp } = await import('../src/app.js');
const { createAdminCompanyController } = await import('../src/controllers/adminCompanyController.js');
const { createAdminJobController } = await import('../src/controllers/adminJobController.js');
const { createAuthController } = await import('../src/controllers/authController.js');
const { createCompanyController } = await import('../src/controllers/companyController.js');
const { createPublicJobController } = await import('../src/controllers/publicJobController.js');
const { createRecruiterJobController } = await import('../src/controllers/recruiterJobController.js');
const { createAuthMiddlewares } = await import('../src/middleware/authMiddleware.js');
const { createAdminRoutes } = await import('../src/routes/adminRoutes.js');
const { createCompanyRoutes } = await import('../src/routes/companyRoutes.js');
const { createPublicJobRoutes } = await import('../src/routes/publicJobRoutes.js');
const { createAuditService } = await import('../src/services/auditService.js');
const { createAuthService } = await import('../src/services/authService.js');
const { createCompanyMemberService } = await import('../src/services/companyMemberService.js');
const { createCompanyService } = await import('../src/services/companyService.js');
const { createCompanyVerificationService } = await import(
  '../src/services/companyVerificationService.js'
);
const { createJobDeadlineService } = await import('../src/services/jobDeadlineService.js');
const { createJobModerationService } = await import('../src/services/jobModerationService.js');
const { createJobService } = await import('../src/services/jobService.js');
const { createPublicJobService } = await import('../src/services/publicJobService.js');
const { createSessionService } = await import('../src/services/sessionService.js');
const { hashPassword } = await import('../src/utils/password.js');
const { formatCookieHeader, InMemoryModel, parseCookies } = await import(
  './helpers/inMemoryStore.js'
);

const buildPhase6Server = () => {
  const UserModel = new InMemoryModel();
  const CandidateProfileModel = new InMemoryModel();
  const CompanyModel = new InMemoryModel();
  const MembershipModel = new InMemoryModel();
  const InvitationModel = new InMemoryModel();
  const TransferModel = new InMemoryModel();
  const VerificationRequestModel = new InMemoryModel();
  const JobModel = new InMemoryModel();
  const JobApprovalModel = new InMemoryModel();
  const JobEditRequestModel = new InMemoryModel();
  const SessionModel = new InMemoryModel();
  const SecurityEventModel = new InMemoryModel();
  const AuditLogModel = new InMemoryModel();
  const AdminLogModel = new InMemoryModel();

  const sentEmails = [];
  const mockEmailService = {
    async sendVerificationEmail({ user, verificationToken }) {
      sentEmails.push({ type: 'verify', to: user.email, token: verificationToken });
      return { sent: true };
    },
    async sendPasswordResetEmail() {
      return { sent: true };
    },
    async sendCompanyInvitationEmail() {
      return { sent: true };
    },
  };

  const logEvent = async (payload) => SecurityEventModel.create(payload);
  const auditService = createAuditService({ AuditLogModel, AdminLogModel });
  const sessionService = createSessionService({ SessionModel, UserModel, logEvent });
  const noTx = async (fn) => fn(null);

  const authService = createAuthService({
    UserModel,
    CandidateProfileModel,
    CompanyModel,
    MembershipModel,
    emailService: mockEmailService,
    sessionService,
    logEvent,
    withTransaction: noTx,
  });

  const companyService = createCompanyService({
    CompanyModel,
    MembershipModel,
    auditService,
    withTransaction: noTx,
  });
  const memberService = createCompanyMemberService({
    CompanyModel,
    MembershipModel,
    InvitationModel,
    TransferModel,
    UserModel,
    auditService,
    emailService: mockEmailService,
    withTransaction: noTx,
  });
  const verificationService = createCompanyVerificationService({
    CompanyModel,
    MembershipModel,
    VerificationRequestModel,
    auditService,
    withTransaction: noTx,
  });

  const deadlineService = createJobDeadlineService({ JobModel });
  const jobService = createJobService({
    JobModel,
    CompanyModel,
    JobApprovalModel,
    JobEditRequestModel,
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
  const publicJobService = createPublicJobService({
    JobModel,
    CompanyModel,
    deadlineService,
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
  authRouter.post('/register/recruiter', authController.registerRecruiter);
  authRouter.post('/verify-email', authController.verifyEmail);
  authRouter.post('/login', authController.login);

  const apiRouter = Router();
  apiRouter.use('/auth', authRouter);
  apiRouter.use(
    '/companies',
    createCompanyRoutes({
      controller: createCompanyController({ companyService, memberService, verificationService }),
      jobController: createRecruiterJobController({ jobService }),
      authenticate,
      requireVerifiedEmail,
      authorizeRoles,
      requireCompanyMembership,
      invitationLimiter: noopLimiter,
      verificationSubmissionLimiter: noopLimiter,
    }),
  );
  apiRouter.use(
    '/admin',
    createAdminRoutes({
      controller: createAdminCompanyController({ verificationService }),
      jobController: createAdminJobController({ moderationService, deadlineService }),
      authenticate,
      requireVerifiedEmail,
      authorizeRoles,
    }),
  );
  apiRouter.use('/jobs', createPublicJobRoutes({ controller: createPublicJobController({ publicJobService }) }));

  const app = createApp({ customApiRouter: apiRouter, enableGlobalLimiter: false });
  return {
    app,
    stores: { UserModel, CompanyModel, MembershipModel, JobModel, AdminLogModel, AuditLogModel },
    sentEmails,
    deadlineService,
  };
};

describe('Phase 6 Job Management, Approval, Moderation & Public Discovery Suite (In-Memory)', () => {
  let server;
  let baseUrl;
  let ctx;
  let ownerA;
  let ownerB;
  let adminSession;
  let companyAId;
  let companyBId;

  const reqJson = async (method, path, body, { cookies = {}, csrfToken } = {}) => {
    const headers = { 'Content-Type': 'application/json' };
    if (Object.keys(cookies).length) headers.Cookie = formatCookieHeader(cookies);
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const nextCookies = parseCookies(res.headers.getSetCookie());
    return { status: res.status, data: await res.json(), cookies: { ...cookies, ...nextCookies } };
  };

  const getCsrf = async () => {
    const res = await fetch(`${baseUrl}/auth/csrf-token`);
    const data = await res.json();
    return { csrfToken: data.csrfToken, cookies: parseCookies(res.headers.getSetCookie()) };
  };

  const createRecruiter = async (name, email, companyName) => {
    const { csrfToken, cookies } = await getCsrf();
    await reqJson(
      'POST',
      '/auth/register/recruiter',
      { name, email, companyName, password: 'Password1' },
      { cookies, csrfToken },
    );
    const mail = [...ctx.sentEmails].reverse().find((e) => e.to === email);
    await reqJson('POST', '/auth/verify-email', { token: mail.token }, { cookies, csrfToken });
    const loginRes = await reqJson('POST', '/auth/login', { email, password: 'Password1' }, { cookies, csrfToken });
    return { csrfToken, cookies: loginRes.cookies, user: loginRes.data.user };
  };

  before(async () => {
    ctx = buildPhase6Server();
    server = await new Promise((resolve) => {
      const s = ctx.app.listen(0, '127.0.0.1', () => resolve(s));
    });
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;

    ownerA = await createRecruiter('Owner A', 'ownera@jobs.test', 'Alpha Corp');
    ownerB = await createRecruiter('Owner B', 'ownerb@jobs.test', 'Beta Corp');

    await ctx.stores.UserModel.create({
      name: 'Admin User',
      email: 'admin@jobs.test',
      passwordHash: await hashPassword('AdminPass123'),
      role: 'admin',
      accountStatus: 'active',
      isEmailVerified: true,
    });
    const adminCsrf = await getCsrf();
    const adminLogin = await reqJson(
      'POST',
      '/auth/login',
      { email: 'admin@jobs.test', password: 'AdminPass123' },
      adminCsrf,
    );
    adminSession = { csrfToken: adminCsrf.csrfToken, cookies: adminLogin.cookies };

    companyAId = (await reqJson('GET', '/companies/mine', undefined, ownerA)).data.companies[0].id;
    companyBId = (await reqJson('GET', '/companies/mine', undefined, ownerB)).data.companies[0].id;
  });

  after(() => {
    server?.closeAllConnections?.();
    server?.close();
  });

  it('1-3. Draft creation, spoofing prevention, pending-company restrictions, and cross-company isolation', async () => {
    // Pending company can create draft; spoofed status/visibility/companyId ignored
    const draftRes = await reqJson(
      'POST',
      `/companies/${companyAId}/jobs`,
      {
        title: 'Backend Node.js Engineer',
        description: 'Design and build scalable Node.js and MongoDB REST APIs for JobConnect.',
        jobType: 'full-time',
        workMode: 'hybrid',
        location: 'Bengaluru',
        experienceLevel: 'junior',
        minExperienceYears: 1,
        maxExperienceYears: 3,
        requiredEducationLevel: 'bachelors',
        mandatorySkills: ['Node.js', 'MongoDB'],
        preferredSkills: ['Docker'],
        salaryRange: { min: 800000, max: 1400000, currency: 'INR', period: 'yearly' },
        status: 'open',
        visibility: 'public',
        approvalState: 'approved',
        companyId: companyBId,
      },
      ownerA,
    );
    assert.equal(draftRes.status, 201);
    const job1 = draftRes.data.job;
    assert.equal(job1.companyId, companyAId);
    assert.equal(job1.status, 'draft');
    assert.equal(job1.visibility, 'hidden');
    assert.equal(job1.approvalState, 'not_required');

    // Pending company cannot publish/submit job
    const pendingSubmit = await reqJson(
      'POST',
      `/companies/${companyAId}/jobs/${job1.id}/submit`,
      {},
      ownerA,
    );
    assert.equal(pendingSubmit.status, 403);

    // Owner B cannot access or edit Company A job
    const crossGet = await reqJson('GET', `/companies/${companyAId}/jobs/${job1.id}`, undefined, ownerB);
    assert.equal(crossGet.status, 403);

    // Public search & detail must NOT return draft
    const pubSearch = await reqJson('GET', '/jobs');
    assert.equal(pubSearch.status, 200);
    assert.equal(pubSearch.data.jobs.length, 0);

    const pubDetail = await reqJson('GET', `/jobs/${job1.id}`);
    assert.equal(pubDetail.status, 404);
  });

  it('4-6. Company verification never auto-publishes drafts; first job requires Admin approval; trusted company publishes subsequent jobs immediately', async () => {
    // Verify Company A cleanly
    const compA = await ctx.stores.CompanyModel.findById(companyAId);
    compA.verificationStatus = 'verified';
    await compA.save();

    // Draft remains draft after verification
    const jobsAfterVerify = await reqJson('GET', `/companies/${companyAId}/jobs`, undefined, ownerA);
    const job1 = jobsAfterVerify.data.jobs[0];
    assert.equal(job1.status, 'draft');
    assert.equal(job1.visibility, 'hidden');

    // Submit 1st job -> enters pending_approval (still hidden from public)
    const submit1 = await reqJson(
      'POST',
      `/companies/${companyAId}/jobs/${job1.id}/submit`,
      {},
      ownerA,
    );
    assert.equal(submit1.status, 200);
    assert.equal(submit1.data.requiresAdminApproval, true);
    assert.equal(submit1.data.job.status, 'pending_approval');
    assert.equal(submit1.data.job.visibility, 'hidden');
    assert.equal((await reqJson('GET', '/jobs')).data.jobs.length, 0);

    // Admin rejection requires reason
    const rejectNoReason = await reqJson(
      'PATCH',
      `/admin/jobs/${job1.id}/review`,
      { decision: 'rejected', reason: '' },
      adminSession,
    );
    assert.equal(rejectNoReason.status, 400);

    // Admin approves 1st job -> open + public + flips company trusted flag
    const approve1 = await reqJson(
      'PATCH',
      `/admin/jobs/${job1.id}/review`,
      { decision: 'approved', reason: 'First job verified' },
      adminSession,
    );
    assert.equal(approve1.status, 200);
    assert.equal(approve1.data.job.status, 'open');
    assert.equal(approve1.data.job.visibility, 'public');

    const compAfter = await ctx.stores.CompanyModel.findById(companyAId);
    assert.equal(compAfter.isTrustedForAutoPublish, true);

    // Create & submit 2nd job -> publishes immediately via trusted-company rule
    const draft2 = await reqJson(
      'POST',
      `/companies/${companyAId}/jobs`,
      {
        title: 'Frontend React Engineer',
        description: 'Build accessible Tailwind CSS v4 and React 19 interfaces for candidates.',
        jobType: 'remote',
        workMode: 'remote',
        location: 'Remote',
        experienceLevel: 'mid',
        mandatorySkills: ['React', 'Tailwind CSS'],
        salaryRange: { min: 1200000, max: 1800000, currency: 'INR', period: 'yearly' },
      },
      ownerA,
    );
    const job2Id = draft2.data.job.id;

    const submit2 = await reqJson(
      'POST',
      `/companies/${companyAId}/jobs/${job2Id}/submit`,
      {},
      ownerA,
    );
    assert.equal(submit2.status, 200);
    assert.equal(submit2.data.requiresAdminApproval, false);
    assert.equal(submit2.data.job.status, 'open');
    assert.equal(submit2.data.job.visibility, 'public');
  });

  it('7-8. Public search, filters, sorting, pagination, and query validation', async () => {
    const allRes = await reqJson('GET', '/jobs?page=1&limit=1&sort=salary_desc');
    assert.equal(allRes.status, 200);
    assert.equal(allRes.data.jobs.length, 1);
    assert.equal(allRes.data.jobs[0].title, 'Frontend React Engineer');
    assert.equal(allRes.data.pagination.total, 2);
    assert.equal(allRes.data.pagination.totalPages, 2);

    const skillRes = await reqJson('GET', '/jobs?skills=mongodb&jobType=full-time');
    assert.equal(skillRes.status, 200);
    assert.equal(skillRes.data.jobs.length, 1);
    assert.equal(skillRes.data.jobs[0].title, 'Backend Node.js Engineer');

    const badPage = await reqJson('GET', '/jobs?page=0');
    assert.equal(badPage.status, 400);
  });

  it('9-10. Minor vs important edit selective reapproval & authoritative live version preservation', async () => {
    const jobsList = (await reqJson('GET', `/companies/${companyAId}/jobs`, undefined, ownerA)).data.jobs;
    const backendJob = jobsList.find((j) => j.title === 'Backend Node.js Engineer');

    // Minor edit (description) updates immediately
    const minorRes = await reqJson(
      'PATCH',
      `/companies/${companyAId}/jobs/${backendJob.id}`,
      {
        description:
          'Design, test, and operate reliable Node.js and MongoDB REST APIs for JobConnect.',
      },
      ownerA,
    );
    assert.equal(minorRes.status, 200);
    assert.equal(minorRes.data.reapprovalRequired, false);
    assert.match(minorRes.data.job.description, /operate reliable Node\.js/);

    // Important edit (title + salaryRange) creates pending JobEditRequest while live job keeps old title
    const importantRes = await reqJson(
      'PATCH',
      `/companies/${companyAId}/jobs/${backendJob.id}`,
      {
        title: 'Senior Backend Architect',
        salaryRange: { min: 1800000, max: 2400000, currency: 'INR', period: 'yearly' },
        editReason: 'Upgraded seniority and budget',
      },
      ownerA,
    );
    assert.equal(importantRes.status, 200);
    assert.equal(importantRes.data.reapprovalRequired, true);
    assert.equal(importantRes.data.job.title, 'Backend Node.js Engineer');

    // Public API still serves authoritative old title while edit request is pending
    const pubBefore = await reqJson('GET', `/jobs/${backendJob.id}`);
    assert.equal(pubBefore.data.job.title, 'Backend Node.js Engineer');

    // Admin rejects edit without reason -> 400; rejects with reason -> job unchanged
    const editReqId = importantRes.data.editRequest.id;
    const rejectEditNoReason = await reqJson(
      'PATCH',
      `/admin/job-edit-requests/${editReqId}/review`,
      { decision: 'rejected', reason: '' },
      adminSession,
    );
    assert.equal(rejectEditNoReason.status, 400);

    const rejectEditOk = await reqJson(
      'PATCH',
      `/admin/job-edit-requests/${editReqId}/review`,
      { decision: 'rejected', reason: 'Please keep role title accurate to 1-3 yrs exp.' },
      adminSession,
    );
    assert.equal(rejectEditOk.status, 200);
    assert.equal(rejectEditOk.data.job.title, 'Backend Node.js Engineer');

    // Resubmit important edit and Admin approves -> live job updates
    const resubmitEdit = await reqJson(
      'PATCH',
      `/companies/${companyAId}/jobs/${backendJob.id}`,
      { title: 'Node.js Backend Engineer' },
      ownerA,
    );
    const approveEdit = await reqJson(
      'PATCH',
      `/admin/job-edit-requests/${resubmitEdit.data.editRequest.id}/review`,
      { decision: 'approved', reason: 'Aligned title approved' },
      adminSession,
    );
    assert.equal(approveEdit.status, 200);
    assert.equal(approveEdit.data.job.title, 'Node.js Backend Engineer');
  });

  it('11-12. Admin moderation, deadline auto-closing idempotency, and audit logging', async () => {
    const jobsList = (await reqJson('GET', `/companies/${companyAId}/jobs`, undefined, ownerA)).data.jobs;
    const reactJob = jobsList.find((j) => j.title === 'Frontend React Engineer');

    // Admin suspension requires reason
    const suspendNoReason = await reqJson(
      'PATCH',
      `/admin/jobs/${reactJob.id}/moderate`,
      { action: 'suspend', reason: '' },
      adminSession,
    );
    assert.equal(suspendNoReason.status, 400);

    const suspendOk = await reqJson(
      'PATCH',
      `/admin/jobs/${reactJob.id}/moderate`,
      { action: 'suspend', reason: 'Clarifying remote jurisdiction compliance.' },
      adminSession,
    );
    assert.equal(suspendOk.status, 200);
    assert.equal(suspendOk.data.job.status, 'suspended');
    assert.equal(suspendOk.data.job.visibility, 'hidden');

    // Suspended job no longer returned publicly
    assert.equal((await reqJson('GET', `/jobs/${reactJob.id}`)).status, 404);

    // Expire remaining open job via past deadline & test idempotent closeExpiredJobs
    const backendJob = jobsList.find((j) => j.title === 'Node.js Backend Engineer');
    const backendDoc = await ctx.stores.JobModel.findById(backendJob.id);
    backendDoc.applicationDeadline = new Date(Date.now() - 60_000);
    await backendDoc.save();

    const sweep1 = await reqJson('POST', '/admin/jobs/close-expired', {}, adminSession);
    assert.equal(sweep1.status, 200);
    assert.equal(sweep1.data.closedCount, 1);

    const sweep2 = await reqJson('POST', '/admin/jobs/close-expired', {}, adminSession);
    assert.equal(sweep2.status, 200);
    assert.equal(sweep2.data.closedCount, 0);

    assert.equal((await reqJson('GET', '/jobs')).data.jobs.length, 0);

    // Verify AdminLog & AuditLog coverage
    assert.ok(ctx.stores.AdminLogModel.docs.some((l) => l.action === 'JOB_APPROVAL_APPROVED'));
    assert.ok(ctx.stores.AdminLogModel.docs.some((l) => l.action === 'JOB_MODERATED_SUSPEND'));
    assert.ok(ctx.stores.AuditLogModel.docs.some((l) => l.action === 'JOB_PUBLISHED_TRUSTED'));
  });
});
