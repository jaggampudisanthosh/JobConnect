import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Router } from 'express';

process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_chars_minimum_ok';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_chars_minimum_ok';

const { createApp } = await import('../src/app.js');
const { createAdminCompanyController } = await import('../src/controllers/adminCompanyController.js');
const { createAuthController } = await import('../src/controllers/authController.js');
const { createCompanyController } = await import('../src/controllers/companyController.js');
const { createAuthMiddlewares } = await import('../src/middleware/authMiddleware.js');
const { createAdminRoutes } = await import('../src/routes/adminRoutes.js');
const { createCompanyRoutes } = await import('../src/routes/companyRoutes.js');
const { createAuditService } = await import('../src/services/auditService.js');
const { createAuthService } = await import('../src/services/authService.js');
const { createCompanyMemberService } = await import('../src/services/companyMemberService.js');
const { createCompanyService } = await import('../src/services/companyService.js');
const { createCompanyVerificationService } = await import(
  '../src/services/companyVerificationService.js'
);
const { createSessionService } = await import('../src/services/sessionService.js');
const { hashPassword } = await import('../src/utils/password.js');
const { formatCookieHeader, InMemoryModel, parseCookies } = await import(
  './helpers/inMemoryStore.js'
);

const buildPhase5TestServer = () => {
  const UserModel = new InMemoryModel();
  const CandidateProfileModel = new InMemoryModel();
  const CompanyModel = new InMemoryModel();
  const MembershipModel = new InMemoryModel();
  const InvitationModel = new InMemoryModel();
  const TransferModel = new InMemoryModel();
  const VerificationRequestModel = new InMemoryModel();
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
    async sendPasswordResetEmail({ user, resetToken }) {
      sentEmails.push({ type: 'reset', to: user.email, token: resetToken });
      return { sent: true };
    },
    async sendCompanyInvitationEmail({ email, companyName, role, invitationToken }) {
      sentEmails.push({ type: 'invite', to: email, companyName, role, token: invitationToken });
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

  const authController = createAuthController({ authService, sessionService });
  const companyController = createCompanyController({
    companyService,
    memberService,
    verificationService,
  });
  const adminCompanyController = createAdminCompanyController({ verificationService });

  const {
    authenticate,
    requireVerifiedEmail,
    authorizeRoles,
    requireCompanyMembership,
  } = createAuthMiddlewares({ UserModel, SessionModel, MembershipModel });

  const noopLimiter = (_req, _res, next) => next();

  const apiRouter = Router();
  const authRouter = Router();
  authRouter.get('/csrf-token', authController.getCsrfToken);
  authRouter.post('/register/recruiter', authController.registerRecruiter);
  authRouter.post('/register/candidate', authController.registerCandidate);
  authRouter.post('/verify-email', authController.verifyEmail);
  authRouter.post('/login', authController.login);

  apiRouter.use('/auth', authRouter);
  apiRouter.use(
    '/companies',
    createCompanyRoutes({
      controller: companyController,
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
      controller: adminCompanyController,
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
      CompanyModel,
      MembershipModel,
      InvitationModel,
      TransferModel,
      VerificationRequestModel,
      AuditLogModel,
      AdminLogModel,
    },
    sentEmails,
  };
};

describe('Phase 5 Company Management & Governance Suite (In-Memory & Mocked Email)', () => {
  let server;
  let baseUrl;
  let ctx;

  let ownerA;
  let ownerB;
  let teammate;
  let adminSession;
  let companyAId;
  let companyBId;

  const requestJson = async (method, path, body, { cookies = {}, csrfToken } = {}) => {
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

  const registerAndLoginRecruiter = async (name, email, companyName) => {
    const { csrfToken, cookies } = await getCsrf();
    await requestJson(
      'POST',
      '/auth/register/recruiter',
      { name, email, companyName, password: 'Password1' },
      { cookies, csrfToken },
    );
    const mail = [...ctx.sentEmails].reverse().find((e) => e.type === 'verify' && e.to === email);
    await requestJson('POST', '/auth/verify-email', { token: mail.token }, { cookies, csrfToken });
    const loginRes = await requestJson(
      'POST',
      '/auth/login',
      { email, password: 'Password1' },
      { cookies, csrfToken },
    );
    return { csrfToken, cookies: loginRes.cookies, user: loginRes.data.user };
  };

  before(async () => {
    ctx = buildPhase5TestServer();
    server = await new Promise((resolve) => {
      const s = ctx.app.listen(0, '127.0.0.1', () => resolve(s));
    });
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;

    ownerA = await registerAndLoginRecruiter('Owner A', 'ownera@alpha.com', 'Alpha Corp');
    ownerB = await registerAndLoginRecruiter('Owner B', 'ownerb@beta.com', 'Beta Corp');
    teammate = await registerAndLoginRecruiter('Teammate', 'mate@alpha.com', 'Personal Placeholder');

    // Seed verified Admin user in memory and login
    const adminHash = await hashPassword('AdminPass123');
    await ctx.stores.UserModel.create({
      name: 'Platform Admin',
      email: 'admin@jobconnect.local',
      passwordHash: adminHash,
      role: 'admin',
      accountStatus: 'active',
      isEmailVerified: true,
    });
    const adminCsrf = await getCsrf();
    const adminLogin = await requestJson(
      'POST',
      '/auth/login',
      { email: 'admin@jobconnect.local', password: 'AdminPass123' },
      adminCsrf,
    );
    adminSession = { csrfToken: adminCsrf.csrfToken, cookies: adminLogin.cookies };

    const listA = await requestJson('GET', '/companies/mine', undefined, ownerA);
    companyAId = listA.data.companies[0].id;
    const listB = await requestJson('GET', '/companies/mine', undefined, ownerB);
    companyBId = listB.data.companies[0].id;
  });

  after(() => {
    server?.closeAllConnections?.();
    server?.close();
  });

  it('1-2. Company creation, profile update, and cross-company IDOR rejection', async () => {
    // Create a second company cleanly
    const created = await requestJson(
      'POST',
      '/companies',
      {
        name: 'Gamma Systems',
        industry: 'Cloud',
        location: 'Hyderabad',
        description: 'Cloud infrastructure platform for engineering teams.',
        verificationStatus: 'verified', // must be ignored
      },
      ownerA,
    );
    assert.equal(created.status, 201);
    assert.equal(created.data.company.verificationStatus, 'pending');

    // Update Company A with valid details (attempting to spoof verificationStatus must be ignored)
    const updated = await requestJson(
      'PATCH',
      `/companies/${companyAId}`,
      {
        name: 'Alpha Technologies',
        industry: 'FinTech',
        size: '51-200',
        location: 'Bengaluru, India',
        website: 'https://alpha.example.com',
        description: 'Building transparent financial workflows for startups.',
        logo: { cloudinaryPublicId: 'companies/alpha/logo-v1', deliveryType: 'authenticated' },
        verificationStatus: 'verified',
      },
      ownerA,
    );
    assert.equal(updated.status, 200);
    assert.equal(updated.data.company.name, 'Alpha Technologies');
    assert.equal(updated.data.company.verificationStatus, 'pending');

    // Owner B cannot view or update Company A
    const foreignGet = await requestJson('GET', `/companies/${companyAId}`, undefined, ownerB);
    assert.equal(foreignGet.status, 403);
    const foreignPatch = await requestJson(
      'PATCH',
      `/companies/${companyAId}`,
      { location: 'Hacked' },
      ownerB,
    );
    assert.equal(foreignPatch.status, 403);
  });

  it('3-4. Verification submission, Admin-only review, mandatory rejection/suspension reasons, and resubmission', async () => {
    // Submit Company A verification with private doc metadata
    const submitRes = await requestJson(
      'POST',
      `/companies/${companyAId}/verification-requests`,
      {
        supportingDocuments: [
          {
            cloudinaryPublicId: 'verification/alpha/cin-doc',
            deliveryType: 'authenticated',
            fileName: 'cin.pdf',
            mimeType: 'application/pdf',
          },
        ],
      },
      ownerA,
    );
    assert.equal(submitRes.status, 201);
    assert.equal(submitRes.data.company.verificationStatus, 'under_review');
    const firstReqId = submitRes.data.request.id;

    // Non-admin recruiter blocked from Admin routes
    const recruiterAdminAttempt = await requestJson(
      'PATCH',
      `/admin/verification-requests/${firstReqId}/review`,
      { decision: 'approved' },
      ownerA,
    );
    assert.equal(recruiterAdminAttempt.status, 403);

    // Rejecting without reason fails
    const rejectNoReason = await requestJson(
      'PATCH',
      `/admin/verification-requests/${firstReqId}/review`,
      { decision: 'rejected', reason: '' },
      adminSession,
    );
    assert.equal(rejectNoReason.status, 400);

    // Reject with reason succeeds
    const rejectOk = await requestJson(
      'PATCH',
      `/admin/verification-requests/${firstReqId}/review`,
      { decision: 'rejected', reason: 'Registration document was unreadable.' },
      adminSession,
    );
    assert.equal(rejectOk.status, 200);
    assert.equal(rejectOk.data.company.verificationStatus, 'rejected');

    // Resubmit after correction succeeds and is approved by Admin
    const resubmit = await requestJson(
      'POST',
      `/companies/${companyAId}/verification-requests`,
      {
        supportingDocuments: [
          {
            cloudinaryPublicId: 'verification/alpha/cin-doc-v2',
            deliveryType: 'authenticated',
            fileName: 'cin-clear.pdf',
            mimeType: 'application/pdf',
          },
        ],
      },
      ownerA,
    );
    assert.equal(resubmit.status, 201);

    const approveOk = await requestJson(
      'PATCH',
      `/admin/verification-requests/${resubmit.data.request.id}/review`,
      { decision: 'approved', reason: 'Verified corporate registry.' },
      adminSession,
    );
    assert.equal(approveOk.status, 200);
    assert.equal(approveOk.data.company.verificationStatus, 'verified');

    // Suspending Company B requires reason and succeeds
    const suspendNoReason = await requestJson(
      'PATCH',
      `/admin/companies/${companyBId}/suspend`,
      { reason: '' },
      adminSession,
    );
    assert.equal(suspendNoReason.status, 400);

    const suspendOk = await requestJson(
      'PATCH',
      `/admin/companies/${companyBId}/suspend`,
      { reason: 'Policy violation investigation.' },
      adminSession,
    );
    assert.equal(suspendOk.status, 200);
    assert.equal(suspendOk.data.company.verificationStatus, 'suspended');

    // Suspended company cannot submit verification directly
    const suspendedSubmit = await requestJson(
      'POST',
      `/companies/${companyBId}/verification-requests`,
      {},
      ownerB,
    );
    assert.equal(suspendedSubmit.status, 403);
  });

  it('5-8. Invitations (create, revoke, expiry, reuse), role escalation, and Last Owner protection', async () => {
    // Invite and revoke
    const inv1 = await requestJson(
      'POST',
      `/companies/${companyAId}/invitations`,
      { email: 'temp@alpha.com', role: 'recruiter' },
      ownerA,
    );
    assert.equal(inv1.status, 201);
    assert.equal('tokenHash' in inv1.data.invitation, false);
    const revokeRes = await requestJson(
      'DELETE',
      `/companies/${companyAId}/invitations/${inv1.data.invitation.id}`,
      undefined,
      ownerA,
    );
    assert.equal(revokeRes.status, 200);

    // Revoked token cannot be accepted
    const revokedMail = [...ctx.sentEmails].reverse().find((e) => e.to === 'temp@alpha.com');
    const acceptRevoked = await requestJson(
      'POST',
      '/companies/invitations/accept',
      { token: revokedMail.token },
      teammate,
    );
    assert.equal(acceptRevoked.status, 400);

    // Invite teammate as company_admin
    const inv2 = await requestJson(
      'POST',
      `/companies/${companyAId}/invitations`,
      { email: 'mate@alpha.com', role: 'company_admin' },
      ownerA,
    );
    assert.equal(inv2.status, 201);

    // Wrong user (Owner B) cannot accept teammate's invite
    const mateMail = [...ctx.sentEmails].reverse().find((e) => e.to === 'mate@alpha.com');
    const wrongAccept = await requestJson(
      'POST',
      '/companies/invitations/accept',
      { token: mateMail.token },
      ownerB,
    );
    assert.equal(wrongAccept.status, 403);

    // Teammate accepts invite -> succeeds; reusing same token fails
    const okAccept = await requestJson(
      'POST',
      '/companies/invitations/accept',
      { token: mateMail.token },
      teammate,
    );
    assert.equal(okAccept.status, 200);
    assert.equal(okAccept.data.membership.role, 'company_admin');

    const reuseAccept = await requestJson(
      'POST',
      '/companies/invitations/accept',
      { token: mateMail.token },
      teammate,
    );
    assert.equal(reuseAccept.status, 400);

    // Expired invitation rejected
    const invExpired = await requestJson(
      'POST',
      `/companies/${companyAId}/invitations`,
      { email: 'expired@alpha.com', role: 'hiring_manager' },
      ownerA,
    );
    const expDoc = await ctx.stores.InvitationModel.findById(invExpired.data.invitation.id);
    expDoc.expiresAt = new Date(Date.now() - 10_000);
    await expDoc.save();
    const expMail = [...ctx.sentEmails].reverse().find((e) => e.to === 'expired@alpha.com');
    const expAccept = await requestJson(
      'POST',
      '/companies/invitations/accept',
      { token: expMail.token },
      ownerB,
    );
    assert.equal(expAccept.status, 400);

    // Company Admin cannot invite another company_admin or demote/remove Owner
    const escalInvite = await requestJson(
      'POST',
      `/companies/${companyAId}/invitations`,
      { email: 'another@alpha.com', role: 'company_admin' },
      teammate,
    );
    assert.equal(escalInvite.status, 403);

    const teamView = await requestJson('GET', `/companies/${companyAId}/team`, undefined, ownerA);
    const ownerMembership = teamView.data.members.find((m) => m.role === 'owner');
    const mateMembership = teamView.data.members.find((m) => m.email === 'mate@alpha.com');

    // Company Admin cannot demote Owner
    const adminDemoteOwner = await requestJson(
      'PATCH',
      `/companies/${companyAId}/members/${ownerMembership.id}/role`,
      { role: 'recruiter' },
      teammate,
    );
    assert.equal(adminDemoteOwner.status, 403);

    // Even Owner cannot directly demote or remove the last Owner
    const lastOwnerDemote = await requestJson(
      'PATCH',
      `/companies/${companyAId}/members/${ownerMembership.id}/role`,
      { role: 'company_admin' },
      ownerA,
    );
    assert.equal(lastOwnerDemote.status, 409);

    const lastOwnerRemove = await requestJson(
      'DELETE',
      `/companies/${companyAId}/members/${ownerMembership.id}`,
      undefined,
      ownerA,
    );
    assert.equal(lastOwnerRemove.status, 409);

    // Teammate (company_admin) can change own role to recruiter only if owner does it; teammate cannot escalate others
    const validDowngrade = await requestJson(
      'PATCH',
      `/companies/${companyAId}/members/${mateMembership.id}/role`,
      { role: 'recruiter' },
      ownerA,
    );
    assert.equal(validDowngrade.status, 200);

    // Recruiter role cannot update company or invite members
    const recruiterEdit = await requestJson(
      'PATCH',
      `/companies/${companyAId}`,
      { location: 'Pune' },
      teammate,
    );
    assert.equal(recruiterEdit.status, 403);
  });

  it('9-11. Ownership transfer authorization, acceptance, and Admin/Audit logging', async () => {
    // Non-owner cannot initiate ownership transfer
    const nonOwnerTransfer = await requestJson(
      'POST',
      `/companies/${companyAId}/ownership-transfers`,
      { toUserId: ownerA.user.id },
      teammate,
    );
    assert.equal(nonOwnerTransfer.status, 403);

    // Owner A initiates transfer to Teammate
    const transferRes = await requestJson(
      'POST',
      `/companies/${companyAId}/ownership-transfers`,
      { toUserId: teammate.user.id, reason: 'Leadership transition' },
      ownerA,
    );
    assert.equal(transferRes.status, 201);
    const transferId = transferRes.data.transfer.id;

    // Owner A (initiator) cannot accept their own outgoing transfer
    const wrongAccept = await requestJson(
      'POST',
      `/companies/${companyAId}/ownership-transfers/${transferId}/respond`,
      { action: 'accept' },
      ownerA,
    );
    assert.equal(wrongAccept.status, 403);

    // Teammate accepts ownership transfer
    const acceptTransfer = await requestJson(
      'POST',
      `/companies/${companyAId}/ownership-transfers/${transferId}/respond`,
      { action: 'accept' },
      teammate,
    );
    assert.equal(acceptTransfer.status, 200);
    assert.equal(acceptTransfer.data.transfer.status, 'completed');

    // Verify new roles: Teammate is owner, Owner A is company_admin
    const teamAfter = await requestJson('GET', `/companies/${companyAId}/team`, undefined, teammate);
    const newOwner = teamAfter.data.members.find((m) => m.userId === teammate.user.id);
    const prevOwner = teamAfter.data.members.find((m) => m.userId === ownerA.user.id);
    assert.equal(newOwner.role, 'owner');
    assert.equal(prevOwner.role, 'company_admin');

    // Verify Admin inspection + AdminLogs and AuditLogs were recorded
    const inspectRes = await requestJson(
      'GET',
      `/admin/companies/${companyAId}`,
      undefined,
      adminSession,
    );
    assert.equal(inspectRes.status, 200);
    assert.equal(inspectRes.data.verificationHistory.length, 2);

    assert.equal(ctx.stores.AdminLogModel.docs.length, 3);
    assert.ok(ctx.stores.AuditLogModel.docs.some((l) => l.action === 'OWNERSHIP_TRANSFER_COMPLETED'));
    assert.ok(ctx.stores.AuditLogModel.docs.some((l) => l.action === 'COMPANY_SUSPENDED'));
    assert.ok(
      ctx.stores.AuditLogModel.docs.some((l) => l.action === 'ADMIN_COMPANY_VERIFICATION_INSPECTED'),
    );
  });
});
