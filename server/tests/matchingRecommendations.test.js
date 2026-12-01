import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Router } from 'express';
import mongoose from 'mongoose';

process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_chars_minimum_ok';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_chars_minimum_ok';

const { createApp } = await import('../src/app.js');
const { createAdminCompanyController } = await import('../src/controllers/adminCompanyController.js');
const { createAdminJobController } = await import('../src/controllers/adminJobController.js');
const { createAdminPhase9Controller } = await import('../src/controllers/adminPhase9Controller.js');
const { createAuthController } = await import('../src/controllers/authController.js');
const { createCandidateApplicationController } = await import(
  '../src/controllers/candidateApplicationController.js'
);
const { createCandidateController } = await import('../src/controllers/candidateController.js');
const { createCandidateMatchingController } = await import(
  '../src/controllers/candidateMatchingController.js'
);
const { createCompanyController } = await import('../src/controllers/companyController.js');
const { createPublicJobController } = await import('../src/controllers/publicJobController.js');
const { createRecruiterJobController } = await import('../src/controllers/recruiterJobController.js');
const { createSkillController } = await import('../src/controllers/skillController.js');
const { createAuthMiddlewares } = await import('../src/middleware/authMiddleware.js');
const { createAdminRoutes } = await import('../src/routes/adminRoutes.js');
const { createApplicationRoutes } = await import('../src/routes/applicationRoutes.js');
const { createCandidateRoutes } = await import('../src/routes/candidateRoutes.js');
const { createCompanyRoutes } = await import('../src/routes/companyRoutes.js');
const { createPublicJobRoutes } = await import('../src/routes/publicJobRoutes.js');
const { createSkillRoutes } = await import('../src/routes/skillRoutes.js');
const { createApplicationService } = await import('../src/services/applicationService.js');
const { createAuditService } = await import('../src/services/auditService.js');
const { createAuthService } = await import('../src/services/authService.js');
const { createCandidateMediaService } = await import('../src/services/candidateMediaService.js');
const { createCompanyMemberService } = await import('../src/services/companyMemberService.js');
const { createCompanyService } = await import('../src/services/companyService.js');
const { createCompanyVerificationService } = await import(
  '../src/services/companyVerificationService.js'
);
const { createJobDeadlineService } = await import('../src/services/jobDeadlineService.js');
const { createJobModerationService } = await import('../src/services/jobModerationService.js');
const { createJobService } = await import('../src/services/jobService.js');
const { createLearningResourceService } = await import(
  '../src/services/learningResourceService.js'
);
const { evaluateMatchingAndEligibility } = await import(
  '../src/services/matchingAndEligibilityService.js'
);
const { createPublicJobService } = await import('../src/services/publicJobService.js');
const { createRecommendationService } = await import(
  '../src/services/recommendationService.js'
);
const { createSessionService } = await import('../src/services/sessionService.js');
const { createSkillGapService } = await import('../src/services/skillGapService.js');
const { createSkillService } = await import('../src/services/skillService.js');
const { hashPassword } = await import('../src/utils/password.js');
const { formatCookieHeader, InMemoryModel, parseCookies } = await import(
  './helpers/inMemoryStore.js'
);

class Phase9InMemoryModel extends InMemoryModel {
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
    const stamped = items.map((item) => ({
      createdAt: item.createdAt || now,
      updatedAt: item.updatedAt || now,
      ...item,
    }));
    return super.create(isArray ? stamped : stamped[0]);
  }

  async deleteOne(query = {}) {
    const idx = this.docs.findIndex((doc) =>
      Object.entries(query).every(([k, v]) => String(doc[k]) === String(v)),
    );
    if (idx < 0) return { deletedCount: 0 };
    this.docs.splice(idx, 1);
    return { deletedCount: 1 };
  }
}

const buildPhase9Server = () => {
  const UserModel = new Phase9InMemoryModel();
  const CandidateProfileModel = new Phase9InMemoryModel();
  const ResumeModel = new Phase9InMemoryModel();
  const SkillModel = new Phase9InMemoryModel();
  const CustomSkillRequestModel = new Phase9InMemoryModel();
  const LearningResourceModel = new Phase9InMemoryModel();
  const CandidateLearningItemModel = new Phase9InMemoryModel();
  const JobMatchRecommendationModel = new Phase9InMemoryModel();
  const CompanyModel = new Phase9InMemoryModel();
  const MembershipModel = new Phase9InMemoryModel();
  const InvitationModel = new Phase9InMemoryModel();
  const TransferModel = new Phase9InMemoryModel();
  const VerificationRequestModel = new Phase9InMemoryModel();
  const JobModel = new Phase9InMemoryModel();
  const JobApprovalModel = new Phase9InMemoryModel();
  const JobEditRequestModel = new Phase9InMemoryModel();
  const ApplicationModel = new Phase9InMemoryModel();
  const SessionModel = new Phase9InMemoryModel();
  const SecurityEventModel = new Phase9InMemoryModel();
  const AuditLogModel = new Phase9InMemoryModel();
  const AdminLogModel = new Phase9InMemoryModel();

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

  const deadlineService = createJobDeadlineService({ JobModel });

  const recommendationService = createRecommendationService({
    JobMatchRecommendationModel,
    JobModel,
    CompanyModel,
    CandidateProfileModel,
    ApplicationModel,
    SkillModel,
    deadlineService,
  });

  const skillService = createSkillService({
    SkillModel,
    CustomSkillRequestModel,
    auditService,
    withTransaction: noTx,
  });

  const skillGapService = createSkillGapService({
    CandidateProfileModel,
    JobModel,
    CompanyModel,
    LearningResourceModel,
    SkillModel,
    deadlineService,
  });

  const learningResourceService = createLearningResourceService({
    LearningResourceModel,
    CandidateLearningItemModel,
    SkillModel,
    skillGapService,
    auditService,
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
    recommendationService,
    auditService,
    withTransaction: noTx,
  });

  const jobService = createJobService({
    JobModel,
    CompanyModel,
    JobApprovalModel,
    JobEditRequestModel,
    recommendationService,
    auditService,
    withTransaction: noTx,
  });
  const moderationService = createJobModerationService({
    JobModel,
    CompanyModel,
    JobApprovalModel,
    JobEditRequestModel,
    recommendationService,
    auditService,
    withTransaction: noTx,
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
    '/candidate',
    createCandidateRoutes({
      controller: createCandidateController({ candidateMediaService }),
      matchingController: createCandidateMatchingController({
        recommendationService,
        skillGapService,
        learningResourceService,
      }),
      authenticate,
      requireVerifiedEmail,
      authorizeRoles,
      uploadLimiter: noopLimiter,
      downloadLimiter: noopLimiter,
    }),
  );
  apiRouter.use(
    '/skills',
    createSkillRoutes({
      controller: createSkillController({ skillService }),
      authenticate,
      requireVerifiedEmail,
      authorizeRoles,
    }),
  );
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
      mediaUploadLimiter: noopLimiter,
      mediaDownloadLimiter: noopLimiter,
    }),
  );
  apiRouter.use(
    '/admin',
    createAdminRoutes({
      controller: createAdminCompanyController({ verificationService, companyService }),
      jobController: createAdminJobController({ moderationService, deadlineService }),
      phase9Controller: createAdminPhase9Controller({ skillService, learningResourceService }),
      authenticate,
      requireVerifiedEmail,
      authorizeRoles,
      downloadLimiter: noopLimiter,
    }),
  );
  apiRouter.use('/jobs', createPublicJobRoutes({ controller: createPublicJobController({ publicJobService, companyService }) }));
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

  const app = createApp({ customApiRouter: apiRouter, enableGlobalLimiter: false });
  return {
    app,
    stores: {
      UserModel,
      CandidateProfileModel,
      ResumeModel,
      SkillModel,
      CustomSkillRequestModel,
      LearningResourceModel,
      CandidateLearningItemModel,
      JobMatchRecommendationModel,
      CompanyModel,
      JobModel,
      ApplicationModel,
      AuditLogModel,
    },
    sentEmails,
  };
};

describe('Phase 9 Deterministic Matching, Recommendations, Skill Gaps & Learning Suite (In-Memory)', () => {
  let server;
  let baseUrl;
  let ctx;

  let ownerA;
  let ownerUnverified;
  let adminSession;
  let candA;
  let candIncomplete;

  let companyAId;
  let companyUnverifiedId;

  let appliedJobId;
  let highMatchJobId;
  let lowScoreJobId;
  let closedJobId;
  let expiredJobId;
  let draftJobId;
  let candAResumeId;

  let graphqlSkillReqId;
  let nodeResourceId;
  let archivedResourceId;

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
    ctx = buildPhase9Server();
    server = await new Promise((resolve) => {
      const s = ctx.app.listen(0, '127.0.0.1', () => resolve(s));
    });
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;

    ownerA = await createVerifiedUser({
      role: 'recruiter',
      name: 'Owner Alpha',
      email: 'ownera@match.test',
      companyName: 'Match Corp',
    });
    ownerUnverified = await createVerifiedUser({
      role: 'recruiter',
      name: 'Pending Owner',
      email: 'pending@match.test',
      companyName: 'Pending Corp',
    });
    candA = await createVerifiedUser({
      role: 'candidate',
      name: 'Alice Candidate',
      email: 'alice@match.test',
    });
    candIncomplete = await createVerifiedUser({
      role: 'candidate',
      name: 'Blank Profile',
      email: 'blank@match.test',
    });

    await ctx.stores.UserModel.create({
      name: 'Admin User',
      email: 'admin@match.test',
      passwordHash: await hashPassword('AdminPass123'),
      role: 'admin',
      accountStatus: 'active',
      isEmailVerified: true,
    });
    const adminCsrf = await getCsrf();
    const adminLogin = await reqJson(
      'POST',
      '/auth/login',
      { email: 'admin@match.test', password: 'AdminPass123' },
      adminCsrf,
    );
    adminSession = { csrfToken: adminCsrf.csrfToken, cookies: adminLogin.cookies };

    companyAId = (await reqJson('GET', '/companies/mine', undefined, ownerA)).data.companies[0].id;
    companyUnverifiedId = (await reqJson('GET', '/companies/mine', undefined, ownerUnverified)).data.companies[0].id;

    // Verify Company A and make it trusted via approving its 1st job
    const compA = await ctx.stores.CompanyModel.findById(companyAId);
    compA.verificationStatus = 'verified';
    await compA.save();

    // Seed standard skills (including alias JS -> JavaScript)
    await reqJson(
      'POST',
      '/admin/skills',
      { name: 'JavaScript', category: 'language', aliases: ['js', 'ecmascript'] },
      adminSession,
    );
    await reqJson(
      'POST',
      '/admin/skills',
      { name: 'Node.js', category: 'backend', aliases: ['nodejs'] },
      adminSession,
    );
    await reqJson('POST', '/admin/skills', { name: 'React', category: 'frontend' }, adminSession);
    await reqJson('POST', '/admin/skills', { name: 'Docker', category: 'devops' }, adminSession);

    // Seed Alice's profile & resume
    await reqJson(
      'PATCH',
      '/candidate/profile',
      {
        headline: 'Full Stack Developer',
        totalExperienceYears: 3,
        highestEducationLevel: 'bachelors',
        currentLocation: 'Bengaluru',
        preferredLocations: ['Bengaluru', 'Remote'],
        preferredWorkModes: ['hybrid', 'remote'],
        skills: [
          { name: 'JS' }, // Alias matching JavaScript!
          { name: 'react' },
          { name: 'CustomLocalSkill' },
        ],
      },
      candA,
    );

    const profA = await ctx.stores.CandidateProfileModel.findOne({
      userId: new mongoose.Types.ObjectId(candA.user.id),
    });
    const resDoc = await ctx.stores.ResumeModel.create({
      candidateId: new mongoose.Types.ObjectId(candA.user.id),
      profileId: profA._id,
      cloudinaryPublicId: 'private/resumes/alice_v1',
      resourceType: 'raw',
      deliveryType: 'authenticated',
      fileName: 'alice_cv.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 120000,
      version: 1,
      isActive: true,
    });
    candAResumeId = String(resDoc._id);
    profA.activeResumeId = resDoc._id;
    await profA.save();

    // Create 1st job (appliedJobId) & approve to unlock trusted publishing
    const createOpenJob = async (body, approve = false) => {
      const created = await reqJson('POST', `/companies/${companyAId}/jobs`, body, ownerA);
      const id = created.data.job.id;
      await reqJson('POST', `/companies/${companyAId}/jobs/${id}/submit`, {}, ownerA);
      if (approve) {
        await reqJson(
          'PATCH',
          `/admin/jobs/${id}/review`,
          { decision: 'approved', reason: 'First approved job' },
          adminSession,
        );
      }
      return id;
    };

    appliedJobId = await createOpenJob(
      {
        title: 'Applied Senior Frontend',
        description: 'Frontend role Alice will apply to immediately so recommendations exclude it.',
        jobType: 'full-time',
        workMode: 'remote',
        experienceLevel: 'mid',
        mandatorySkills: ['React'],
      },
      true,
    );

    await reqJson(
      'POST',
      '/applications',
      { jobId: appliedJobId, resumeId: candAResumeId },
      candA,
    );

    // High match job (React + JavaScript, 2+ yrs, bachelors, hybrid Bengaluru -> 80+ pts)
    highMatchJobId = await createOpenJob({
      title: 'Senior Full Stack Match',
      description: 'Requires React, JavaScript and prefers Node.js for scalable UI and API work.',
      jobType: 'full-time',
      workMode: 'hybrid',
      location: 'Bengaluru',
      experienceLevel: 'mid',
      minExperienceYears: 2,
      requiredEducationLevel: 'bachelors',
      mandatorySkills: ['React', 'JavaScript'],
      preferredSkills: ['Node.js', 'Docker'],
    });

    // Low score job (< 40 pts: Go + Rust + Kubernetes + 8 yrs + doctorate + onsite Berlin)
    lowScoreJobId = await createOpenJob({
      title: 'Principal Systems Architect',
      description: 'Low score role requiring Go, Rust, and Doctorate in Berlin.',
      jobType: 'full-time',
      workMode: 'onsite',
      location: 'Berlin',
      experienceLevel: 'senior',
      minExperienceYears: 10,
      requiredEducationLevel: 'doctorate',
      mandatorySkills: ['Go', 'Rust'],
      preferredSkills: ['Kubernetes'],
    });

    // Additional 10 open qualifying jobs (React -> >= 70 pts) to test TOP 10 cap
    for (let i = 1; i <= 10; i += 1) {
      await createOpenJob({
        title: `React Engineer #${i}`,
        description: 'Additional open React role for top-10 ranking and tie-breaker verification.',
        jobType: 'full-time',
        workMode: 'remote',
        experienceLevel: 'mid',
        minExperienceYears: 1,
        mandatorySkills: ['React', ...(i <= 3 ? ['Node.js'] : [])],
        preferredSkills: i % 2 === 0 ? ['Docker'] : [],
      });
    }

    // Excluded jobs: closed, expired, draft, and unverified-company open job
    closedJobId = await createOpenJob({
      title: 'Closed React Role',
      description: 'Must be excluded after close.',
      jobType: 'full-time',
      workMode: 'remote',
      mandatorySkills: ['React'],
    });
    await reqJson('POST', `/companies/${companyAId}/jobs/${closedJobId}/close`, {}, ownerA);

    const expDoc = await ctx.stores.JobModel.create({
      companyId: new mongoose.Types.ObjectId(companyAId),
      createdBy: new mongoose.Types.ObjectId(ownerA.user.id),
      title: 'Expired React Job',
      description: 'Past deadline role that must be excluded automatically.',
      jobType: 'full-time',
      workMode: 'remote',
      mandatorySkills: [{ name: 'React', normalizedName: 'react' }],
      status: 'open',
      approvalState: 'approved',
      visibility: 'public',
      applicationDeadline: new Date(Date.now() - 3600000),
      publishedAt: new Date(Date.now() - 86400000),
    });
    expiredJobId = String(expDoc._id);

    const draftRes = await reqJson(
      'POST',
      `/companies/${companyAId}/jobs`,
      {
        title: 'Hidden Draft Role',
        description: 'Draft role that must stay hidden from recommendations.',
        jobType: 'full-time',
        workMode: 'remote',
        mandatorySkills: ['React'],
      },
      ownerA,
    );
    draftJobId = draftRes.data.job.id;

    // Unverified company job (status open in store but company pending)
    await ctx.stores.JobModel.create({
      companyId: new mongoose.Types.ObjectId(companyUnverifiedId),
      createdBy: new mongoose.Types.ObjectId(ownerUnverified.user.id),
      title: 'Unverified Company Role',
      description: 'Must never appear publicly or in recommendations.',
      jobType: 'full-time',
      workMode: 'remote',
      mandatorySkills: [{ name: 'React', normalizedName: 'react' }],
      status: 'open',
      approvalState: 'approved',
      visibility: 'public',
      publishedAt: new Date(),
    });
  });

  after(() => {
    server?.closeAllConnections?.();
    server?.close();
  });

  it('1. computes exact 50/20/15/10/5 weights, awards full points for empty categories, handles duplicates/aliases, and separates eligibility', () => {
    const aliasMap = new Map([
      ['js', 'javascript'],
      ['javascript', 'javascript'],
    ]);

    // Empty job requirements -> full 100 pts & eligible, no weight redistribution
    const emptySpec = evaluateMatchingAndEligibility({
      profile: { totalExperienceYears: 0, highestEducationLevel: 'none', skills: [] },
      job: { mandatorySkills: [], preferredSkills: [], workMode: 'unspecified' },
      skillAliasMap: aliasMap,
    });
    assert.equal(emptySpec.matchingSnapshot.totalScore, 100);
    assert.deepEqual(emptySpec.matchingSnapshot.breakdown, {
      mandatorySkills: 50,
      preferredSkills: 20,
      experience: 15,
      education: 10,
      locationWorkMode: 5,
    });
    assert.equal(emptySpec.matchingSnapshot.unspecifiedFullPointCategories.length, 5);
    assert.equal(emptySpec.eligibilityStatus, 'eligible');

    // Duplicate & mixed-case skills on job + alias match -> no double counting
    const dupEval = evaluateMatchingAndEligibility({
      profile: {
        totalExperienceYears: 1,
        highestEducationLevel: 'bachelors',
        preferredWorkModes: ['remote'],
        skills: [{ name: 'js' }, { name: 'JAVASCRIPT' }],
      },
      job: {
        mandatorySkills: [
          { name: 'JavaScript', normalizedName: 'javascript' },
          { name: 'javascript', normalizedName: 'javascript' },
          { name: 'Node.js', normalizedName: 'node.js' },
        ],
        preferredSkills: [],
        minExperienceYears: 2,
        requiredEducationLevel: 'bachelors',
        workMode: 'remote',
      },
      skillAliasMap: aliasMap,
    });
    // Mandatory: 1 of 2 unique (50 * 1 / 2 = 25), Preferred: unspecified = 20, Exp: round(15*1/2)=8, Edu: 10, Loc: 5 -> 68
    assert.equal(dupEval.matchingSnapshot.breakdown.mandatorySkills, 25);
    assert.equal(dupEval.matchingSnapshot.breakdown.preferredSkills, 20);
    assert.equal(dupEval.matchingSnapshot.breakdown.experience, 8);
    assert.equal(dupEval.matchingSnapshot.breakdown.education, 10);
    assert.equal(dupEval.matchingSnapshot.breakdown.locationWorkMode, 5);
    assert.equal(dupEval.matchingSnapshot.totalScore, 68);
    assert.equal(dupEval.eligibilitySnapshot.isEligible, false);
    assert.equal(dupEval.eligibilityStatus, 'partially_eligible');
    assert.ok(dupEval.explanations.mandatorySkills.includes('1 of 2'));

    // Candidate fails every specified check -> not_eligible
    const noneEval = evaluateMatchingAndEligibility({
      profile: { totalExperienceYears: 0, highestEducationLevel: 'none', skills: [] },
      job: {
        mandatorySkills: [{ name: 'Rust', normalizedName: 'rust' }],
        minExperienceYears: 5,
        requiredEducationLevel: 'doctorate',
      },
    });
    assert.equal(noneEval.eligibilitySnapshot.isEligible, false);
    assert.equal(noneEval.eligibilityStatus, 'not_eligible');
  });

  it('2. returns candidate match breakdown for a single open job without exposing unverified/closed jobs', async () => {
    const res = await reqJson('GET', `/candidate/matches/${highMatchJobId}`, undefined, candA);
    assert.equal(res.status, 200);
    // React + JavaScript (50) + 0/2 preferred (0) + 3>=2 exp (15) + bachelors (10) + hybrid Bengaluru (5) = 80
    assert.equal(res.data.match.totalScore, 80);
    assert.equal(res.data.match.eligibility.isEligible, true);
    assert.equal(res.data.match.eligibility.status, 'eligible');
    assert.deepEqual(res.data.match.matchedMandatorySkills, ['React', 'JavaScript']);
    assert.deepEqual(res.data.match.missingPreferredSkills, ['Node.js', 'Docker']);
    assert.ok(res.data.match.explanations.mandatorySkills);

    const hiddenMatch = await reqJson('GET', `/candidate/matches/${draftJobId}`, undefined, candA);
    assert.equal(hiddenMatch.status, 404);
  });

  it('3. enforces top-10 recommendation limit, default threshold 40, exclusions, deterministic ranking, incomplete profiles & cache refresh', async () => {
    // First call computes & caches
    const rec1 = await reqJson('GET', '/candidate/recommendations', undefined, candA);
    assert.equal(rec1.status, 200);
    assert.equal(rec1.data.meta.fromCache, false);
    assert.equal(rec1.data.meta.minScore, 40);
    assert.equal(rec1.data.recommendations.length, 10);
    const ids = rec1.data.recommendations.map((r) => r.job.id);
    assert.ok(!ids.includes(appliedJobId));
    assert.ok(!ids.includes(lowScoreJobId));
    assert.ok(!ids.includes(closedJobId));
    assert.ok(!ids.includes(expiredJobId));
    assert.ok(!ids.includes(draftJobId));
    // Verify descending deterministic ordering
    for (let i = 1; i < rec1.data.recommendations.length; i += 1) {
      assert.ok(rec1.data.recommendations[i - 1].totalScore >= rec1.data.recommendations[i].totalScore);
    }

    // Second call uses cache directly
    const rec2 = await reqJson('GET', '/candidate/recommendations', undefined, candA);
    assert.equal(rec2.status, 200);
    assert.equal(rec2.data.meta.fromCache, true);

    // Lowering threshold minScore=0 reveals lowScoreJobId when limit allows or shows increased totalMatchingThreshold
    const recAll = await reqJson('GET', '/candidate/recommendations?minScore=0', undefined, candA);
    assert.equal(recAll.status, 200);
    assert.ok(recAll.data.meta.totalMatchingThreshold > rec1.data.meta.totalMatchingThreshold);

    // Updating candidate skills invalidates cache (isStale = true) and recalculates cleanly
    await reqJson(
      'PATCH',
      '/candidate/profile',
      { skills: [{ name: 'JS' }, { name: 'react' }, { name: 'Node.js' }, { name: 'CustomLocalSkill' }] },
      candA,
    );
    const staleDocs = await ctx.stores.JobMatchRecommendationModel.find({
      candidateId: new mongoose.Types.ObjectId(candA.user.id),
    }).lean();
    assert.ok(staleDocs.every((d) => d.isStale === true));

    const recAfterEdit = await reqJson('GET', '/candidate/recommendations', undefined, candA);
    assert.equal(recAfterEdit.status, 200);
    assert.equal(recAfterEdit.data.meta.fromCache, false);
    // highMatchJobId score jumps from 80 -> 90 now that Node.js preferred skill matches!
    const refreshedHigh = recAfterEdit.data.recommendations.find((r) => r.job.id === highMatchJobId);
    assert.equal(refreshedHigh.totalScore, 90);

    // Historical application snapshot on appliedJobId remains completely unchanged!
    const histApp = await ctx.stores.ApplicationModel.findOne({
      candidateId: new mongoose.Types.ObjectId(candA.user.id),
      jobId: new mongoose.Types.ObjectId(appliedJobId),
    });
    assert.equal(histApp.matchingSnapshot.matchedPreferredSkills.length, 0);

    // Incomplete profile handled gracefully
    const blankRec = await reqJson('GET', '/candidate/recommendations', undefined, candIncomplete);
    assert.equal(blankRec.status, 200);
    assert.equal(blankRec.data.meta.incompleteProfile, true);

    // Dismissing a recommendation hides it across refresh
    const dismissRes = await reqJson(
      'POST',
      `/candidate/recommendations/${highMatchJobId}/dismiss`,
      {},
      candA,
    );
    assert.equal(dismissRes.status, 200);
    const afterDismiss = await reqJson(
      'POST',
      '/candidate/recommendations/refresh',
      {},
      candA,
    );
    assert.ok(!afterDismiss.data.recommendations.some((r) => r.job.id === highMatchJobId));
  });

  it('4. manages LearningResources (Admin-only CRUD) & computes prioritized Skill Gap Analysis + Learning Progress without duplicates', async () => {
    // Candidate cannot access Admin learning resource endpoints
    const unauthCreate = await reqJson(
      'POST',
      '/admin/learning-resources',
      { title: 'Fake', provider: 'X', url: 'https://example.com', skillNames: ['docker'] },
      candA,
    );
    assert.equal(unauthCreate.status, 403);

    // Reject invalid external URL
    const badUrl = await reqJson(
      'POST',
      '/admin/learning-resources',
      { title: 'Bad Link', provider: 'X', url: 'ftp://invalid.test', skillNames: ['docker'] },
      adminSession,
    );
    assert.equal(badUrl.status, 400);

    // Admin creates published resource for Docker & archived resource
    const res1 = await reqJson(
      'POST',
      '/admin/learning-resources',
      {
        title: 'Docker Official Getting Started',
        provider: 'Docker Docs',
        url: 'https://docs.docker.com/get-started/',
        skillNames: ['Docker'],
        resourceType: 'documentation',
        difficulty: 'beginner',
        estimatedHours: 4,
      },
      adminSession,
    );
    assert.equal(res1.status, 201);
    nodeResourceId = res1.data.resource.id;

    const resArchived = await reqJson(
      'POST',
      '/admin/learning-resources',
      {
        title: 'Archived Rust Guide',
        provider: 'Old Site',
        url: 'https://example.com/rust-old',
        skillNames: ['Rust'],
        isActive: false,
      },
      adminSession,
    );
    archivedResourceId = resArchived.data.resource.id;

    // Skill gap analysis for Alice (has JS, React, Node.js -> missing Docker, Go, Rust, Kubernetes)
    const gapRes = await reqJson('GET', '/candidate/skill-gaps', undefined, candA);
    assert.equal(gapRes.status, 200);
    const dockerGap = gapRes.data.gaps.find((g) => g.skill === 'docker');
    const rustGap = gapRes.data.gaps.find((g) => g.skill === 'rust');
    assert.ok(dockerGap);
    assert.equal(dockerGap.learningResources.length, 1);
    assert.equal(dockerGap.learningResources[0].id, nodeResourceId);
    // Rust has only archived resource -> honest empty array, no fabricated resource
    assert.ok(rustGap);
    assert.equal(rustGap.learningResources.length, 0);

    // Incomplete profile still gets meaningful demand gaps
    const blankGap = await reqJson('GET', '/candidate/skill-gaps', undefined, candIncomplete);
    assert.equal(blankGap.status, 200);
    assert.equal(blankGap.data.incompleteProfile, true);
    assert.ok(blankGap.data.gaps.length > 0);
    assert.equal(blankGap.data.gaps[0].skill, 'react'); // Most demanded mandatory skill across open jobs!

    // Candidate saves published resource, blocked from duplicate & archived saves
    const saveOk = await reqJson(
      'POST',
      '/candidate/learning-items',
      { resourceId: nodeResourceId, targetSkillName: 'Docker', notes: 'Start tonight' },
      candA,
    );
    assert.equal(saveOk.status, 201);
    const itemId = saveOk.data.item.id;

    const dupSave = await reqJson(
      'POST',
      '/candidate/learning-items',
      { resourceId: nodeResourceId },
      candA,
    );
    assert.equal(dupSave.status, 409);
    assert.equal(dupSave.data.error?.code, 'ALREADY_SAVED');

    const saveArchived = await reqJson(
      'POST',
      '/candidate/learning-items',
      { resourceId: archivedResourceId },
      candA,
    );
    assert.equal(saveArchived.status, 404);

    // Progress updates + ownership isolation
    const foreignUpdate = await reqJson(
      'PATCH',
      `/candidate/learning-items/${itemId}`,
      { status: 'completed' },
      candIncomplete,
    );
    assert.equal(foreignUpdate.status, 403);

    const completeOk = await reqJson(
      'PATCH',
      `/candidate/learning-items/${itemId}`,
      { status: 'completed', notes: 'Finished guide' },
      candA,
    );
    assert.equal(completeOk.status, 200);
    assert.equal(completeOk.data.item.progressPercent, 100);
    assert.ok(completeOk.data.item.completedAt);
  });

  it('5. manages standardized Skills, CustomSkillRequest submission/review, and preserves existing profiles safely', async () => {
    // Public skill lookup supports search
    const lookup = await reqJson('GET', '/skills?q=script');
    assert.equal(lookup.status, 200);
    assert.ok(lookup.data.skills.some((s) => s.normalizedName === 'javascript'));

    // Duplicate normalized skill creation blocked
    const dupSkill = await reqJson(
      'POST',
      '/admin/skills',
      { name: '  REACT ', category: 'frontend' },
      adminSession,
    );
    assert.equal(dupSkill.status, 409);

    // Request already-standardized skill alias -> blocked 409
    const existingAliasReq = await reqJson(
      'POST',
      '/skills/requests',
      { requestedName: 'js', category: 'language' },
      candA,
    );
    assert.equal(existingAliasReq.status, 409);

    // Submit valid custom skill request for GraphQL + another for ReactJS (to merge)
    const req1 = await reqJson(
      'POST',
      '/skills/requests',
      { requestedName: 'GraphQL', category: 'api', justification: 'Used in modern API jobs.' },
      candA,
    );
    assert.equal(req1.status, 201);
    graphqlSkillReqId = req1.data.request.id;

    // Duplicate pending request blocked
    const dupReq = await reqJson(
      'POST',
      '/skills/requests',
      { requestedName: 'graphql' },
      candA,
    );
    assert.equal(dupReq.status, 409);

    // Approve GraphQL -> adds Skill, does NOT alter candIncomplete or candA profiles silently
    const profileSnapshotBefore = JSON.stringify(
      await ctx.stores.CandidateProfileModel.findOne({
        userId: new mongoose.Types.ObjectId(candA.user.id),
      }).lean(),
    );

    const approveReq = await reqJson(
      'PATCH',
      `/admin/skill-requests/${graphqlSkillReqId}/review`,
      { decision: 'approved', reviewNote: 'Standard API query language approved.' },
      adminSession,
    );
    assert.equal(approveReq.status, 200);
    assert.equal(approveReq.data.skill.normalizedName, 'graphql');

    const profileSnapshotAfter = JSON.stringify(
      await ctx.stores.CandidateProfileModel.findOne({
        userId: new mongoose.Types.ObjectId(candA.user.id),
      }).lean(),
    );
    assert.equal(profileSnapshotAfter, profileSnapshotBefore);

    // Verify Admin AuditLogs captured governance actions
    const audits = await ctx.stores.AuditLogModel.find({}).lean();
    const actions = new Set(audits.map((a) => a.action));
    assert.ok(actions.has('SKILL_CREATED'));
    assert.ok(actions.has('LEARNING_RESOURCE_CREATED'));
    assert.ok(actions.has('CUSTOM_SKILL_APPROVED'));
  });
});
