import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  AdminLog,
  Application,
  ApplicationReview,
  AuditLog,
  AuthSession,
  CandidateLearningItem,
  CandidateProfile,
  Company,
  CompanyAppeal,
  CompanyInvitation,
  CompanyMembership,
  InterviewFeedback,
  Job,
  JobMatchRecommendation,
  LateAppealPermissionRequest,
  RecruiterCandidateBookmark,
  Resume,
  SavedJob,
  SecurityEvent,
  Skill,
  User,
} from '../src/models/index.js';

const hasIndex = (schema, keys, optionsCheck = () => true) =>
  schema.indexes().some(([fields, opts]) => {
    const sameKeys =
      Object.keys(keys).length === Object.keys(fields).length &&
      Object.entries(keys).every(([k, v]) => fields[k] === v);
    return sameKeys && optionsCheck(opts || {});
  });

describe('Indexes, TTL Policies & Reference Integrity', () => {
  it('defines required unique and partial unique indexes', () => {
    assert.ok(hasIndex(User.schema, { email: 1 }, (o) => o.unique === true));
    assert.ok(hasIndex(AuthSession.schema, { tokenHash: 1 }, (o) => o.unique === true));
    assert.ok(hasIndex(CandidateProfile.schema, { userId: 1 }, (o) => o.unique === true));
    assert.ok(hasIndex(Resume.schema, { cloudinaryPublicId: 1 }, (o) => o.unique === true));
    assert.ok(hasIndex(Skill.schema, { normalizedName: 1 }, (o) => o.unique === true));
    assert.ok(hasIndex(Company.schema, { slug: 1 }, (o) => o.unique === true));
    assert.ok(
      hasIndex(CompanyMembership.schema, { companyId: 1, userId: 1 }, (o) => o.unique === true),
    );
    assert.ok(hasIndex(CompanyInvitation.schema, { tokenHash: 1 }, (o) => o.unique === true));
    assert.ok(
      hasIndex(
        Application.schema,
        { jobId: 1, candidateId: 1 },
        (o) => o.unique === true && o.partialFilterExpression?.isActive === true,
      ),
    );
    assert.ok(
      hasIndex(ApplicationReview.schema, { applicationId: 1, reviewerId: 1 }, (o) => o.unique === true),
    );
    assert.ok(
      hasIndex(InterviewFeedback.schema, { interviewId: 1, reviewerId: 1 }, (o) => o.unique === true),
    );
    assert.ok(hasIndex(SavedJob.schema, { candidateId: 1, jobId: 1 }, (o) => o.unique === true));
    assert.ok(
      hasIndex(
        JobMatchRecommendation.schema,
        { candidateId: 1, jobId: 1 },
        (o) => o.unique === true,
      ),
    );
    assert.ok(
      hasIndex(CandidateLearningItem.schema, { candidateId: 1, resourceId: 1 }, (o) => o.unique === true),
    );
    assert.ok(
      hasIndex(
        RecruiterCandidateBookmark.schema,
        { companyId: 1, recruiterId: 1, candidateId: 1 },
        (o) => o.unique === true,
      ),
    );
  });

  it('applies TTL only on AuthSession and never on historical audit or appeal models', () => {
    assert.ok(
      hasIndex(AuthSession.schema, { expiresAt: 1 }, (o) => o.expireAfterSeconds === 0),
    );

    const permanentModels = [
      AdminLog,
      AuditLog,
      SecurityEvent,
      CompanyAppeal,
      LateAppealPermissionRequest,
    ];
    for (const Model of permanentModels) {
      const hasTtl = Model.schema.indexes().some(([, opts]) => opts?.expireAfterSeconds !== undefined);
      assert.equal(hasTtl, false, `${Model.modelName} must not have a TTL index`);
    }
  });

  it('preserves immutable flags and core schema reference targets', () => {
    assert.equal(Application.schema.path('jobId').options.ref, 'Job');
    assert.equal(Application.schema.path('companyId').options.ref, 'Company');
    assert.equal(Application.schema.path('candidateId').options.ref, 'User');
    assert.equal(Application.schema.path('candidateProfileSnapshot').options.immutable, true);
    assert.equal(Application.schema.path('resumeSnapshot').options.immutable, true);
    assert.equal(Application.schema.path('matchingSnapshot').options.immutable, true);
    assert.equal(Application.schema.path('eligibilitySnapshot').options.immutable, true);

    assert.equal(Job.schema.path('companyId').options.ref, 'Company');
    assert.equal(Job.schema.path('createdBy').options.ref, 'User');
    assert.equal(Resume.schema.path('candidateId').options.ref, 'User');
    assert.equal(Resume.schema.path('profileId').options.ref, 'CandidateProfile');
  });
});
