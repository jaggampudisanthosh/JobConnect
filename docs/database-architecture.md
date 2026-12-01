# JobConnect Database Architecture (MongoDB Atlas + Mongoose)

This document defines the canonical MongoDB schema architecture for **JobConnect**, covering all 18 domain areas, finalized business rules, indexing strategies, TTL policies, data retention requirements, and transaction boundaries.

---

## 1. Architectural Principles

- **Balanced Normalization:** Independent entities with distinct lifecycles or cross-entity queries (`User`, `Company`, `Job`, `Application`, `Resume`, `Interview`, `Skill`) live in dedicated collections. Cohesive sub-structures edited together or requiring point-in-time historical preservation (`education`, `experience`, `projects`, `certifications`, `candidateProfileSnapshot`, `resumeSnapshot`, `matchingSnapshot`, `eligibilitySnapshot`, `timeline`) are embedded.
- **Immutability of Submitted Applications:** Applications capture immutable snapshots of the candidate profile, private resume reference, deterministic 100-point matching score breakdown, and eligibility warnings at submission time. Replacing or archiving a candidate's current resume never mutates prior applications.
- **Privacy by Default:** Resumes and verification evidence store private Cloudinary identifiers (`cloudinaryPublicId`, `deliveryType`) rather than unrestricted public URLs.
- **Audit & Compliance Retention:** Historical audit logs, security events, company appeals, and late appeal permission requests never use TTL deletion.
- **Deterministic Matching Weights (Fixed = 100):**
  - Mandatory Skills: `50`
  - Preferred Skills: `20`
  - Experience: `15`
  - Education: `10`
  - Location / Work Arrangement: `5`
  - Unspecified requirement categories award their full allocated points.

---

## 2. Domain-to-Collection Mapping (30 Collections)

| # | Domain Area | Collection(s) |
| :--- | :--- | :--- |
| 1 | Users & Auth Sessions | `users`, `auth_sessions` |
| 2 | Candidate Profiles, Education, Experience, Preferences | `candidate_profiles` |
| 3 | Resumes, Projects & Certifications | `resumes` (projects & certifications embedded in `candidate_profiles`) |
| 4 | Companies & Company Memberships | `companies`, `company_memberships` |
| 5 | Company Invitations & Ownership Transfers | `company_invitations`, `company_ownership_transfers` |
| 6 | Company Verification Requests | `company_verification_requests` |
| 7 | Jobs, Job Approvals & Job Edit Requests | `jobs`, `job_approvals`, `job_edit_requests` |
| 8 | Applications & Immutable Snapshots | `applications` |
| 9 | Application Reviews & Recruiter Evaluations | `application_reviews` |
| 10 | Interviews & Interview Feedback | `interviews`, `interview_feedback` |
| 11 | Skills & Custom Skill Requests | `skills`, `custom_skill_requests` |
| 12 | Saved Jobs & Saved Searches | `saved_jobs`, `saved_searches` |
| 13 | Matching & Recommendations | `job_match_recommendations` |
| 14 | Learning Resources & Candidate Learning Libraries | `learning_resources`, `candidate_learning_items` |
| 15 | Notifications & Email Delivery Records | `notifications`, `email_delivery_records` |
| 16 | Company Appeals & Late Appeal Permission Requests | `company_appeals`, `late_appeal_permission_requests` |
| 17 | Recruiter Candidate Bookmarks & Private Notes | `recruiter_candidate_bookmarks` |
| 18 | Admin Logs, Audit Logs & Security Events | `admin_logs`, `audit_logs`, `security_events` |

---

## 3. Detailed Collection Specifications

### 3.1 Users & Authentication Sessions

#### `users` (`User`)
- **Responsibility:** Core identity, role assignment, account status, email verification, and password recovery state.
- **Fields:**
  - `name` (`String`, required, trimmed, 2–100 chars)
  - `email` (`String`, required, unique, lowercase, trimmed, email regex)
  - `passwordHash` (`String`, required, `select: false`)
  - `role` (`String`, required, enum: `candidate | recruiter | admin`, default `candidate`)
  - `accountStatus` (`String`, required, enum: `active | suspended`, default `active`)
  - `isEmailVerified` (`Boolean`, default `false`)
  - `emailVerificationTokenHash` (`String`, optional, `select: false`)
  - `emailVerificationExpiresAt` (`Date`, optional)
  - `passwordResetTokenHash` (`String`, optional, `select: false`)
  - `passwordResetExpiresAt` (`Date`, optional)
  - `suspensionReason` (`String`, optional)
  - `suspendedAt` (`Date`, optional)
  - `suspendedBy` (`ObjectId -> User`, optional)
  - `lastLoginAt` (`Date`, optional)
  - `createdAt`, `updatedAt` (`Date`, timestamps)
- **Indexes:** `{ email: 1 }` (unique), `{ role: 1, accountStatus: 1 }`.

#### `auth_sessions` (`AuthSession`)
- **Responsibility:** Tracks HttpOnly refresh token families for rotation, reuse detection, and logout invalidation.
- **Fields:**
  - `userId` (`ObjectId -> User`, required)
  - `tokenHash` (`String`, required, unique)
  - `familyId` (`String`, required)
  - `userAgent` (`String`, optional)
  - `ipAddress` (`String`, optional)
  - `expiresAt` (`Date`, required)
  - `revokedAt` (`Date`, optional)
  - `revokedReason` (`String`, optional, enum: `logout | rotated | reuse_detected | password_changed | account_suspended | admin_revoked`)
  - `replacedBySessionId` (`ObjectId -> AuthSession`, optional)
- **Indexes:** `{ tokenHash: 1 }` (unique), `{ userId: 1, familyId: 1 }`, `{ expiresAt: 1 }` (**TTL `expireAfterSeconds: 0`**).

---

### 3.2 Candidate Profiles, Resumes, Projects & Certifications

#### `candidate_profiles` (`CandidateProfile`)
- **Responsibility:** Candidate career profile, preferences, embedded education/experience/projects/certifications, and active resume reference.
- **Fields:**
  - `userId` (`ObjectId -> User`, required, unique)
  - `headline` (`String`, optional, max 160 chars)
  - `summary` (`String`, optional, max 2000 chars)
  - `totalExperienceYears` (`Number`, min `0`, max `60`, default `0`)
  - `highestEducationLevel` (`String`, enum: `none | high_school | diploma | bachelors | masters | doctorate`, default `none`)
  - `currentLocation` (`String`, optional)
  - `preferredLocations` (`[String]`, optional)
  - `preferredWorkModes` (`[String]`, enum elements: `remote | hybrid | onsite`)
  - `preferredJobTypes` (`[String]`, enum elements: `full-time | part-time | internship | contract`)
  - `expectedSalary` (`{ min: Number, max: Number, currency: String }`, optional)
  - `skills` (embedded `[CandidateSkill]`: `skillId: ObjectId -> Skill` optional, `name: String` required, `normalizedName: String` required, `proficiency: beginner|intermediate|advanced|expert`, `yearsOfExperience: Number`)
  - `education` (embedded `[Education]`: `institution`, `degree`, `fieldOfStudy`, `level`, `startDate`, `endDate`, `isCurrent`, `grade`)
  - `experience` (embedded `[Experience]`: `companyName`, `title`, `location`, `workMode`, `startDate`, `endDate`, `isCurrent`, `description`)
  - `projects` (embedded `[Project]`: `title`, `description`, `technologies[]`, `projectUrl`, `repositoryUrl`, `startDate`, `endDate`, `images[]` of up to 5 private Cloudinary image assets)
  - `certifications` (embedded `[Certification]`: `name`, `issuingOrganization`, `credentialId`, `credentialUrl`, `issuedAt`, `expiresAt`, `certificateFile` private Cloudinary asset)
  - `activeResumeId` (`ObjectId -> Resume`, optional)
  - `profileCompleteness` (`Number`, `0–100`, default `0`)
- **Indexes:** `{ userId: 1 }` (unique), `{ 'skills.normalizedName': 1 }`, `{ totalExperienceYears: 1, highestEducationLevel: 1 }`.

#### `resumes` (`Resume`)
- **Responsibility:** Private Cloudinary resume metadata with soft-archiving so prior applications retain historical access integrity.
- **Fields:**
  - `candidateId` (`ObjectId -> User`, required)
  - `profileId` (`ObjectId -> CandidateProfile`, required)
  - `storageProvider` (`String`, enum: `cloudinary`, default `cloudinary`, required)
  - `cloudinaryPublicId` (`String`, required)
  - `cloudinaryAssetId` (`String`, optional)
  - `resourceType` (`String`, enum: `raw | image`, default `raw`, required)
  - `deliveryType` (`String`, enum: `authenticated | private`, default `authenticated`, required)
  - `fileName` (`String`, required)
  - `mimeType` (`String`, required, enum: `application/pdf | application/msword | application/vnd.openxmlformats-officedocument.wordprocessingml.document`)
  - `sizeBytes` (`Number`, required, min `1`, max `5242880`)
  - `version` (`Number`, min `1`, default `1`)
  - `isActive` (`Boolean`, default `true`)
  - `archivedAt` (`Date`, optional)
- **Indexes:** `{ candidateId: 1, isActive: 1 }`, `{ cloudinaryPublicId: 1 }` (unique).

---

### 3.3 Companies, Memberships, Invitations, Transfers & Verification

#### `companies` (`Company`)
- **Responsibility:** Employer entity, verification & trust flags, and moderation/appeal windows.
- **Fields:**
  - `ownerId` (`ObjectId -> User`, required)
  - `name` (`String`, required, trimmed, 2–120 chars)
  - `slug` (`String`, required, unique, lowercase)
  - `industry` (`String`, required)
  - `size` (`String`, enum: `1-10 | 11-50 | 51-200 | 201-1000 | 1000+`, optional)
  - `location` (`String`, required)
  - `website` (`String`, optional, http/https validation)
  - `description` (`String`, required, max 4000 chars)
  - `logo` (`{ cloudinaryPublicId: String, deliveryType: String }`, optional)
  - `verificationStatus` (`String`, required, enum: `pending | under_review | verified | rejected | suspended`, default `pending`)
  - `isTrustedForAutoPublish` (`Boolean`, default `false` — flips true after first Admin-approved job)
  - `firstJobApprovedAt` (`Date`, optional)
  - `verifiedAt` (`Date`, optional)
  - `verifiedBy` (`ObjectId -> User`, optional)
  - `rejectionReason` (`String`, optional)
  - `suspensionReason` (`String`, optional)
  - `appealDeadlineAt` (`Date`, optional)
  - `lateAppealAllowedUntil` (`Date`, optional)
- **Indexes:** `{ slug: 1 }` (unique), `{ ownerId: 1 }`, `{ verificationStatus: 1, createdAt: -1 }`.

#### `company_memberships` (`CompanyMembership`)
- **Responsibility:** Multi-recruiter membership inside a company.
- **Fields:** `companyId` (`ObjectId -> Company`, required), `userId` (`ObjectId -> User`, required), `role` (`owner | company_admin | recruiter | hiring_manager`, required), `status` (`active | removed`, default `active`), `invitedBy` (`ObjectId -> User`), `joinedAt` (`Date`).
- **Indexes:** `{ companyId: 1, userId: 1 }` (unique), `{ userId: 1, status: 1 }`.

#### `company_invitations` (`CompanyInvitation`)
- **Responsibility:** Pending and historical invitations to join a company team.
- **Fields:** `companyId` (`ObjectId -> Company`, required), `email` (`String`, required, lowercase), `role` (`company_admin | recruiter | hiring_manager`, required), `invitedBy` (`ObjectId -> User`, required), `tokenHash` (`String`, required, unique), `status` (`pending | accepted | rejected | expired | revoked`, default `pending`), `expiresAt` (`Date`, required), `acceptedBy` (`ObjectId -> User`), `acceptedAt` (`Date`).
- **Indexes:** `{ tokenHash: 1 }` (unique), `{ companyId: 1, email: 1, status: 1 }`.

#### `company_ownership_transfers` (`CompanyOwnershipTransfer`)
- **Responsibility:** Auditable ownership transfer workflow between company members.
- **Fields:** `companyId` (`ObjectId -> Company`, required), `fromUserId` (`ObjectId -> User`, required), `toUserId` (`ObjectId -> User`, required), `initiatedBy` (`ObjectId -> User`, required), `status` (`pending | completed | cancelled | rejected`, default `pending`), `reason` (`String`), `completedAt` (`Date`), `reviewedBy` (`ObjectId -> User`).
- **Indexes:** `{ companyId: 1, status: 1 }`.

#### `company_verification_requests` (`CompanyVerificationRequest`)
- **Responsibility:** Tracks formal employer verification submissions and Admin decisions.
- **Fields:** `companyId` (`ObjectId -> Company`, required), `submittedBy` (`ObjectId -> User`, required), `submittedSnapshot` (`Mixed`, required), `supportingDocuments` (`[{ cloudinaryPublicId, fileName, mimeType }]`), `status` (`pending | approved | rejected`, default `pending`), `reviewedBy` (`ObjectId -> User`), `reviewedAt` (`Date`), `decisionNotes` (`String`).
- **Indexes:** `{ companyId: 1, createdAt: -1 }`, `{ status: 1, createdAt: 1 }`.

---

### 3.4 Jobs, Job Approvals & Job Edit Requests

#### `jobs` (`Job`)
- **Responsibility:** Job postings with structured matching criteria, visibility state, and moderation metadata.
- **Fields:**
  - `companyId` (`ObjectId -> Company`, required)
  - `createdBy` (`ObjectId -> User`, required)
  - `title` (`String`, required, 3–140 chars)
  - `slug` (`String`, required)
  - `description` (`String`, required, max 8000 chars)
  - `mandatorySkills` (`[{ skillId: ObjectId -> Skill, name: String, normalizedName: String }]`)
  - `preferredSkills` (`[{ skillId: ObjectId -> Skill, name: String, normalizedName: String }]`)
  - `minExperienceYears` (`Number`, min `0`, optional — null/undefined means unspecified)
  - `maxExperienceYears` (`Number`, min `0`, optional)
  - `requiredEducationLevel` (`String`, enum: `unspecified | high_school | diploma | bachelors | masters | doctorate`, default `unspecified`)
  - `experienceLevel` (`String`, enum: `unspecified | fresher | junior | mid | senior`, default `unspecified`)
  - `qualifications` (`[String]`, optional)
  - `location` (`String`, optional)
  - `workMode` (`String`, enum: `unspecified | remote | hybrid | onsite`, default `unspecified`)
  - `jobType` (`String`, enum: `full-time | part-time | internship | contract | remote`, required)
  - `salaryRange` (`{ min: Number, max: Number, currency: String (default INR), period: hourly|monthly|yearly }`, optional)
  - `status` (`String`, required, enum: `draft | pending_approval | open | closed | expired | suspended | moderated_removed`, default `draft`)
  - `approvalState` (`String`, enum: `not_required | pending | approved | rejected`, default `not_required`)
  - `visibility` (`String`, required, enum: `hidden | public`, default `hidden`)
  - `applicationDeadline` (`Date`, optional)
  - `publishedAt` (`Date`, optional)
  - `closedAt` (`Date`, optional)
  - `moderationNote` (`String`, optional)
  - `moderatedBy` (`ObjectId -> User`, optional)
- **Indexes:** `{ companyId: 1, status: 1 }`, `{ status: 1, visibility: 1, publishedAt: -1 }`, `{ 'mandatorySkills.normalizedName': 1 }`, `{ workMode: 1, jobType: 1 }`, text index `{ title: 'text', description: 'text', location: 'text' }`.

#### `job_approvals` (`JobApproval`)
- **Responsibility:** Admin approval workflow records (mandatory for a company's first job posting).
- **Fields:** `jobId` (`ObjectId -> Job`, required), `companyId` (`ObjectId -> Company`, required), `submittedBy` (`ObjectId -> User`, required), `isFirstCompanyJob` (`Boolean`, default `false`), `status` (`pending | approved | rejected`, default `pending`), `reviewedBy` (`ObjectId -> User`), `reviewedAt` (`Date`), `reviewNote` (`String`).
- **Indexes:** `{ status: 1, createdAt: 1 }`, `{ jobId: 1, createdAt: -1 }`, `{ companyId: 1 }`.

#### `job_edit_requests` (`JobEditRequest`)
- **Responsibility:** Tracks moderated or audited edits to published jobs requiring review.
- **Fields:** `jobId` (`ObjectId -> Job`, required), `companyId` (`ObjectId -> Company`, required), `requestedBy` (`ObjectId -> User`, required), `proposedChanges` (`Mixed`, required), `reason` (`String`), `status` (`pending | approved | rejected`, default `pending`), `reviewedBy` (`ObjectId -> User`), `reviewedAt` (`Date`), `reviewNote` (`String`).
- **Indexes:** `{ jobId: 1, status: 1 }`, `{ companyId: 1, createdAt: -1 }`.

---

### 3.5 Applications, Immutable Snapshots & Reviews

#### `applications` (`Application`)
- **Responsibility:** Candidate applications with one-active-per-job enforcement and immutable snapshots.
- **Fields:**
  - `jobId` (`ObjectId -> Job`, required)
  - `companyId` (`ObjectId -> Company`, required)
  - `candidateId` (`ObjectId -> User`, required)
  - `status` (`String`, required, enum: `applied | under_review | shortlisted | interview_scheduled | offered | hired | rejected | withdrawn`, default `applied`)
  - `isActive` (`Boolean`, required, default `true`)
  - `coverLetter` (`String`, optional, max 4000 chars, immutable)
  - `jobSnapshot` (`Mixed`, immutable — job & company summary at submission time)
  - `candidateProfileSnapshot` (`Mixed` / structured subschema, `required`, `immutable: true`)
  - `resumeSnapshot` (`{ resumeId: ObjectId -> Resume, cloudinaryPublicId: String, resourceType: String, deliveryType: String, fileName: String, mimeType: String, sizeBytes: Number, version: Number, capturedAt: Date }`, `required`, `immutable: true`)
  - `matchingSnapshot` (`{ totalScore: 0..100, weights: { mandatorySkills: 50, preferredSkills: 20, experience: 15, education: 10, locationWorkMode: 5 }, breakdown: { mandatorySkills: 0..50, preferredSkills: 0..20, experience: 0..15, education: 0..10, locationWorkMode: 0..5 }, matchedMandatorySkills: [String], missingMandatorySkills: [String], matchedPreferredSkills: [String], missingPreferredSkills: [String], unspecifiedFullPointCategories: [String] }`, `required`, `immutable: true`)
  - `eligibilitySnapshot` (`{ isEligible: Boolean, warnings: [{ criterion, expected, actual, message }], acknowledgedWarning: Boolean }`, `required`, `immutable: true`)
  - `timeline` (`[{ previousStatus, status, note, updatedBy: ObjectId -> User, timestamp }]`, required)
  - `withdrawnAt` (`Date`, optional)
- **Indexes:**
  - **Partial Unique Index:** `{ jobId: 1, candidateId: 1 }` with `partialFilterExpression: { isActive: true }` (enforces one active application per candidate per job).
  - `{ candidateId: 1, createdAt: -1 }`, `{ jobId: 1, status: 1, 'matchingSnapshot.totalScore': -1 }`, `{ companyId: 1, status: 1 }`.

#### `application_reviews` (`ApplicationReview`)
- **Responsibility:** Structured recruiter evaluations of submitted applications.
- **Fields:** `applicationId` (`ObjectId -> Application`, required), `jobId` (`ObjectId -> Job`, required), `companyId` (`ObjectId -> Company`, required), `reviewerId` (`ObjectId -> User`, required), `rating` (`Number`, 1–5, required), `recommendation` (`strong_yes | yes | neutral | no | strong_no`, required), `criteriaScores` (`{ technical, experience, cultureFit }`), `privateNotes` (`String`), `isSharedWithTeam` (`Boolean`, default `true`).
- **Indexes:** `{ applicationId: 1, reviewerId: 1 }` (unique), `{ jobId: 1, rating: -1 }`.

---

### 3.6 Interviews & Interview Feedback

#### `interviews` (`Interview`)
- **Responsibility:** Single fixed-slot interviews proposed by recruiters (supports multiple interviewers & reminder idempotency).
- **Fields:** `applicationId` (`ObjectId -> Application`, required), `jobId` (`ObjectId -> Job`, required), `companyId` (`ObjectId -> Company`, required), `candidateId` (`ObjectId -> User`, required), `recruiterId` (`ObjectId -> User`, required), `interviewerIds` (`[ObjectId -> User]`), `scheduledAt` (`Date` UTC, required), `timezone` (`String` IANA, required), `durationMinutes` (`Number`, required, min `10`, max `480`), `mode` (`online | in-person`, required), `meetingLink` (`String`, optional/conditional), `physicalLocation` (`String`, optional/conditional), `instructions` (`String`), `status` (`scheduled | completed | cancelled`, default `scheduled`), `cancelledReason` (`String`), `revision` (`Number`), `reminder24hSentAt` (`Date`), `reminder1hSentAt` (`Date`).
- **Indexes:** `{ applicationId: 1, scheduledAt: -1 }`, `{ applicationId: 1 }` (unique where `status: 'scheduled'`), `{ candidateId: 1, scheduledAt: 1 }`, `{ companyId: 1, scheduledAt: 1 }`, `{ status: 1, scheduledAt: 1 }`.

#### `interview_feedback` (`InterviewFeedback`)
- **Responsibility:** Private post-interview evaluations recorded per interviewer (never exposed to candidates).
- **Fields:** `interviewId` (`ObjectId -> Interview`, required), `applicationId` (`ObjectId -> Application`, required), `reviewerId` (`ObjectId -> User`, required), `technicalScore` (`1–5`), `communicationScore` (`1–5`), `problemSolvingScore` (`1–5`), `cultureFitScore` (`1–5`), `overallRecommendation` (`hire | hold | no_hire`, required), `strengths` (`String`), `concerns` (`String`), `summary` (`String`), `privateNotes` (`String`).
- **Indexes:** `{ interviewId: 1, reviewerId: 1 }` (unique), `{ applicationId: 1 }`.

---

### 3.7 Skills, Saved Items, Matching, Learning, Notifications, Appeals, Bookmarks & Audit

- **`skills` (`Skill`):** Canonical skill catalog (`name`, `normalizedName` unique, `category`, `aliases[]`, `isActive`, `createdBy`).
- **`custom_skill_requests` (`CustomSkillRequest`):** Candidate/recruiter requests for new skills (`requestedName`, `normalizedName`, `requestedBy`, `requestedByRole`, `status`: `pending|approved|rejected|merged`, `mappedSkillId`).
- **`saved_jobs` (`SavedJob`):** Candidate bookmarks (`candidateId`, `jobId`, unique `{ candidateId, jobId }`).
- **`saved_searches` (`SavedSearch`):** Candidate filter presets (`candidateId`, `name`, `filters`, `alertEnabled`, `lastAlertedAt`, `alertedJobIds[]`).
- **`job_match_recommendations` (`JobMatchRecommendation`):** Deterministic 100-pt recommendation cache (`candidateId`, `jobId`, unique `{ candidateId, jobId }`, `totalScore`, `breakdown`, `matchedSkills[]`, `missingSkills[]`, `isEligible`, `computedAt`, `isDismissed`, `isStale`, invalidated cleanly on profile, job, or company updates).
- **`learning_resources` (`LearningResource`):** Curated resources mapped to skills (`title`, `provider`, `url`, `skillIds[]`, `skillNames[]`, `difficulty`, `resourceType`, `estimatedHours`, `isFree`, `isActive`).
- **`candidate_learning_items` (`CandidateLearningItem`):** Candidate personal learning library (`candidateId`, `resourceId`, unique `{ candidateId, resourceId }`, `status`: `saved|in_progress|completed`, `progressPercent`).
- **`notifications` (`Notification`):** Persistent Socket.IO + email notifications (`recipientId`, `type`, `title`, `message`, `entityType`, `entityId`, `actionUrl`, `isRead`, `readAt`, `channels`, `dedupeKey` unique per recipient when set).
- **`email_delivery_records` (`EmailDeliveryRecord`):** Resend delivery log (`recipientEmail`, `recipientUserId`, `notificationId`, `templateKey`, `subject`, `provider`, `providerMessageId`, `status`, `errorMessage`, `sentAt`, `attempts`, `maxAttempts`, `nextRetryAt`, `idempotencyKey` unique when set, `payloadSnapshot`).
- **`background_job_locks` (`BackgroundJobLock`):** Distributed lease locks (`lockName` unique, `ownerInstanceId`, `lockedUntil`) preventing duplicate background sweeps across multiple backend instances.
- **`company_appeals` (`CompanyAppeal`):** Permanent employer appeal history (`companyId`, `verificationRequestId`, `submittedBy`, `appealType`, `reason`, `supportingDocuments[]`, `isLateAppeal`, `lateAppealPermissionId`, `status`, `reviewedBy`, `reviewedAt`, `decisionNotes`). **No TTL.**
- **`late_appeal_permission_requests` (`LateAppealPermissionRequest`):** Permanent late-appeal exception history (`companyId`, `requestedBy`, `originalDecisionAt`, `reasonForDelay`, `status`, `grantedUntil`, `reviewedBy`, `reviewedAt`, `reviewNote`). **No TTL.**
- **`recruiter_candidate_bookmarks` (`RecruiterCandidateBookmark`):** Company-scoped bookmarks + private notes (`companyId`, `recruiterId`, `candidateId`, unique `{ companyId, recruiterId, candidateId }`, `folder`, `tags[]`, `privateNotes[]`).
- **`admin_logs` (`AdminLog`):** Permanent administrative actions (`adminId`, `action`, `targetType`, `targetId`, `reason`, `previousState`, `newState`, `ipAddress`, `userAgent`). **No TTL.**
- **`audit_logs` (`AuditLog`):** Cross-role sensitive action trail (`actorId`, `actorRole`, `action`, `resourceType`, `resourceId`, `companyId`, `outcome`, `metadata`). **No TTL.**
- **`security_events` (`SecurityEvent`):** Token reuse, unauthorized resume access, rate-limit, and suspension telemetry (`eventType`, `severity`, `userId`, `ipAddress`, `route`, `details`, `resolved`). **No TTL.**

---

## 4. TTL Policies & Data Retention

| Collection | Policy | Reason |
| :--- | :--- | :--- |
| `auth_sessions` | **TTL** on `expiresAt` (`expireAfterSeconds: 0`) | Automatic cleanup of expired JWT refresh sessions |
| `admin_logs`, `audit_logs`, `security_events` | **Permanent (No TTL)** | Regulatory, security forensics, and administrative accountability |
| `company_appeals`, `late_appeal_permission_requests` | **Permanent (No TTL)** | Preserve complete appeal and late-appeal exception history |
| `applications`, `resumes`, `interviews` | **Permanent / Soft-Archived** | Submitted applications retain immutable profile, resume, and score history |

---

## 5. Key MongoDB Transaction Boundaries

Multi-document operations executed within MongoDB Atlas replica-set transactions (`mongoose.startSession()`):

1. **Application Submission:** Validate job is `open` and `public` + company `verified`; verify no active duplicate application; create `Application` with immutable snapshots; create initial `Notification` if applicable.
2. **Refresh Token Rotation & Reuse Detection:** Atomically mark old `AuthSession` rotated and insert new `AuthSession`; if reused after rotation, revoke entire `familyId` and log a `SecurityEvent`.
3. **Company Verification Decision:** Update `Company.verificationStatus`, update `CompanyVerificationRequest`, and append an `AdminLog` entry atomically.
4. **First Job Approval:** Approve `JobApproval`, update `Job` (`status: 'open'`, `visibility: 'public'`), flip `Company.isTrustedForAutoPublish = true`, and write `AdminLog`.
5. **Company Ownership Transfer:** Update `CompanyOwnershipTransfer`, update `Company.ownerId`, swap `CompanyMembership` roles (`owner` ↔ `recruiter`), and write `AuditLog`.
6. **Resume Replacement:** Soft-archive previous active `Resume` (`isActive: false`, `archivedAt`), insert new active `Resume`, and update `CandidateProfile.activeResumeId` without altering prior `Application.resumeSnapshot` records.
