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
const { createCandidateController } = await import('../src/controllers/candidateController.js');
const { createCompanyController } = await import('../src/controllers/companyController.js');
const { createPublicJobController } = await import('../src/controllers/publicJobController.js');
const { createRecruiterApplicationController } = await import(
  '../src/controllers/recruiterApplicationController.js'
);
const { createRecruiterJobController } = await import('../src/controllers/recruiterJobController.js');
const { createAuthMiddlewares } = await import('../src/middleware/authMiddleware.js');
const { createAdminRoutes } = await import('../src/routes/adminRoutes.js');
const { createApplicationRoutes } = await import('../src/routes/applicationRoutes.js');
const { createCandidateRoutes } = await import('../src/routes/candidateRoutes.js');
const { createCompanyRoutes } = await import('../src/routes/companyRoutes.js');
const { createMediaRoutes } = await import('../src/routes/mediaRoutes.js');
const { createPublicJobRoutes } = await import('../src/routes/publicJobRoutes.js');
const { createApplicationService } = await import('../src/services/applicationService.js');
const { createAuditService } = await import('../src/services/auditService.js');
const { createAuthService } = await import('../src/services/authService.js');
const { createCandidateMediaService } = await import('../src/services/candidateMediaService.js');
const { createCloudinaryService } = await import('../src/services/cloudinaryService.js');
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
const { generateSecureToken } = await import('../src/utils/cryptoTokens.js');
const { hashPassword } = await import('../src/utils/password.js');
const { AppError } = await import('../src/utils/AppError.js');
const { formatCookieHeader, InMemoryModel, parseCookies } = await import(
  './helpers/inMemoryStore.js'
);

class MediaAwareInMemoryModel extends InMemoryModel {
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

// Valid minimal file byte buffers matching magic signatures
const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
const PDF_BYTES_V2 = Buffer.from('%PDF-1.4\n1 0 obj\n%version2\nendobj\n%%EOF\n');
const DOCX_BYTES = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from('[Content_Types].xmlword/document.xml'),
]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const WEBP_BYTES = Buffer.from('RIFF\x24\x00\x00\x00WEBP');

const createMockCloudinaryService = () => {
  const bucket = new Map();
  let configured = true;
  let forceNextUploadFail = false;

  return {
    bucket,
    setConfigured: (val) => {
      configured = val;
    },
    failNextUpload: () => {
      forceNextUploadFail = true;
    },
    isConfigured: () => configured,
    generateUploadAuthorization: ({ category, ownerId, resourceType, deliveryType }) => {
      if (!configured) throw new AppError('Not configured', 503, 'CLOUDINARY_NOT_CONFIGURED');
      const assetId = generateSecureToken(8);
      return {
        cloudName: 'mock-cloud',
        apiKey: 'mock-public-api-key',
        timestamp: Math.floor(Date.now() / 1000),
        signature: 'mock_hmac_sig_never_api_secret',
        folder: `jobconnect/${category}/${ownerId}`,
        publicId: assetId,
        fullPublicId: `jobconnect/${category}/${ownerId}/${assetId}`,
        resourceType,
        deliveryType,
      };
    },
    uploadBuffer: async ({ buffer, category, ownerId, resourceType, deliveryType }) => {
      if (!configured) {
        throw new AppError(
          'Cloudinary credentials are not configured on the server.',
          503,
          'CLOUDINARY_NOT_CONFIGURED',
        );
      }
      if (forceNextUploadFail) {
        forceNextUploadFail = false;
        throw new AppError('Cloud upload failed.', 502, 'CLOUDINARY_UPLOAD_FAILED');
      }
      const assetId = generateSecureToken(10);
      const cloudinaryPublicId = `jobconnect/${category}/${ownerId}/${assetId}`;
      bucket.set(cloudinaryPublicId, { buffer: Buffer.from(buffer), resourceType, deliveryType });
      return {
        assetId,
        cloudinaryPublicId,
        cloudinaryAssetId: `cl_${assetId}`,
        resourceType,
        deliveryType,
        bytes: buffer.length,
      };
    },
    deleteAsset: async ({ cloudinaryPublicId }) => {
      const existed = bucket.delete(cloudinaryPublicId);
      return { result: existed ? 'ok' : 'not found' };
    },
    fetchAssetBuffer: async ({ cloudinaryPublicId, mimeType }) => {
      const stored = bucket.get(cloudinaryPublicId);
      if (!stored) {
        throw new AppError('Private asset missing from mock bucket.', 404, 'ASSET_NOT_FOUND');
      }
      return { buffer: stored.buffer, contentType: mimeType || 'application/octet-stream' };
    },
  };
};

const buildPhase8Server = () => {
  const UserModel = new MediaAwareInMemoryModel();
  const CandidateProfileModel = new MediaAwareInMemoryModel();
  const ResumeModel = new MediaAwareInMemoryModel();
  const CompanyModel = new MediaAwareInMemoryModel();
  const MembershipModel = new MediaAwareInMemoryModel();
  const InvitationModel = new MediaAwareInMemoryModel();
  const TransferModel = new MediaAwareInMemoryModel();
  const VerificationRequestModel = new MediaAwareInMemoryModel();
  const JobModel = new MediaAwareInMemoryModel();
  const JobApprovalModel = new MediaAwareInMemoryModel();
  const JobEditRequestModel = new MediaAwareInMemoryModel();
  const ApplicationModel = new MediaAwareInMemoryModel();
  const ApplicationReviewModel = new MediaAwareInMemoryModel();
  const SessionModel = new MediaAwareInMemoryModel();
  const SecurityEventModel = new MediaAwareInMemoryModel();
  const AuditLogModel = new MediaAwareInMemoryModel();
  const AdminLogModel = new MediaAwareInMemoryModel();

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

  const mockCloudinary = createMockCloudinaryService();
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
    cloudinaryService: mockCloudinary,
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
    cloudinaryService: mockCloudinary,
    auditService,
    withTransaction: noTx,
  });

  const candidateMediaService = createCandidateMediaService({
    CandidateProfileModel,
    ResumeModel,
    ApplicationModel,
    cloudinaryService: mockCloudinary,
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
  const publicJobService = createPublicJobService({ JobModel, CompanyModel, deadlineService });

  const applicationService = createApplicationService({
    ApplicationModel,
    JobModel,
    CompanyModel,
    CandidateProfileModel,
    ResumeModel,
    UserModel,
    deadlineService,
    cloudinaryService: mockCloudinary,
    auditService,
    withTransaction: noTx,
  });

  const recruiterApplicationService = createRecruiterApplicationService({
    ApplicationModel,
    ApplicationReviewModel,
    JobModel,
    MembershipModel,
    UserModel,
    cloudinaryService: mockCloudinary,
    auditService,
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
      controller: createCompanyController({ companyService, memberService, verificationService }),
      jobController: createRecruiterJobController({ jobService }),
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
    '/admin',
    createAdminRoutes({
      controller: createAdminCompanyController({ verificationService, companyService }),
      jobController: createAdminJobController({ moderationService, deadlineService }),
      authenticate,
      requireVerifiedEmail,
      authorizeRoles,
      downloadLimiter: noopLimiter,
    }),
  );
  apiRouter.use(
    '/jobs',
    createPublicJobRoutes({ controller: createPublicJobController({ publicJobService, companyService }) }),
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
    '/media',
    createMediaRoutes({
      cloudinaryService: mockCloudinary,
      authenticate,
      requireVerifiedEmail,
      uploadLimiter: noopLimiter,
    }),
  );

  const app = createApp({ customApiRouter: apiRouter, enableGlobalLimiter: false });
  return {
    app,
    mockCloudinary,
    stores: {
      UserModel,
      CandidateProfileModel,
      ResumeModel,
      CompanyModel,
      MembershipModel,
      VerificationRequestModel,
      JobModel,
      ApplicationModel,
      AuditLogModel,
    },
    sentEmails,
  };
};

describe('Phase 8 Secure Media Uploads & Resume Management Suite (Mocked Cloudinary)', () => {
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

  let resumeV1Id;
  let resumeDocxId;
  let appAId;
  let verificationReqId;
  let verificationDocAssetId;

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

  const reqUpload = async (path, { fileBuffer, fileName, mimeType, extraFields = {} }, { cookies = {}, csrfToken } = {}) => {
    const form = new FormData();
    if (fileBuffer !== undefined) {
      form.append('file', new Blob([fileBuffer], { type: mimeType }), fileName);
    }
    for (const [k, v] of Object.entries(extraFields)) {
      form.append(k, String(v));
    }
    const headers = {};
    if (Object.keys(cookies).length) headers.Cookie = formatCookieHeader(cookies);
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;

    const res = await fetch(`${baseUrl}${path}`, { method: 'POST', headers, body: form });
    return { status: res.status, data: await res.json() };
  };

  const reqBinary = async (path, { cookies = {} } = {}) => {
    const headers = {};
    if (Object.keys(cookies).length) headers.Cookie = formatCookieHeader(cookies);
    const res = await fetch(`${baseUrl}${path}`, { method: 'GET', headers });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok) {
      return { status: res.status, data: await res.json().catch(() => null), headers: res.headers };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, buffer: buf, contentType, headers: res.headers };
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
    ctx = buildPhase8Server();
    server = await new Promise((resolve) => {
      const s = ctx.app.listen(0, '127.0.0.1', () => resolve(s));
    });
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;

    ownerA = await createVerifiedUser({
      role: 'recruiter',
      name: 'Owner Alpha',
      email: 'ownera@media.test',
      companyName: 'Alpha Media Corp',
    });
    ownerB = await createVerifiedUser({
      role: 'recruiter',
      name: 'Owner Beta',
      email: 'ownerb@media.test',
      companyName: 'Beta Media Corp',
    });
    hmAssigned = await createVerifiedUser({
      role: 'recruiter',
      name: 'HM Assigned',
      email: 'hma@media.test',
      companyName: 'Temp HM 1',
    });
    hmUnassigned = await createVerifiedUser({
      role: 'recruiter',
      name: 'HM Unassigned',
      email: 'hmb@media.test',
      companyName: 'Temp HM 2',
    });

    candA = await createVerifiedUser({
      role: 'candidate',
      name: 'Alice Candidate',
      email: 'alice@media.test',
    });
    candB = await createVerifiedUser({
      role: 'candidate',
      name: 'Bob Candidate',
      email: 'bob@media.test',
    });

    await ctx.stores.UserModel.create({
      name: 'Admin User',
      email: 'admin@media.test',
      passwordHash: await hashPassword('AdminPass123'),
      role: 'admin',
      accountStatus: 'active',
      isEmailVerified: true,
    });
    const adminCsrf = await getCsrf();
    const adminLogin = await reqJson(
      'POST',
      '/auth/login',
      { email: 'admin@media.test', password: 'AdminPass123' },
      adminCsrf,
    );
    adminSession = { csrfToken: adminCsrf.csrfToken, cookies: adminLogin.cookies };

    companyAId = (await reqJson('GET', '/companies/mine', undefined, ownerA)).data.companies[0].id;
    companyBId = (await reqJson('GET', '/companies/mine', undefined, ownerB)).data.companies[0].id;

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

    // Populate complete Company A profile so verification submission works via API
    await reqJson(
      'PATCH',
      `/companies/${companyAId}`,
      {
        name: 'Alpha Media Corp',
        industry: 'Software',
        location: 'Bengaluru',
        description: 'Cloud infrastructure and developer workflows for modern teams.',
      },
      ownerA,
    );
  });

  after(() => {
    server?.closeAllConnections?.();
    server?.close();
  });

  it('1. generates scoped upload signatures without secrets and fails cleanly when Cloudinary is unconfigured', async () => {
    const sigOk = await reqJson(
      'POST',
      '/media/upload-signature',
      { scope: 'resume' },
      candA,
    );
    assert.equal(sigOk.status, 200);
    assert.equal(sigOk.data.authorization.apiKey, 'mock-public-api-key');
    assert.equal(sigOk.data.authorization.apiSecret, undefined);
    assert.equal(sigOk.data.authorization.deliveryType, 'authenticated');

    // Candidate cannot request company logo upload signature
    const sigForbidden = await reqJson(
      'POST',
      '/media/upload-signature',
      { scope: 'company_logo' },
      candA,
    );
    assert.equal(sigForbidden.status, 403);

    // Unconfigured Cloudinary must fail cleanly without faking upload success
    ctx.mockCloudinary.setConfigured(false);
    const unconfRes = await reqUpload(
      '/candidate/resumes',
      { fileBuffer: PDF_BYTES, fileName: 'resume.pdf', mimeType: 'application/pdf' },
      candA,
    );
    assert.equal(unconfRes.status, 503);
    assert.equal(unconfRes.data.error?.code, 'CLOUDINARY_NOT_CONFIGURED');
    ctx.mockCloudinary.setConfigured(true);
  });

  it('2. validates resume PDF/DOCX magic bytes, MIME/extension match, 5 MB limit, path traversal, and remote URLs', async () => {
    // Reject spoofed EXE bytes claiming PDF MIME
    const spoofed = await reqUpload(
      '/candidate/resumes',
      { fileBuffer: Buffer.from('MZ\x90\x00not_a_pdf'), fileName: 'cv.pdf', mimeType: 'application/pdf' },
      candA,
    );
    assert.equal(spoofed.status, 400);
    assert.equal(spoofed.data.error?.code, 'INVALID_FILE_CONTENT');

    // Reject MIME vs extension mismatch (PNG bytes sent as .pdf + image/png)
    const mismatch = await reqUpload(
      '/candidate/resumes',
      { fileBuffer: PNG_BYTES, fileName: 'cv.pdf', mimeType: 'image/png' },
      candA,
    );
    assert.equal(mismatch.status, 400);

    // Reject path traversal filenames at both HTTP multipart & validation layer
    const { sanitizeOriginalFilename } = await import('../src/services/fileValidationService.js');
    assert.throws(
      () => sanitizeOriginalFilename('../../evil.pdf'),
      (err) => err.statusCode === 400 && err.code === 'INVALID_FILENAME',
    );
    const traversal = await reqUpload(
      '/candidate/resumes',
      { fileBuffer: PDF_BYTES, fileName: '..evil.pdf', mimeType: 'application/pdf' },
      candA,
    );
    assert.equal(traversal.status, 400);
    assert.equal(traversal.data.error?.code, 'INVALID_FILENAME');

    // Reject remote URL injection
    const remoteAttempt = await reqUpload(
      '/candidate/resumes',
      {
        fileBuffer: PDF_BYTES,
        fileName: 'cv.pdf',
        mimeType: 'application/pdf',
        extraFields: { remoteUrl: 'https://evil.test/payload.pdf' },
      },
      candA,
    );
    assert.equal(remoteAttempt.status, 400);
    assert.equal(remoteAttempt.data.error?.code, 'REMOTE_UPLOAD_FORBIDDEN');

    // Reject > 5 MB file
    const hugeBuf = Buffer.concat([PDF_BYTES, Buffer.alloc(5 * 1024 * 1024 + 64)]);
    const hugeRes = await reqUpload(
      '/candidate/resumes',
      { fileBuffer: hugeBuf, fileName: 'huge.pdf', mimeType: 'application/pdf' },
      candA,
    );
    assert.equal(hugeRes.status, 400);
    assert.equal(hugeRes.data.error?.code, 'FILE_TOO_LARGE');

    // Valid PDF upload succeeds as v1 default without leaking cloudinaryPublicId
    const pdfOk = await reqUpload(
      '/candidate/resumes',
      { fileBuffer: PDF_BYTES, fileName: 'alice_cv.pdf', mimeType: 'application/pdf' },
      candA,
    );
    assert.equal(pdfOk.status, 201);
    assert.equal(pdfOk.data.resume.version, 1);
    assert.equal(pdfOk.data.resume.isDefault, true);
    assert.equal(pdfOk.data.resume.cloudinaryPublicId, undefined);
    resumeV1Id = pdfOk.data.resume.id;

    // Valid DOCX upload succeeds as v2
    const docxOk = await reqUpload(
      '/candidate/resumes',
      {
        fileBuffer: DOCX_BYTES,
        fileName: 'alice_cv.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        extraFields: { setAsDefault: 'false' },
      },
      candA,
    );
    assert.equal(docxOk.status, 201);
    assert.equal(docxOk.data.resume.version, 2);
    assert.equal(docxOk.data.resume.isDefault, false);
    resumeDocxId = docxOk.data.resume.id;

    // Default toggle & candidate ownership checks
    const otherToggle = await reqJson('PATCH', `/candidate/resumes/${resumeDocxId}/default`, {}, candB);
    assert.equal(otherToggle.status, 403);

    const setDef = await reqJson('PATCH', `/candidate/resumes/${resumeV1Id}/default`, {}, candA);
    assert.equal(setDef.status, 200);
    assert.equal(setDef.data.resume.isDefault, true);
  });

  it('3. enforces Project image types/size/5-image limit and Certification file restrictions with cleanup', async () => {
    const pRes = await reqJson(
      'POST',
      '/candidate/projects',
      { title: 'Distributed Queue', description: 'Built a fault tolerant queue in Node.js.' },
      candA,
    );
    assert.equal(pRes.status, 201);
    const projectId = pRes.data.project.id;

    // Reject PDF as project image
    const badProjImg = await reqUpload(
      `/candidate/projects/${projectId}/images`,
      { fileBuffer: PDF_BYTES, fileName: 'spec.pdf', mimeType: 'application/pdf' },
      candA,
    );
    assert.equal(badProjImg.status, 400);

    // Candidate B cannot upload to Candidate A's project
    const crossProj = await reqUpload(
      `/candidate/projects/${projectId}/images`,
      { fileBuffer: PNG_BYTES, fileName: 'hack.png', mimeType: 'image/png' },
      candB,
    );
    assert.equal(crossProj.status, 404);

    // Upload 5 valid images (JPG, PNG, WEBP)
    const imgSamples = [
      { buf: JPEG_BYTES, name: 's1.jpg', mime: 'image/jpeg' },
      { buf: PNG_BYTES, name: 's2.png', mime: 'image/png' },
      { buf: WEBP_BYTES, name: 's3.webp', mime: 'image/webp' },
      { buf: JPEG_BYTES, name: 's4.jpeg', mime: 'image/jpeg' },
      { buf: PNG_BYTES, name: 's5.png', mime: 'image/png' },
    ];
    let firstAssetId;
    for (const sample of imgSamples) {
      const up = await reqUpload(
        `/candidate/projects/${projectId}/images`,
        { fileBuffer: sample.buf, fileName: sample.name, mimeType: sample.mime },
        candA,
      );
      assert.equal(up.status, 201);
      if (!firstAssetId) firstAssetId = up.data.project.images[0].assetId;
    }

    // 6th image must fail with PROJECT_IMAGE_LIMIT_REACHED
    const sixth = await reqUpload(
      `/candidate/projects/${projectId}/images`,
      { fileBuffer: PNG_BYTES, fileName: 's6.png', mimeType: 'image/png' },
      candA,
    );
    assert.equal(sixth.status, 400);
    assert.equal(sixth.data.error?.code, 'PROJECT_IMAGE_LIMIT_REACHED');

    // Replace 1st project image & delete another -> verifies Cloudinary cleanup
    const beforeBucketCount = ctx.mockCloudinary.bucket.size;
    const replaced = await reqUpload(
      `/candidate/projects/${projectId}/images/${firstAssetId}/replace`,
      { fileBuffer: WEBP_BYTES, fileName: 's1_new.webp', mimeType: 'image/webp' },
      candA,
    );
    assert.equal(replaced.status, 200);
    assert.equal(ctx.mockCloudinary.bucket.size, beforeBucketCount);

    // Stream project image cleanly
    const newAssetId = replaced.data.project.images[0].assetId;
    const imgStream = await reqBinary(`/candidate/projects/${projectId}/images/${newAssetId}/file`, candA);
    assert.equal(imgStream.status, 200);
    assert.deepEqual(imgStream.buffer, WEBP_BYTES);

    // Certifications: PDF/JPG/PNG allowed, WEBP rejected
    const cRes = await reqJson(
      'POST',
      '/candidate/certifications',
      { name: 'AWS Solutions Architect', issuingOrganization: 'Amazon Web Services' },
      candA,
    );
    assert.equal(cRes.status, 201);
    const certId = cRes.data.certification.id;

    const badCert = await reqUpload(
      `/candidate/certifications/${certId}/file`,
      { fileBuffer: WEBP_BYTES, fileName: 'cert.webp', mimeType: 'image/webp' },
      candA,
    );
    assert.equal(badCert.status, 400);

    const goodCert = await reqUpload(
      `/candidate/certifications/${certId}/file`,
      { fileBuffer: PDF_BYTES, fileName: 'aws_cert.pdf', mimeType: 'application/pdf' },
      candA,
    );
    assert.equal(goodCert.status, 200);
    assert.equal(goodCert.data.certification.certificateFile.cloudinaryPublicId, undefined);

    const certStream = await reqBinary(`/candidate/certifications/${certId}/file`, candA);
    assert.equal(certStream.status, 200);
    assert.deepEqual(certStream.buffer, PDF_BYTES);
  });

  it('4. enforces Company logo visibility policy and Verification document HMAC token + Admin audit logging', async () => {
    // Upload logo for unverified Company A
    const logoUp = await reqUpload(
      `/companies/${companyAId}/logo`,
      { fileBuffer: PNG_BYTES, fileName: 'alpha_logo.png', mimeType: 'image/png' },
      ownerA,
    );
    assert.equal(logoUp.status, 200);
    assert.equal(logoUp.data.company.logo.cloudinaryPublicId, undefined);
    assert.equal(logoUp.data.company.publicLogoPath, null);

    // Unverified company logo blocked publicly, allowed for member
    const publicBlocked = await reqBinary(`/jobs/companies/${companyAId}/logo`);
    assert.equal(publicBlocked.status, 403);

    const memberOk = await reqBinary(`/companies/${companyAId}/logo/file`, ownerA);
    assert.equal(memberOk.status, 200);
    assert.deepEqual(memberOk.buffer, PNG_BYTES);

    // Upload verification document -> sealed assetToken without publicId exposure
    const docUp = await reqUpload(
      `/companies/${companyAId}/verification-documents`,
      { fileBuffer: PDF_BYTES, fileName: 'incorporation_cert.pdf', mimeType: 'application/pdf' },
      ownerA,
    );
    assert.equal(docUp.status, 201);
    assert.equal(docUp.data.document.cloudinaryPublicId, undefined);
    const { assetToken, document: docMeta } = docUp.data;
    verificationDocAssetId = docMeta.assetId;

    // Cross-company attempt to use Company A's assetToken must be rejected 403
    await reqJson(
      'PATCH',
      `/companies/${companyBId}`,
      {
        name: 'Beta Media Corp',
        industry: 'SaaS',
        location: 'Mumbai',
        description: 'Software solutions for enterprise automation.',
      },
      ownerB,
    );
    const crossToken = await reqJson(
      'POST',
      `/companies/${companyBId}/verification-requests`,
      { supportingDocuments: [{ assetToken }] },
      ownerB,
    );
    assert.equal(crossToken.status, 403);

    // Owner A submits verification cleanly
    const submitVr = await reqJson(
      'POST',
      `/companies/${companyAId}/verification-requests`,
      { supportingDocuments: [{ assetToken }] },
      ownerA,
    );
    assert.equal(submitVr.status, 201);
    verificationReqId = submitVr.data.request.id;

    // Company B cannot read Company A's private verification doc
    const crossDocRead = await reqBinary(
      `/companies/${companyAId}/verification-requests/${verificationReqId}/documents/${verificationDocAssetId}/file`,
      ownerB,
    );
    assert.equal(crossDocRead.status, 403);

    // Admin downloads evidence and records VERIFICATION_DOCUMENT_ACCESSED audit log
    const adminDocRead = await reqBinary(
      `/admin/verification-requests/${verificationReqId}/documents/${verificationDocAssetId}/file`,
      adminSession,
    );
    assert.equal(adminDocRead.status, 200);
    assert.deepEqual(adminDocRead.buffer, PDF_BYTES);

    // Approve Company A -> public logo endpoint now delivers logo cleanly
    const approveRes = await reqJson(
      'PATCH',
      `/admin/verification-requests/${verificationReqId}/review`,
      { decision: 'approved', reason: 'Documents verified cleanly.' },
      adminSession,
    );
    assert.equal(approveRes.status, 200);
    assert.ok(approveRes.data.company.publicLogoPath);

    const publicLogoOk = await reqBinary(`/jobs/companies/${companyAId}/logo`);
    assert.equal(publicLogoOk.status, 200);
    assert.deepEqual(publicLogoOk.buffer, PNG_BYTES);
  });

  it('5. completes Phase 7 application flow with real uploaded resumes, snapshot preservation, and authorized file delivery', async () => {
    // Publish job on verified Company A
    const j1 = await reqJson(
      'POST',
      `/companies/${companyAId}/jobs`,
      {
        title: 'Staff Media Engineer',
        description: 'Design private asset delivery and scalable media workflows.',
        jobType: 'full-time',
        workMode: 'remote',
        location: 'Remote',
        experienceLevel: 'mid',
        mandatorySkills: ['Node.js'],
      },
      ownerA,
    );
    openJobId = j1.data.job.id;
    await reqJson('POST', `/companies/${companyAId}/jobs/${openJobId}/submit`, {}, ownerA);
    await reqJson(
      'PATCH',
      `/admin/jobs/${openJobId}/review`,
      { decision: 'approved', reason: 'First job verified' },
      adminSession,
    );

    // Assign hmAssigned strictly to openJobId
    await reqJson(
      'PATCH',
      `/companies/${companyAId}/jobs/${openJobId}/hiring-managers`,
      { hiringManagerIds: [hmAssigned.user.id] },
      ownerA,
    );

    // Candidate A submits application selecting resumeV1Id (PDF_BYTES v1)
    const applyRes = await reqJson(
      'POST',
      '/applications',
      { jobId: openJobId, resumeId: resumeV1Id, coverLetter: 'Submitting real uploaded PDF resume.' },
      candA,
    );
    assert.equal(applyRes.status, 201);
    appAId = applyRes.data.application.id;
    assert.equal(applyRes.data.application.resumeSnapshot.version, 1);
    assert.equal(applyRes.data.application.resumeSnapshot.fileName, 'alice_cv.pdf');

    // Candidate replaces resumeV1 with PDF_BYTES_V2 (v3 active, v1 archived) -> cannot hard delete referenced v1
    const replaceRes = await reqUpload(
      `/candidate/resumes/${resumeV1Id}/replace`,
      { fileBuffer: PDF_BYTES_V2, fileName: 'alice_cv_updated.pdf', mimeType: 'application/pdf' },
      candA,
    );
    assert.equal(replaceRes.status, 201);
    assert.equal(replaceRes.data.resume.version, 3);

    const blockedDelete = await reqJson('DELETE', `/candidate/resumes/${resumeV1Id}`, undefined, candA);
    assert.equal(blockedDelete.status, 409);
    assert.equal(blockedDelete.data.error?.code, 'RESUME_IN_USE');

    // Unreferenced resumeDocxId CAN be permanently deleted (and deletes Cloudinary asset)
    const bucketBeforeDel = ctx.mockCloudinary.bucket.size;
    const deletedDocx = await reqJson('DELETE', `/candidate/resumes/${resumeDocxId}`, undefined, candA);
    assert.equal(deletedDocx.status, 200);
    assert.equal(ctx.mockCloudinary.bucket.size, bucketBeforeDel - 1);

    // Verify candidate, ownerA, and assigned HM download exact ORIGINAL PDF_BYTES v1 from application snapshot
    const candSnapFile = await reqBinary(`/applications/${appAId}/resume/file`, candA);
    assert.equal(candSnapFile.status, 200);
    assert.deepEqual(candSnapFile.buffer, PDF_BYTES);

    const hmFile = await reqBinary(
      `/companies/${companyAId}/applications/${appAId}/resume/file`,
      hmAssigned,
    );
    assert.equal(hmFile.status, 200);
    assert.deepEqual(hmFile.buffer, PDF_BYTES);

    // Unassigned HM, Candidate B, and Company B are strictly denied (403)
    const unHmFile = await reqBinary(
      `/companies/${companyAId}/applications/${appAId}/resume/file`,
      hmUnassigned,
    );
    assert.equal(unHmFile.status, 403);

    const crossCandFile = await reqBinary(`/applications/${appAId}/resume/file`, candB);
    assert.equal(crossCandFile.status, 403);

    const crossCompFile = await reqBinary(
      `/companies/${companyAId}/applications/${appAId}/resume/file`,
      ownerB,
    );
    assert.equal(crossCompFile.status, 403);

    // Audit checks
    const audits = await ctx.stores.AuditLogModel.find({}).lean();
    const actions = new Set(audits.map((a) => a.action));
    for (const expected of [
      'RESUME_UPLOADED',
      'RESUME_REPLACED',
      'RESUME_DELETED',
      'VERIFICATION_DOCUMENT_UPLOADED',
      'VERIFICATION_DOCUMENT_ACCESSED',
      'APPLICATION_RESUME_FILE_DOWNLOADED',
    ]) {
      assert.ok(actions.has(expected), `Expected AuditLog action ${expected}`);
    }
  });

  it('6. cleans up uploaded Cloudinary assets automatically if MongoDB persistence fails (no orphaned assets)', async () => {
    const failingResumeModel = {
      find: () => ({ lean: async () => [], then: (res) => Promise.resolve([]).then(res) }),
      create: async () => {
        throw new Error('Simulated DB write failure');
      },
    };
    const cleanupCloudinary = createMockCloudinaryService();
    const txService = createCandidateMediaService({
      CandidateProfileModel: ctx.stores.CandidateProfileModel,
      ResumeModel: failingResumeModel,
      ApplicationModel: ctx.stores.ApplicationModel,
      cloudinaryService: cleanupCloudinary,
      auditService: { recordAudit: async () => {} },
      withTransaction: async (fn) => fn(null),
    });

    await assert.rejects(
      () =>
        txService.uploadResume({
          candidateId: candB.user.id,
          file: { buffer: PDF_BYTES, originalname: 'fail_cleanup.pdf', mimetype: 'application/pdf' },
        }),
      /Simulated DB write failure/,
    );
    // Bucket must have 0 orphaned assets left after compensating cleanup
    assert.equal(cleanupCloudinary.bucket.size, 0);

    // When Cloudinary upload itself rejects, DB remains clean
    ctx.mockCloudinary.failNextUpload();
    const failUploadRes = await reqUpload(
      '/candidate/resumes',
      { fileBuffer: PDF_BYTES, fileName: 'cl_fail.pdf', mimeType: 'application/pdf' },
      candB,
    );
    assert.equal(failUploadRes.status, 502);
    const bobResumes = await reqJson('GET', '/candidate/resumes', undefined, candB);
    assert.equal(bobResumes.data.resumes.length, 0);
  });
});
