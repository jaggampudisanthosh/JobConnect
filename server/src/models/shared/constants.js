export const USER_ROLES = ['candidate', 'recruiter', 'admin'];
export const ACCOUNT_STATUSES = ['active', 'suspended'];

export const EDUCATION_LEVELS = [
  'unspecified',
  'none',
  'high_school',
  'diploma',
  'bachelors',
  'masters',
  'doctorate',
];

export const WORK_MODES = ['unspecified', 'remote', 'hybrid', 'onsite'];
export const CANDIDATE_WORK_MODES = ['remote', 'hybrid', 'onsite'];
export const JOB_TYPES = ['full-time', 'part-time', 'internship', 'contract', 'remote'];
export const EXPERIENCE_LEVELS = ['unspecified', 'fresher', 'junior', 'mid', 'senior'];
export const SKILL_PROFICIENCIES = ['beginner', 'intermediate', 'advanced', 'expert'];

export const COMPANY_SIZES = ['1-10', '11-50', '51-200', '201-1000', '1000+'];
export const COMPANY_VERIFICATION_STATUSES = [
  'pending',
  'under_review',
  'verified',
  'rejected',
  'suspended',
];
export const COMPANY_MEMBER_ROLES = ['owner', 'company_admin', 'recruiter', 'hiring_manager'];

export const JOB_STATUSES = [
  'draft',
  'pending_approval',
  'open',
  'closed',
  'expired',
  'suspended',
  'moderated_removed',
];
export const JOB_APPROVAL_STATES = ['not_required', 'pending', 'approved', 'rejected'];
export const JOB_VISIBILITY_STATES = ['hidden', 'public'];

export const APPLICATION_STATUSES = [
  'applied',
  'under_review',
  'shortlisted',
  'interview_scheduled',
  'offered',
  'hired',
  'rejected',
  'withdrawn',
];

export const INTERVIEW_MODES = ['online', 'in-person'];
export const INTERVIEW_STATUSES = ['scheduled', 'completed', 'cancelled'];

export const MATCHING_WEIGHTS = Object.freeze({
  mandatorySkills: 50,
  preferredSkills: 20,
  experience: 15,
  education: 10,
  locationWorkMode: 5,
});

export const ALLOWED_RESUME_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
export const ALLOWED_UPLOAD_RESUME_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
export const ALLOWED_PROJECT_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const ALLOWED_CERTIFICATION_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
export const ALLOWED_COMPANY_LOGO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const ALLOWED_VERIFICATION_DOC_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
export const MAX_PROJECT_IMAGES = 5;
export const MAX_VERIFICATION_DOCS = 5;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isValidHttpUrl = (value) => {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};
