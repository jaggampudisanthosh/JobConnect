import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import mongoose from 'mongoose';
import {
  AdminLog,
  Application,
  AuditLog,
  AuthSession,
  CandidateLearningItem,
  CandidateProfile,
  Company,
  CompanyAppeal,
  CompanyMembership,
  Interview,
  Job,
  JobMatchRecommendation,
  LateAppealPermissionRequest,
  LearningResource,
  Notification,
  Resume,
  Skill,
  User,
} from '../src/models/index.js';

const oid = () => new mongoose.Types.ObjectId();

const expectValidationError = async (doc) => {
  let caught = null;
  try {
    await doc.validate();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `Expected validation error for ${doc.constructor.modelName}`);
  return caught;
};

describe('Mongoose Model Validation & Constraints', () => {
  it('validates User required fields, email format, and role enum', async () => {
    const invalidUser = new User({ name: 'A', email: 'bad-email', role: 'superadmin' });
    const err = await expectValidationError(invalidUser);
    assert.ok(err.errors.name);
    assert.ok(err.errors.email);
    assert.ok(err.errors.passwordHash);
    assert.ok(err.errors.role);

    const validUser = new User({
      name: 'Alex Rivera',
      email: 'ALEX@EXAMPLE.COM',
      passwordHash: '$2b$12$hashedpasswordplaceholdervalue',
      role: 'candidate',
    });
    await validUser.validate();
    assert.equal(validUser.email, 'alex@example.com');
    assert.equal(validUser.accountStatus, 'active');
  });

  it('validates Resume private Cloudinary constraints and file size bounds', async () => {
    const badResume = new Resume({
      candidateId: oid(),
      profileId: oid(),
      cloudinaryPublicId: 'resumes/cand-1/cv',
      deliveryType: 'upload',
      fileName: 'cv.pdf',
      mimeType: 'text/plain',
      sizeBytes: 10 * 1024 * 1024,
    });
    const err = await expectValidationError(badResume);
    assert.ok(err.errors.deliveryType);
    assert.ok(err.errors.mimeType);
    assert.ok(err.errors.sizeBytes);

    const validResume = new Resume({
      candidateId: oid(),
      profileId: oid(),
      cloudinaryPublicId: 'resumes/cand-1/cv-v1',
      deliveryType: 'authenticated',
      fileName: 'resume.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 256000,
    });
    await validResume.validate();
    assert.equal(validResume.isActive, true);
  });

  it('validates Job experience bounds and safe default draft/hidden visibility', async () => {
    const invalidJob = new Job({
      companyId: oid(),
      createdBy: oid(),
      title: 'Backend Engineer',
      slug: 'backend-engineer',
      description: 'Build reliable Node.js APIs.',
      minExperienceYears: 5,
      maxExperienceYears: 2,
      jobType: 'full-time',
    });
    const err = await expectValidationError(invalidJob);
    assert.ok(err.errors.maxExperienceYears);

    const draftJob = new Job({
      companyId: oid(),
      createdBy: oid(),
      title: 'Backend Engineer',
      slug: 'backend-engineer',
      description: 'Build reliable Node.js APIs.',
      jobType: 'full-time',
    });
    await draftJob.validate();
    assert.equal(draftJob.status, 'draft');
    assert.equal(draftJob.visibility, 'hidden');
    assert.equal(draftJob.requiredEducationLevel, 'unspecified');
    assert.equal(draftJob.workMode, 'unspecified');
  });

  it('enforces fixed 100-point matching weights and immutable snapshots on Application', async () => {
    const validApp = new Application({
      jobId: oid(),
      companyId: oid(),
      candidateId: oid(),
      candidateProfileSnapshot: { fullName: 'Alex Rivera', totalExperienceYears: 2 },
      resumeSnapshot: {
        resumeId: oid(),
        cloudinaryPublicId: 'resumes/cand-1/cv-v1',
        resourceType: 'raw',
        deliveryType: 'authenticated',
        fileName: 'resume.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 120000,
      },
      matchingSnapshot: {
        totalScore: 85,
        breakdown: {
          mandatorySkills: 40,
          preferredSkills: 15,
          experience: 15,
          education: 10,
          locationWorkMode: 5,
        },
        matchedMandatorySkills: ['node.js'],
        missingMandatorySkills: ['mongodb'],
      },
      eligibilitySnapshot: {
        isEligible: false,
        warnings: [
          {
            criterion: 'experience',
            expected: '3+ years',
            actual: '2 years',
            message: 'Minimum experience is 3 years.',
          },
        ],
        acknowledgedWarning: true,
      },
    });
    await validApp.validate();
    assert.deepEqual(validApp.matchingSnapshot.weights.toObject(), {
      mandatorySkills: 50,
      preferredSkills: 20,
      experience: 15,
      education: 10,
      locationWorkMode: 5,
    });

    const badWeightsApp = new Application({
      jobId: oid(),
      companyId: oid(),
      candidateId: oid(),
      candidateProfileSnapshot: {},
      resumeSnapshot: validApp.resumeSnapshot.toObject(),
      matchingSnapshot: {
        totalScore: 80,
        weights: {
          mandatorySkills: 60,
          preferredSkills: 20,
          experience: 10,
          education: 5,
          locationWorkMode: 5,
        },
        breakdown: {
          mandatorySkills: 40,
          preferredSkills: 25,
          experience: 15,
          education: 10,
          locationWorkMode: 5,
        },
      },
      eligibilitySnapshot: { isEligible: true, warnings: [] },
    });
    const weightErr = await expectValidationError(badWeightsApp);
    assert.ok(weightErr.errors['matchingSnapshot.weights.mandatorySkills']);
    assert.ok(weightErr.errors['matchingSnapshot.breakdown.preferredSkills']);
  });

  it('enforces conditional meetingLink vs physicalLocation on Interview', async () => {
    const missingLink = new Interview({
      applicationId: oid(),
      jobId: oid(),
      companyId: oid(),
      candidateId: oid(),
      recruiterId: oid(),
      scheduledAt: new Date(),
      timezone: 'Asia/Kolkata',
      durationMinutes: 45,
      mode: 'online',
      meetingLink: '',
    });
    const onlineErr = await expectValidationError(missingLink);
    assert.ok(onlineErr.errors.meetingLink);

    const missingLocation = new Interview({
      applicationId: oid(),
      jobId: oid(),
      companyId: oid(),
      candidateId: oid(),
      recruiterId: oid(),
      scheduledAt: new Date(),
      timezone: 'Asia/Kolkata',
      durationMinutes: 45,
      mode: 'in-person',
      physicalLocation: '',
    });
    const onsiteErr = await expectValidationError(missingLocation);
    assert.ok(onsiteErr.errors.physicalLocation);

    const validOnline = new Interview({
      applicationId: oid(),
      jobId: oid(),
      companyId: oid(),
      candidateId: oid(),
      recruiterId: oid(),
      scheduledAt: new Date(),
      timezone: 'Asia/Kolkata',
      durationMinutes: 45,
      mode: 'online',
      meetingLink: 'https://meet.example.com/room-1',
    });
    await validOnline.validate();
  });

  it('validates remaining domain models without missing optional fields', async () => {
    const models = [
      new AuthSession({ userId: oid(), tokenHash: 'hash1', familyId: 'fam1', expiresAt: new Date() }),
      new CandidateProfile({ userId: oid() }),
      new Skill({ name: 'Node.js', normalizedName: 'node.js' }),
      new Company({
        ownerId: oid(),
        name: 'Acme Tech',
        slug: 'acme-tech',
        industry: 'Software',
        location: 'Bengaluru',
        description: 'Developer tools company.',
      }),
      new CompanyMembership({ companyId: oid(), userId: oid() }),
      new JobMatchRecommendation({
        candidateId: oid(),
        jobId: oid(),
        totalScore: 90,
        breakdown: {
          mandatorySkills: 50,
          preferredSkills: 15,
          experience: 15,
          education: 5,
          locationWorkMode: 5,
        },
        isEligible: true,
      }),
      new LearningResource({
        title: 'MongoDB Indexing Guide',
        provider: 'MongoDB University',
        url: 'https://learn.mongodb.com',
      }),
      new CandidateLearningItem({ candidateId: oid(), resourceId: oid() }),
      new Notification({
        recipientId: oid(),
        type: 'application_status',
        title: 'Status Updated',
        message: 'Your application moved to Shortlisted.',
      }),
      new CompanyAppeal({
        companyId: oid(),
        submittedBy: oid(),
        appealType: 'rejection_appeal',
        reason: 'Provided updated registration proof.',
      }),
      new LateAppealPermissionRequest({
        companyId: oid(),
        requestedBy: oid(),
        originalDecisionAt: new Date(),
        reasonForDelay: 'Needed corporate registry reissue.',
      }),
      new AdminLog({
        adminId: oid(),
        action: 'COMPANY_VERIFY',
        targetType: 'Company',
        targetId: oid(),
      }),
      new AuditLog({
        actorId: oid(),
        actorRole: 'recruiter',
        action: 'RESUME_VIEW',
        resourceType: 'Resume',
      }),
    ];

    for (const doc of models) {
      await doc.validate();
    }
  });
});
