import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Router } from 'express';
import mongoose from 'mongoose';

process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_chars_minimum_ok';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_chars_minimum_ok';

const { createApp } = await import('../src/app.js');
const { createAdminCompanyController } = await import('../src/controllers/adminCompanyController.js');
const { createAdminJobController } = await import('../src/controllers/adminJobController.js');
const { createAuthController } = await import('../src/controllers/authController.js');
const { createCandidateApplicationController } = await import(
  '../src/controllers/candidateApplicationController.js'
);
const { createCompanyController } = await import('../src/controllers/companyController.js');
const { createPublicJobController } = await import('../src/controllers/publicJobController.js');
const { createRecruiterApplicationController } = await import(
  '../src/controllers/recruiterApplicationController.js'
);
const { createRecruiterJobController } = await import('../src/controllers/recruiterJobController.js');
const { createAuthMiddlewares } = await import('../src/middleware/authMiddleware.js');
const { createAdminRoutes } = await import('../src/routes/adminRoutes.js');
const { createApplicationRoutes } = await import('../src/routes/applicationRoutes.js');
const { createCompanyRoutes } = await import('../src/routes/companyRoutes.js');
const { createPublicJobRoutes } = await import('../src/routes/publicJobRoutes.js');
const { createApplicationService } = await import('../src/services/applicationService.js');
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
const { createRecruiterApplicationService } = await import(
  '../src/services/recruiterApplicationService.js'
);
const { createSessionService } = await import('../src/services/sessionService.js');
const { hashPassword } = await import('../src/utils/password.js');
const { formatCookieHeader, InMemoryModel, parseCookies } = await import(
  './helpers/inMemoryStore.js'
);

class ApplicationAwareInMemoryModel extends InMemoryModel {
  constructor({ enforceActivePairUnique = false } = {}) {
    super();
    this.enforceActivePairUnique = enforceActivePairUnique;
  }

  _wrap(raw) {
    const wrapped = super._wrap(raw);
    if (!wrapped) return null;
    const origSave = wrapped.save;
    wrapped.save = async () => {
      wrapped.updatedAt = new Date();
      return origSave();
    };
    return wrapped;
  }

  async create(input) {
    const isArray = Array.isArray(input);
    const items = isArray ? input : [input];
    const now = new Date();

    const stamped = items.map((item) => {
      if (this.enforceActivePairUnique && item.isActive) {
        const conflict = this.docs.find(
          (d) =>
            d.isActive &&
            String(d.jobId) === String(item.jobId) &&
            String(d.candidateId) === String(item.candidateId),
        );
        if (conflict) {
          const dupErr = new Error('E11000 duplicate key error collection: applications');
          dupErr.code = 11000;
          throw dupErr;
        }
      }
      return {
        createdAt: item.createdAt || now,
        updatedAt: item.updatedAt || now,
        ...item,
      };
    });

    return super.create(isArray ? stamped : stamped[0]);
  }
}

const buildPhase7Server = () => {
  const UserModel = new ApplicationAwareInMemoryModel();
  const CandidateProfileModel = new ApplicationAwareInMemoryModel();
  const ResumeModel = new ApplicationAwareInMemoryModel();
  const CompanyModel = new ApplicationAwareInMemoryModel();
  const MembershipModel = new ApplicationAwareInMemoryModel();
  const InvitationModel = new ApplicationAwareInMemoryModel();
  const TransferModel = new ApplicationAwareInMemoryModel();
  const VerificationRequestModel = new ApplicationAwareInMemoryModel();
  const JobModel = new ApplicationAwareInMemoryModel();
  const JobApprovalModel = new ApplicationAwareInMemoryModel();
  const JobEditRequestModel = new ApplicationAwareInMemoryModel();
  const ApplicationModel = new ApplicationAwareInMemoryModel({ enforceActivePairUnique: true });
  const ApplicationReviewModel = new ApplicationAwareInMemoryModel();
  const SessionModel = new ApplicationAwareInMemoryModel();
  const SecurityEventModel = new ApplicationAwareInMemoryModel();
  const AuditLogModel = new ApplicationAwareInMemoryModel();
  const AdminLogModel = new ApplicationAwareInMemoryModel();

  const sentEmails = [];
  const mockEmailService = {
    async sendVerificationEmail({ user, verificationToken }) {
      sentEmails.push({ type: 'verify', to: user.email, token: verificationToken });
      return { sent: true };
    },
    async sendPasswordResetEmail() {
      return { sent: true };
    },
    async sendCompanyInvitationEmail({ email, token }) {
      sentEmails.push({ type: 'invite', to: email, token });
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

  const applicationService = createApplicationService({
    ApplicationModel,
    JobModel,
    CompanyModel,
    CandidateProfileModel,
    ResumeModel,
    UserModel,
    deadlineService,
    auditService,
    withTransaction: noTx,
  });

  const mockCloudinaryService = {
    isConfigured: () => true,
  };

  const recruiterApplicationService = createRecruiterApplicationService({
    ApplicationModel,
    ApplicationReviewModel,
    JobModel,
    MembershipModel,
    UserModel,
    auditService,
    cloudinaryService: mockCloudinaryService,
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
  authRouter.post('/register/candidate', authController.registerCandidate);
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
      applicationController: createRecruiterApplicationController({ recruiterApplicationService }),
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
  apiRouter.use(
    '/applications',
    createApplicationRoutes({
      controller: createCandidateApplicationController({ applicationService }),
      authenticate,
      requireVerifiedEmail,
      authorizeRoles,
    }),
  );

  const app = createApp({ customApiRouter: apiRouter, enableGlobalLimiter: false });
  return {
    app,
    stores: {
      UserModel,
      CandidateProfileModel,
      ResumeModel,
      CompanyModel,
      MembershipModel,
      JobModel,
      ApplicationModel,
      ApplicationReviewModel,
      AuditLogModel,
    },
    services: { applicationService },
    sentEmails,
  };
};

describe('Phase 7 Application Management & Recruitment Pipeline Suite (In-Memory)', () => {
  let server;
  let baseUrl;
  let ctx;

  let ownerA;
  let ownerB;
  let hmAssigned;
  let hmUnassigned;
  let adminSession;
  let candA;
  let candB;

  let companyAId;
  let companyBId;

  let openJobId;
  let secondOpenJobId;
  let draftJobId;
  let pendingJobId;
  let expiredJobId;
  let companyBJobId;

  let candAResumeId;
  let candBResumeId;

  let primaryAppId;
  let withdrawableAppId;
  let reviewTestAppId;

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

  const createVerifiedUser = async ({ role, name, email, companyName }) => {
    const { csrfToken, cookies } = await getCsrf();
    const path = role === 'recruiter' ? '/auth/register/recruiter' : '/auth/register/candidate';
    await reqJson(
      'POST',
      path,
      { name, email, password: 'Password1', ...(companyName ? { companyName } : {}) },
      { cookies, csrfToken },
    );
    const mail = [...ctx.sentEmails].reverse().find((e) => e.to === email && e.type === 'verify');
    await reqJson('POST', '/auth/verify-email', { token: mail.token }, { cookies, csrfToken });
    const loginRes = await reqJson('POST', '/auth/login', { email, password: 'Password1' }, { cookies, csrfToken });
    return { csrfToken, cookies: loginRes.cookies, user: loginRes.data.user };
  };

  before(async () => {
    ctx = buildPhase7Server();
    server = await new Promise((resolve) => {
      const s = ctx.app.listen(0, '127.0.0.1', () => resolve(s));
    });
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;

    ownerA = await createVerifiedUser({
      role: 'recruiter',
      name: 'Owner Alpha',
      email: 'ownera@app.test',
      companyName: 'Alpha Systems',
    });
    ownerB = await createVerifiedUser({
      role: 'recruiter',
      name: 'Owner Beta',
      email: 'ownerb@app.test',
      companyName: 'Beta Ventures',
    });
    hmAssigned = await createVerifiedUser({
      role: 'recruiter',
      name: 'HM Assigned',
      email: 'hma@app.test',
      companyName: 'Temp Co 1',
    });
    hmUnassigned = await createVerifiedUser({
      role: 'recruiter',
      name: 'HM Unassigned',
      email: 'hmb@app.test',
      companyName: 'Temp Co 2',
    });

    candA = await createVerifiedUser({
      role: 'candidate',
      name: 'Alice Candidate',
      email: 'alice@cand.test',
    });
    candB = await createVerifiedUser({
      role: 'candidate',
      name: 'Bob Candidate',
      email: 'bob@cand.test',
    });

    await ctx.stores.UserModel.create({
      name: 'Platform Admin',
      email: 'admin@app.test',
      passwordHash: await hashPassword('AdminPass123'),
      role: 'admin',
      accountStatus: 'active',
      isEmailVerified: true,
    });
    const csrfAdmin = await getCsrf();
    const adminLogin = await reqJson(
      'POST',
      '/auth/login',
      { email: 'admin@app.test', password: 'AdminPass123' },
      csrfAdmin,
    );
    adminSession = { csrfToken: csrfAdmin.csrfToken, cookies: adminLogin.cookies };

    const compARes = await reqJson('GET', '/companies/mine', undefined, ownerA);
    companyAId = compARes.data.companies[0].id;
    const compBRes = await reqJson('GET', '/companies/mine', undefined, ownerB);
    companyBId = compBRes.data.companies[0].id;

    // Add both HMs as active hiring_manager members of Company A
    await ctx.stores.MembershipModel.create([
      {
        companyId: new mongoose.Types.ObjectId(companyAId),
        userId: new mongoose.Types.ObjectId(hmAssigned.user.id),
        role: 'hiring_manager',
        status: 'active',
        joinedAt: new Date(),
      },
      {
        companyId: new mongoose.Types.ObjectId(companyAId),
        userId: new mongoose.Types.ObjectId(hmUnassigned.user.id),
        role: 'hiring_manager',
        status: 'active',
        joinedAt: new Date(),
      },
    ]);

    // Verify both companies cleanly
    for (const compId of [companyAId, companyBId]) {
      const comp = await ctx.stores.CompanyModel.findById(compId);
      comp.verificationStatus = 'verified';
      await comp.save();
    }

    // Create jobs for Company A: first job approved by admin -> unlocks trusted auto-publish
    const j1 = await reqJson(
      'POST',
      `/companies/${companyAId}/jobs`,
      {
        title: 'Senior Full Stack Engineer',
        description: 'Build reliable APIs and clean React interfaces at Alpha Systems for production.',
        jobType: 'full-time',
        workMode: 'hybrid',
        location: 'Bengaluru',
        experienceLevel: 'mid',
        minExperienceYears: 2,
        mandatorySkills: ['React', 'Node.js'],
        preferredSkills: ['TypeScript'],
        requiredEducationLevel: 'bachelors',
        salaryRange: { min: 1500000, max: 2400000, currency: 'INR', period: 'yearly' },
        applicationDeadline: new Date(Date.now() + 14 * 86400000).toISOString(),
      },
      ownerA,
    );
    assert.equal(j1.status, 201);
    openJobId = j1.data.job.id;
    await reqJson('POST', `/companies/${companyAId}/jobs/${openJobId}/submit`, {}, ownerA);
    await reqJson(
      'PATCH',
      `/admin/jobs/${openJobId}/review`,
      { decision: 'approved', reason: 'Approved first job' },
      adminSession,
    );

    const j2 = await reqJson(
      'POST',
      `/companies/${companyAId}/jobs`,
      {
        title: 'Backend Platform Engineer',
        description: 'Architect distributed backend services and MongoDB data pipelines for enterprise scale.',
        jobType: 'full-time',
        workMode: 'remote',
        location: 'Remote',
        experienceLevel: 'senior',
        minExperienceYears: 5,
        mandatorySkills: ['Node.js', 'MongoDB', 'Redis'],
        preferredSkills: ['Kubernetes'],
        requiredEducationLevel: 'masters',
        applicationDeadline: new Date(Date.now() + 20 * 86400000).toISOString(),
      },
      ownerA,
    );
    assert.equal(j2.status, 201);
    secondOpenJobId = j2.data.job.id;
    await reqJson('POST', `/companies/${companyAId}/jobs/${secondOpenJobId}/submit`, {}, ownerA);

    const jDraft = await reqJson(
      'POST',
      `/companies/${companyAId}/jobs`,
      {
        title: 'Draft Security Engineer',
        description: 'Internal draft role that should never accept public candidate applications yet.',
        jobType: 'full-time',
        workMode: 'onsite',
        location: 'Pune',
        experienceLevel: 'mid',
        mandatorySkills: ['AppSec'],
      },
      ownerA,
    );
    assert.equal(jDraft.status, 201);
    draftJobId = jDraft.data.job.id;

    // Create a pending_approval job directly for guard check
    const pendingDoc = await ctx.stores.JobModel.create({
      companyId: new mongoose.Types.ObjectId(companyAId),
      createdBy: new mongoose.Types.ObjectId(ownerA.user.id),
      title: 'Pending Review Role',
      description: 'Waiting for admin approval and must reject applications.',
      jobType: 'full-time',
      workMode: 'remote',
      experienceLevel: 'junior',
      mandatorySkills: [{ name: 'JavaScript', normalizedName: 'javascript' }],
      status: 'pending_approval',
      approvalState: 'pending',
    });
    pendingJobId = String(pendingDoc._id);

    // Expired job (status open in DB but deadline in past so lazy deadlineService closes it)
    const expDoc = await ctx.stores.JobModel.create({
      companyId: new mongoose.Types.ObjectId(companyAId),
      createdBy: new mongoose.Types.ObjectId(ownerA.user.id),
      title: 'Expired Role',
      description: 'Deadline has passed and applications must be blocked automatically.',
      jobType: 'contract',
      workMode: 'remote',
      experienceLevel: 'mid',
      mandatorySkills: [{ name: 'React', normalizedName: 'react' }],
      status: 'open',
      approvalState: 'approved',
      applicationDeadline: new Date(Date.now() - 3600 * 1000),
      publishedAt: new Date(Date.now() - 86400 * 1000),
    });
    expiredJobId = String(expDoc._id);

    // Company B open job for isolation testing
    const jb = await reqJson(
      'POST',
      `/companies/${companyBId}/jobs`,
      {
        title: 'Beta Staff Architect',
        description: 'Architect systems at Beta Ventures independently from Alpha Systems.',
        jobType: 'full-time',
        workMode: 'remote',
        experienceLevel: 'senior',
        mandatorySkills: ['Go'],
      },
      ownerB,
    );
    assert.equal(jb.status, 201);
    companyBJobId = jb.data.job.id;
    await reqJson('POST', `/companies/${companyBId}/jobs/${companyBJobId}/submit`, {}, ownerB);
    await reqJson(
      'PATCH',
      `/admin/jobs/${companyBJobId}/review`,
      { decision: 'approved', reason: 'Approved Beta job' },
      adminSession,
    );

    // Seed CandidateProfile & Resumes (remember: no binary uploads in Phase 7)
    const profileA = await ctx.stores.CandidateProfileModel.findOne({
      userId: new mongoose.Types.ObjectId(candA.user.id),
    });
    profileA.headline = 'Full Stack MERN Developer';
    profileA.summary = 'Experienced with React, Node.js, and MongoDB systems.';
    profileA.skills = [
      { name: 'React', level: 'advanced', years: 3 },
      { name: 'Node.js', level: 'advanced', years: 3 },
      { name: 'TypeScript', level: 'intermediate', years: 2 },
    ];
    profileA.education = [
      { institution: 'NIT Trichy', degree: 'Bachelors in CS', fieldOfStudy: 'CSE', isCurrent: false },
    ];
    profileA.highestEducationLevel = 'bachelors';
    profileA.totalExperienceYears = 3;
    profileA.currentLocation = 'Bengaluru';
    profileA.preferredLocations = ['Bengaluru', 'Remote'];
    profileA.preferredWorkModes = ['hybrid', 'remote'];

    const resA = await ctx.stores.ResumeModel.create({
      candidateId: new mongoose.Types.ObjectId(candA.user.id),
      profileId: profileA._id,
      cloudinaryPublicId: 'private/resumes/alice_secret_public_id_v1',
      resourceType: 'raw',
      deliveryType: 'authenticated',
      fileName: 'alice_resume_v1.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 184320,
      version: 1,
      isActive: true,
    });
    candAResumeId = String(resA._id);
    profileA.activeResumeId = resA._id;
    await profileA.save();

    const profileB = await ctx.stores.CandidateProfileModel.findOne({
      userId: new mongoose.Types.ObjectId(candB.user.id),
    });
    profileB.headline = 'Junior Frontend Developer';
    profileB.skills = [{ name: 'HTML', level: 'intermediate', years: 1 }];
    profileB.education = [{ institution: 'State Univ', degree: 'Diploma in IT' }];
    profileB.highestEducationLevel = 'diploma';
    profileB.totalExperienceYears = 1;
    profileB.currentLocation = 'Chennai';
    profileB.preferredWorkModes = ['onsite'];
    await profileB.save();
  });

  after(() => {
    server?.closeAllConnections?.();
    server?.close();
  });

  it('1. warns about missing active resume and blocks submission until an active Resume reference exists, then submits successfully', async () => {
    // Bob initially has NO active resume
    const prepNoResume = await reqJson('GET', `/applications/prepare/${openJobId}`, undefined, candB);
    assert.equal(prepNoResume.status, 200);
    assert.equal(prepNoResume.data.hasActiveResume, false);
    assert.ok(prepNoResume.data.mediaUploadNotice.includes('media upload phase'));

    const blockedApply = await reqJson(
      'POST',
      '/applications',
      { jobId: openJobId, coverLetter: 'Looking forward to applying.' },
      candB,
    );
    assert.equal(blockedApply.status, 400);
    assert.equal(blockedApply.data.error?.code, 'RESUME_REQUIRED');

    // Create active Resume for Bob now so subsequent tests can use candBResumeId
    const profB = await ctx.stores.CandidateProfileModel.findOne({
      userId: new mongoose.Types.ObjectId(candB.user.id),
    });
    const resB = await ctx.stores.ResumeModel.create({
      candidateId: new mongoose.Types.ObjectId(candB.user.id),
      profileId: profB._id,
      cloudinaryPublicId: 'private/resumes/bob_secret_public_id_v1',
      resourceType: 'raw',
      deliveryType: 'authenticated',
      fileName: 'bob_resume_v1.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 98000,
      version: 1,
      isActive: true,
    });
    candBResumeId = String(resB._id);
    profB.activeResumeId = resB._id;
    await profB.save();

    // Alice prepares and submits to openJobId (100/100 match, eligible)
    const prepAlice = await reqJson('GET', `/applications/prepare/${openJobId}`, undefined, candA);
    assert.equal(prepAlice.status, 200);
    assert.equal(prepAlice.data.hasActiveResume, true);
    assert.equal(prepAlice.data.matchingPreview.totalScore, 100);
    assert.equal(prepAlice.data.eligibilityPreview.isEligible, true);

    const applyRes = await reqJson(
      'POST',
      '/applications',
      {
        jobId: openJobId,
        resumeId: candAResumeId,
        coverLetter: 'Excited to contribute React & Node.js skills to Alpha Systems.',
      },
      candA,
    );
    assert.equal(applyRes.status, 201);
    assert.equal(applyRes.data.application.status, 'applied');
    assert.equal(applyRes.data.application.isActive, true);
    assert.equal(applyRes.data.application.matchingSnapshot.totalScore, 100);
    assert.equal(applyRes.data.application.eligibilitySnapshot.isEligible, true);
    assert.equal(applyRes.data.application.resumeSnapshot.fileName, 'alice_resume_v1.pdf');
    assert.equal(applyRes.data.application.resumeSnapshot.cloudinaryPublicId, undefined);
    primaryAppId = applyRes.data.application.id;
  });

  it('2. rejects applications to draft, pending_approval, expired, and closed jobs', async () => {
    const rDraft = await reqJson('POST', '/applications', { jobId: draftJobId }, candA);
    assert.equal(rDraft.status, 400);
    assert.equal(rDraft.data.error?.code, 'JOB_NOT_OPEN');

    const rPending = await reqJson('POST', '/applications', { jobId: pendingJobId }, candA);
    assert.equal(rPending.status, 400);
    assert.equal(rPending.data.error?.code, 'JOB_NOT_OPEN');

    const rExpired = await reqJson('POST', '/applications', { jobId: expiredJobId }, candA);
    assert.equal(rExpired.status, 400);
    assert.equal(rExpired.data.error?.code, 'JOB_NOT_OPEN');
    const refreshedExpired = await ctx.stores.JobModel.findById(expiredJobId);
    assert.equal(refreshedExpired.status, 'expired');
  });

  it('3. prevents duplicate active applications (HTTP 409) and handles Mongo 11000 duplicate errors cleanly', async () => {
    const dupRes = await reqJson('POST', '/applications', { jobId: openJobId }, candA);
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.data.error?.code, 'DUPLICATE_APPLICATION');

    // Direct concurrency test where ApplicationModel bypasses pre-check and hits 11000 on create
    const mockAppModel = {
      findOne: () => ({ lean: async () => null, then: (res) => Promise.resolve(null).then(res) }),
      create: async () => {
        const err = new Error('E11000 duplicate key error');
        err.code = 11000;
        throw err;
      },
    };
    const raceService = createApplicationService({
      ApplicationModel: mockAppModel,
      JobModel: ctx.stores.JobModel,
      CompanyModel: ctx.stores.CompanyModel,
      CandidateProfileModel: ctx.stores.CandidateProfileModel,
      ResumeModel: ctx.stores.ResumeModel,
      UserModel: ctx.stores.UserModel,
      deadlineService: createJobDeadlineService({ JobModel: ctx.stores.JobModel }),
      auditService: { recordAudit: async () => {} },
      withTransaction: async (fn) => fn(null),
    });

    await assert.rejects(
      () => raceService.applyToJob({ candidateId: candA.user.id, jobId: openJobId }),
      (err) => err.statusCode === 409 && err.code === 'DUPLICATE_APPLICATION',
    );
  });

  it('4. supports warn-but-allow eligibility for non-matching candidates with exact deterministic weights', async () => {
    // Bob (HTML, Diploma, 1 yr, Chennai) applies to openJobId (React+Node.js, Bachelors, 2 yrs, Hybrid Bengaluru)
    const bobApply = await reqJson(
      'POST',
      '/applications',
      {
        jobId: openJobId,
        resumeId: candBResumeId,
        acknowledgedWarning: true,
        coverLetter: 'Applying despite gaps to learn on the team.',
      },
      candB,
    );
    assert.equal(bobApply.status, 201);
    const app = bobApply.data.application;
    assert.equal(app.eligibilitySnapshot.isEligible, false);
    assert.equal(app.eligibilitySnapshot.acknowledgedWarning, true);
    assert.ok(app.eligibilitySnapshot.warnings.length >= 2);
    // All 5 criteria weights sum to max 100: mandatory(50), preferred(20), exp(15), edu(10), loc(5)
    assert.equal(app.matchingSnapshot.breakdown.mandatorySkills, 0);
    assert.equal(app.matchingSnapshot.breakdown.preferredSkills, 0);
    assert.equal(app.matchingSnapshot.breakdown.experience, 8);
    assert.equal(app.matchingSnapshot.breakdown.education, 5);
    assert.equal(app.matchingSnapshot.breakdown.locationWorkMode, 0);
    assert.equal(app.matchingSnapshot.totalScore, 13);
    reviewTestAppId = app.id;
  });

  it('5. allows withdrawal and reapplication while preserving historical withdrawn snapshot & blocking reapplication after close', async () => {
    // Alice applies to secondOpenJobId, withdraws, reapplies, then closes job & blocks another reapply
    const firstSubmit = await reqJson(
      'POST',
      '/applications',
      { jobId: secondOpenJobId, coverLetter: 'Initial cover letter v1', acknowledgedWarning: true },
      candA,
    );
    assert.equal(firstSubmit.status, 201);
    const firstId = firstSubmit.data.application.id;

    const withdrawRes = await reqJson(
      'POST',
      `/applications/${firstId}/withdraw`,
      { reason: 'Updating cover letter before reapplying' },
      candA,
    );
    assert.equal(withdrawRes.status, 200);
    assert.equal(withdrawRes.data.application.status, 'withdrawn');
    assert.equal(withdrawRes.data.application.isActive, false);
    assert.ok(withdrawRes.data.application.withdrawnAt);

    // Cannot withdraw an already withdrawn application
    const doubleWithdraw = await reqJson(
      'POST',
      `/applications/${firstId}/withdraw`,
      { reason: 'Second attempt' },
      candA,
    );
    assert.equal(doubleWithdraw.status, 409);

    // Reapply while job is still open & unexpired
    const reapplyRes = await reqJson(
      'POST',
      '/applications',
      { jobId: secondOpenJobId, coverLetter: 'Updated cover letter v2', acknowledgedWarning: true },
      candA,
    );
    assert.equal(reapplyRes.status, 201);
    assert.notEqual(reapplyRes.data.application.id, firstId);
    assert.equal(reapplyRes.data.application.isActive, true);
    withdrawableAppId = reapplyRes.data.application.id;

    // Historical withdrawn record must remain preserved in candidate's list
    const histRes = await reqJson('GET', '/applications/mine?status=withdrawn', undefined, candA);
    assert.equal(histRes.status, 200);
    assert.ok(histRes.data.applications.some((a) => a.id === firstId && a.coverLetter === 'Initial cover letter v1'));

    // Close secondOpenJobId, withdraw active app, then verify reapplication is blocked
    await reqJson('POST', `/companies/${companyAId}/jobs/${secondOpenJobId}/close`, {}, ownerA);
    const withdrawAgain = await reqJson(
      'POST',
      `/applications/${withdrawableAppId}/withdraw`,
      { reason: 'Withdrawing from closed job' },
      candA,
    );
    assert.equal(withdrawAgain.status, 200);

    const blockedReapply = await reqJson(
      'POST',
      '/applications',
      { jobId: secondOpenJobId, coverLetter: 'Should fail on closed job' },
      candA,
    );
    assert.equal(blockedReapply.status, 400);
    assert.equal(blockedReapply.data.error?.code, 'JOB_NOT_OPEN');
  });

  it('6. guarantees immutable snapshots even after CandidateProfile, Resume, and Job mutate', async () => {
    // Mutate Alice's profile & archive her resume & update job title
    const profileA = await ctx.stores.CandidateProfileModel.findOne({
      userId: new mongoose.Types.ObjectId(candA.user.id),
    });
    profileA.headline = 'Changed Headline After Apply';
    profileA.totalExperienceYears = 9;
    profileA.skills = [{ name: 'Rust', level: 'expert', years: 5 }];
    await profileA.save();

    const resumeA = await ctx.stores.ResumeModel.findById(candAResumeId);
    resumeA.isActive = false;
    resumeA.archivedAt = new Date();
    resumeA.fileName = 'mutated_should_not_appear.pdf';
    await resumeA.save();

    const job = await ctx.stores.JobModel.findById(openJobId);
    job.title = 'Mutated Job Title After Apply';
    await job.save();

    const detail = await reqJson('GET', `/applications/${primaryAppId}`, undefined, candA);
    assert.equal(detail.status, 200);
    const snapApp = detail.data.application;
    assert.equal(snapApp.candidateProfileSnapshot.headline, 'Full Stack MERN Developer');
    assert.equal(snapApp.candidateProfileSnapshot.totalExperienceYears, 3);
    assert.equal(snapApp.resumeSnapshot.fileName, 'alice_resume_v1.pdf');
    assert.equal(snapApp.jobSnapshot.title, 'Senior Full Stack Engineer');
    assert.equal(snapApp.matchingSnapshot.totalScore, 100);
  });

  it('7. enforces candidate ownership and recruiter company/job isolation', async () => {
    // Bob cannot view or withdraw Alice's application
    const bobView = await reqJson('GET', `/applications/${primaryAppId}`, undefined, candB);
    assert.equal(bobView.status, 403);
    const bobWithdraw = await reqJson(
      'POST',
      `/applications/${primaryAppId}/withdraw`,
      { reason: 'Unauthorized' },
      candB,
    );
    assert.equal(bobWithdraw.status, 403);

    // Company B owner cannot access Company A applications or assign Company A hiring managers
    const crossList = await reqJson(
      'GET',
      `/companies/${companyAId}/applications`,
      undefined,
      ownerB,
    );
    assert.equal(crossList.status, 403);
    const crossDetail = await reqJson(
      'GET',
      `/companies/${companyAId}/applications/${primaryAppId}`,
      undefined,
      ownerB,
    );
    assert.equal(crossDetail.status, 403);
  });

  it('8. restricts Hiring Managers strictly to assigned jobs and rejects non-company assignments', async () => {
    // Reject non-company user
    const invalidAssign = await reqJson(
      'PATCH',
      `/companies/${companyAId}/jobs/${openJobId}/hiring-managers`,
      { hiringManagerIds: [candB.user.id] },
      ownerA,
    );
    assert.equal(invalidAssign.status, 400);

    // Hiring manager cannot assign hiring managers
    const hmAssignAttempt = await reqJson(
      'PATCH',
      `/companies/${companyAId}/jobs/${openJobId}/hiring-managers`,
      { hiringManagerIds: [hmAssigned.user.id] },
      hmAssigned,
    );
    assert.equal(hmAssignAttempt.status, 403);

    // Unassigned HM gets empty list and 403 on details
    const unList = await reqJson(
      'GET',
      `/companies/${companyAId}/applications`,
      undefined,
      hmUnassigned,
    );
    assert.equal(unList.status, 200);
    assert.equal(unList.data.applications.length, 0);

    const unDetail = await reqJson(
      'GET',
      `/companies/${companyAId}/applications/${primaryAppId}`,
      undefined,
      hmUnassigned,
    );
    assert.equal(unDetail.status, 403);
    assert.equal(unDetail.data.error?.code, 'HIRING_MANAGER_UNASSIGNED');

    // Owner assigns hmAssigned strictly to openJobId
    const assignOk = await reqJson(
      'PATCH',
      `/companies/${companyAId}/jobs/${openJobId}/hiring-managers`,
      { hiringManagerIds: [hmAssigned.user.id] },
      ownerA,
    );
    assert.equal(assignOk.status, 200);
    assert.deepEqual(assignOk.data.assignedHiringManagers, [hmAssigned.user.id]);

    // Assigned HM sees openJobId applications, still blocked on secondOpenJobId
    const hmList = await reqJson(
      'GET',
      `/companies/${companyAId}/applications`,
      undefined,
      hmAssigned,
    );
    assert.equal(hmList.status, 200);
    assert.ok(hmList.data.applications.every((a) => a.jobId === openJobId));

    const hmBlockedFilter = await reqJson(
      'GET',
      `/companies/${companyAId}/applications?jobId=${secondOpenJobId}`,
      undefined,
      hmAssigned,
    );
    assert.equal(hmBlockedFilter.status, 403);

    // Unassigned HM remains blocked
    const stillBlocked = await reqJson(
      'GET',
      `/companies/${companyAId}/applications/${primaryAppId}`,
      undefined,
      hmUnassigned,
    );
    assert.equal(stillBlocked.status, 403);
  });

  it('9. enforces pipeline state machine transitions and records status history accurately', async () => {
    // Recruiter cannot skip from applied straight to hired or set withdrawn
    const skipRes = await reqJson(
      'PATCH',
      `/companies/${companyAId}/applications/${primaryAppId}/status`,
      { status: 'hired', note: 'Trying invalid skip' },
      ownerA,
    );
    assert.equal(skipRes.status, 409);
    assert.equal(skipRes.data.error?.code, 'INVALID_STATUS_TRANSITION');

    const withdrawByRecruiter = await reqJson(
      'PATCH',
      `/companies/${companyAId}/applications/${primaryAppId}/status`,
      { status: 'withdrawn', note: 'Invalid actor status' },
      ownerA,
    );
    assert.equal(withdrawByRecruiter.status, 403);
    assert.equal(withdrawByRecruiter.data.error?.code, 'FORBIDDEN_TRANSITION');

    // Walk full valid pipeline: applied -> under_review -> shortlisted -> interview_scheduled -> offered -> hired
    const steps = ['under_review', 'shortlisted', 'interview_scheduled', 'offered', 'hired'];
    for (const nextStatus of steps) {
      const actor = nextStatus === 'under_review' ? hmAssigned : ownerA;
      const res = await reqJson(
        'PATCH',
        `/companies/${companyAId}/applications/${primaryAppId}/status`,
        { status: nextStatus, note: `Moved to ${nextStatus}` },
        actor,
      );
      assert.equal(res.status, 200);
      assert.equal(res.data.application.status, nextStatus);
    }

    // Verify full timeline history includes previousStatus and notes
    const appRes = await reqJson('GET', `/applications/${primaryAppId}`, undefined, candA);
    assert.equal(appRes.status, 200);
    const timeline = appRes.data.application.timeline;
    assert.equal(timeline.length, 6);
    assert.equal(timeline[1].previousStatus, 'applied');
    assert.equal(timeline[1].status, 'under_review');
    assert.equal(timeline[5].previousStatus, 'offered');
    assert.equal(timeline[5].status, 'hired');

    // Candidate cannot withdraw after hire (terminal)
    const postHireWithdraw = await reqJson(
      'POST',
      `/applications/${primaryAppId}/withdraw`,
      { reason: 'Too late' },
      candA,
    );
    assert.equal(postHireWithdraw.status, 409);

    // Reject path requires non-empty note
    const missingNoteReject = await reqJson(
      'PATCH',
      `/companies/${companyAId}/applications/${reviewTestAppId}/status`,
      { status: 'rejected', note: '' },
      ownerA,
    );
    assert.equal(missingNoteReject.status, 400);
    assert.equal(missingNoteReject.data.error?.code, 'REASON_REQUIRED');
  });

  it('10. validates and stores ApplicationReview feedback and enforces private note visibility', async () => {
    const badRating = await reqJson(
      'POST',
      `/companies/${companyAId}/applications/${reviewTestAppId}/reviews`,
      { rating: 8, recommendation: 'neutral' },
      ownerA,
    );
    assert.equal(badRating.status, 400);

    // Assigned HM creates a non-shared (private) review
    const hmReview = await reqJson(
      'POST',
      `/companies/${companyAId}/applications/${reviewTestAppId}/reviews`,
      {
        rating: 3,
        recommendation: 'neutral',
        criteriaScores: { technical: 2, experience: 3, cultureFit: 4 },
        privateNotes: 'Secret HM calibration note',
        isSharedWithTeam: false,
      },
      hmAssigned,
    );
    assert.equal(hmReview.status, 200);
    assert.equal(hmReview.data.review.privateNotes, 'Secret HM calibration note');

    // Owner viewing details sees masked privateNotes for non-shared review
    const ownerDetails = await reqJson(
      'GET',
      `/companies/${companyAId}/applications/${reviewTestAppId}`,
      undefined,
      ownerA,
    );
    assert.equal(ownerDetails.status, 200);
    assert.equal(ownerDetails.data.reviews.length, 1);
    assert.equal(ownerDetails.data.reviews[0].privateNotes, '[Private to reviewer]');

    // HM updates own review to shared
    const hmUpdate = await reqJson(
      'POST',
      `/companies/${companyAId}/applications/${reviewTestAppId}/reviews`,
      {
        rating: 4,
        recommendation: 'yes',
        privateNotes: 'Updated shared feedback',
        isSharedWithTeam: true,
      },
      hmAssigned,
    );
    assert.equal(hmUpdate.status, 200);
    assert.equal(hmUpdate.data.review.rating, 4);

    const ownerAfterShare = await reqJson(
      'GET',
      `/companies/${companyAId}/applications/${reviewTestAppId}`,
      undefined,
      ownerA,
    );
    assert.equal(ownerAfterShare.data.reviews.length, 1);
    assert.equal(ownerAfterShare.data.reviews[0].privateNotes, 'Updated shared feedback');
  });

  it('11. supports pagination, filtering, and score/date sorting for recruiter application lists', async () => {
    const scoreSorted = await reqJson(
      'GET',
      `/companies/${companyAId}/applications?jobId=${openJobId}&sort=score_desc&page=1&limit=1`,
      undefined,
      ownerA,
    );
    assert.equal(scoreSorted.status, 200);
    assert.equal(scoreSorted.data.applications.length, 1);
    assert.equal(scoreSorted.data.pagination.total, 2);
    assert.equal(scoreSorted.data.pagination.totalPages, 2);
    assert.equal(scoreSorted.data.applications[0].matchingSnapshot.totalScore, 100);

    const ineligibleOnly = await reqJson(
      'GET',
      `/companies/${companyAId}/applications?isEligible=false&search=bob`,
      undefined,
      ownerA,
    );
    assert.equal(ineligibleOnly.status, 200);
    assert.equal(ineligibleOnly.data.applications.length, 1);
    assert.equal(ineligibleOnly.data.applications[0].id, reviewTestAppId);
  });

  it('12. provides authorized resume metadata without exposing private Cloudinary IDs and writes audit logs', async () => {
    const resumeRes = await reqJson(
      'GET',
      `/companies/${companyAId}/applications/${primaryAppId}/resume`,
      undefined,
      hmAssigned,
    );
    assert.equal(resumeRes.status, 200);
    assert.equal(resumeRes.data.resume.authorizationStatus, 'authorized');
    assert.equal(resumeRes.data.resume.storageProvider, 'cloudinary_private');
    assert.equal(resumeRes.data.resume.fileName, 'alice_resume_v1.pdf');
    assert.equal(resumeRes.data.resume.cloudinaryPublicId, undefined);
    assert.equal(
      resumeRes.data.resume.downloadPath,
      `/api/companies/${companyAId}/applications/${primaryAppId}/resume/file`,
    );
    assert.equal(
      resumeRes.data.resume.deliveryNotice,
      'Authorized private resume delivery is active.',
    );

    // Unassigned HM cannot access resume
    const unauthResume = await reqJson(
      'GET',
      `/companies/${companyAId}/applications/${primaryAppId}/resume`,
      undefined,
      hmUnassigned,
    );
    assert.equal(unauthResume.status, 403);

    // Check critical AuditLog records exist
    const audits = await ctx.stores.AuditLogModel.find({}).lean();
    const actions = new Set(audits.map((a) => a.action));
    for (const expected of [
      'APPLICATION_SUBMITTED',
      'APPLICATION_WITHDRAWN',
      'JOB_HIRING_MANAGERS_UPDATED',
      'APPLICATION_DETAIL_VIEWED',
      'APPLICATION_RESUME_ACCESSED',
      'APPLICATION_STATUS_UPDATED',
      'APPLICATION_REVIEW_SAVED',
    ]) {
      assert.ok(actions.has(expected), `Expected audit action ${expected}`);
    }
  });
});
