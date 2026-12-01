import {
  EDUCATION_LEVELS,
  EXPERIENCE_LEVELS,
  JOB_TYPES,
  WORK_MODES,
} from '../models/shared/constants.js';
import { AppError } from '../utils/AppError.js';
import { generateSecureToken } from '../utils/cryptoTokens.js';

export const IMPORTANT_EDIT_FIELDS = [
  'title',
  'mandatorySkills',
  'preferredSkills',
  'salaryRange',
  'minExperienceYears',
  'maxExperienceYears',
  'experienceLevel',
  'requiredEducationLevel',
  'qualifications',
  'location',
  'workMode',
  'applicationDeadline',
];

export const MINOR_EDIT_FIELDS = ['description', 'jobType'];

export const slugifyJobTitle = (title) => {
  const base = String(title || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return `${base || 'job'}-${generateSecureToken(3)}`;
};

export const normalizeSkillList = (skillsInput, label) => {
  if (skillsInput === undefined) return undefined;
  if (!Array.isArray(skillsInput)) {
    throw new AppError(`${label} must be an array of skills.`, 400, 'VALIDATION_ERROR');
  }
  const seen = new Set();
  const result = [];
  for (const item of skillsInput) {
    const rawName = typeof item === 'string' ? item : item?.name;
    const name = String(rawName || '').trim();
    if (!name) continue;
    if (name.length > 80) {
      throw new AppError(`${label} entries must not exceed 80 characters.`, 400, 'VALIDATION_ERROR');
    }
    const normalizedName = name.toLowerCase();
    if (seen.has(normalizedName)) continue;
    seen.add(normalizedName);
    result.push({
      ...(item?.skillId ? { skillId: item.skillId } : {}),
      name,
      normalizedName,
    });
  }
  return result;
};

export const normalizeQualifications = (input) => {
  if (input === undefined) return undefined;
  if (!Array.isArray(input)) {
    throw new AppError('Qualifications must be an array.', 400, 'VALIDATION_ERROR');
  }
  return input
    .map((q) => String(q || '').trim())
    .filter(Boolean)
    .slice(0, 20);
};

export const validateJobPayload = (payload = {}, { isUpdate = false } = {}) => {
  const clean = {};

  if (!isUpdate || payload.title !== undefined) {
    const title = String(payload.title || '').trim();
    if (title.length < 3 || title.length > 140) {
      throw new AppError('Job title must be between 3 and 140 characters.', 400, 'VALIDATION_ERROR');
    }
    clean.title = title;
  }

  if (!isUpdate || payload.description !== undefined) {
    const description = String(payload.description || '').trim();
    if (description.length < 20 || description.length > 8000) {
      throw new AppError(
        'Job description must be between 20 and 8000 characters.',
        400,
        'VALIDATION_ERROR',
      );
    }
    clean.description = description;
  }

  if (!isUpdate || payload.jobType !== undefined) {
    const jobType = String(payload.jobType || '').trim();
    if (!JOB_TYPES.includes(jobType)) {
      throw new AppError('Invalid job type.', 400, 'VALIDATION_ERROR');
    }
    clean.jobType = jobType;
  }

  if (payload.workMode !== undefined) {
    const workMode = String(payload.workMode || 'unspecified').trim();
    if (!WORK_MODES.includes(workMode)) {
      throw new AppError('Invalid work arrangement.', 400, 'VALIDATION_ERROR');
    }
    clean.workMode = workMode;
  }

  if (payload.location !== undefined) {
    clean.location = String(payload.location || '').trim().slice(0, 160) || undefined;
  }

  if (payload.experienceLevel !== undefined) {
    const level = String(payload.experienceLevel || 'unspecified').trim();
    if (!EXPERIENCE_LEVELS.includes(level)) {
      throw new AppError('Invalid experience level.', 400, 'VALIDATION_ERROR');
    }
    clean.experienceLevel = level;
  }

  if (payload.minExperienceYears !== undefined) {
    if (payload.minExperienceYears === '' || payload.minExperienceYears === null) {
      clean.minExperienceYears = undefined;
    } else {
      const minExp = Number(payload.minExperienceYears);
      if (!Number.isFinite(minExp) || minExp < 0 || minExp > 60) {
        throw new AppError('minExperienceYears must be between 0 and 60.', 400, 'VALIDATION_ERROR');
      }
      clean.minExperienceYears = minExp;
    }
  }

  if (payload.maxExperienceYears !== undefined) {
    if (payload.maxExperienceYears === '' || payload.maxExperienceYears === null) {
      clean.maxExperienceYears = undefined;
    } else {
      const maxExp = Number(payload.maxExperienceYears);
      if (!Number.isFinite(maxExp) || maxExp < 0 || maxExp > 60) {
        throw new AppError('maxExperienceYears must be between 0 and 60.', 400, 'VALIDATION_ERROR');
      }
      clean.maxExperienceYears = maxExp;
    }
  }

  if (
    clean.minExperienceYears !== undefined &&
    clean.maxExperienceYears !== undefined &&
    clean.maxExperienceYears < clean.minExperienceYears
  ) {
    throw new AppError(
      'maxExperienceYears must be greater than or equal to minExperienceYears.',
      400,
      'VALIDATION_ERROR',
    );
  }

  if (payload.requiredEducationLevel !== undefined) {
    const edu = String(payload.requiredEducationLevel || 'unspecified').trim();
    if (!EDUCATION_LEVELS.includes(edu)) {
      throw new AppError('Invalid requiredEducationLevel.', 400, 'VALIDATION_ERROR');
    }
    clean.requiredEducationLevel = edu;
  }

  const mandatorySkills = normalizeSkillList(payload.mandatorySkills, 'Mandatory skills');
  if (mandatorySkills !== undefined) clean.mandatorySkills = mandatorySkills;

  const preferredSkills = normalizeSkillList(payload.preferredSkills, 'Preferred skills');
  if (preferredSkills !== undefined) clean.preferredSkills = preferredSkills;

  const qualifications = normalizeQualifications(payload.qualifications);
  if (qualifications !== undefined) clean.qualifications = qualifications;

  if (payload.salaryRange !== undefined) {
    if (payload.salaryRange === null) {
      clean.salaryRange = undefined;
    } else {
      const sr = payload.salaryRange;
      const min = sr.min === '' || sr.min === undefined || sr.min === null ? undefined : Number(sr.min);
      const max = sr.max === '' || sr.max === undefined || sr.max === null ? undefined : Number(sr.max);
      if (min !== undefined && (!Number.isFinite(min) || min < 0)) {
        throw new AppError('Salary min must be a non-negative number.', 400, 'VALIDATION_ERROR');
      }
      if (max !== undefined && (!Number.isFinite(max) || max < 0)) {
        throw new AppError('Salary max must be a non-negative number.', 400, 'VALIDATION_ERROR');
      }
      if (min !== undefined && max !== undefined && max < min) {
        throw new AppError('Salary max must be greater than or equal to min.', 400, 'VALIDATION_ERROR');
      }
      const period = sr.period || 'yearly';
      if (!['hourly', 'monthly', 'yearly'].includes(period)) {
        throw new AppError('Invalid salary period.', 400, 'VALIDATION_ERROR');
      }
      const currency = String(sr.currency || 'INR').trim().toUpperCase().slice(0, 10) || 'INR';
      clean.salaryRange = {
        ...(min !== undefined ? { min } : {}),
        ...(max !== undefined ? { max } : {}),
        currency,
        period,
      };
    }
  }

  if (payload.applicationDeadline !== undefined) {
    if (payload.applicationDeadline === null || payload.applicationDeadline === '') {
      clean.applicationDeadline = undefined;
    } else {
      const parsed = new Date(payload.applicationDeadline);
      if (Number.isNaN(parsed.getTime())) {
        throw new AppError('Invalid applicationDeadline date.', 400, 'VALIDATION_ERROR');
      }
      if (parsed <= new Date()) {
        throw new AppError('applicationDeadline must be in the future.', 400, 'DEADLINE_INVALID');
      }
      clean.applicationDeadline = parsed;
    }
  }

  return clean;
};

export const sanitizeJob = (jobDoc) => ({
  id: String(jobDoc._id),
  companyId: String(jobDoc.companyId),
  createdBy: String(jobDoc.createdBy),
  assignedHiringManagers: (jobDoc.assignedHiringManagers || []).map(String),
  title: jobDoc.title,
  slug: jobDoc.slug,
  description: jobDoc.description,
  mandatorySkills: (jobDoc.mandatorySkills || []).map((s) => s.name),
  preferredSkills: (jobDoc.preferredSkills || []).map((s) => s.name),
  minExperienceYears: jobDoc.minExperienceYears ?? null,
  maxExperienceYears: jobDoc.maxExperienceYears ?? null,
  experienceLevel: jobDoc.experienceLevel || 'unspecified',
  requiredEducationLevel: jobDoc.requiredEducationLevel || 'unspecified',
  qualifications: jobDoc.qualifications || [],
  location: jobDoc.location || '',
  workMode: jobDoc.workMode || 'unspecified',
  jobType: jobDoc.jobType,
  salaryRange: jobDoc.salaryRange || null,
  status: jobDoc.status,
  approvalState: jobDoc.approvalState,
  visibility: jobDoc.visibility,
  applicationDeadline: jobDoc.applicationDeadline || null,
  publishedAt: jobDoc.publishedAt || null,
  closedAt: jobDoc.closedAt || null,
  moderationNote: jobDoc.moderationNote || '',
  createdAt: jobDoc.createdAt,
  updatedAt: jobDoc.updatedAt,
});

export const sanitizePublicJob = (jobDoc, companyDoc) => ({
  id: String(jobDoc._id),
  title: jobDoc.title,
  slug: jobDoc.slug,
  description: jobDoc.description,
  mandatorySkills: (jobDoc.mandatorySkills || []).map((s) => s.name),
  preferredSkills: (jobDoc.preferredSkills || []).map((s) => s.name),
  minExperienceYears: jobDoc.minExperienceYears ?? null,
  maxExperienceYears: jobDoc.maxExperienceYears ?? null,
  experienceLevel: jobDoc.experienceLevel || 'unspecified',
  requiredEducationLevel: jobDoc.requiredEducationLevel || 'unspecified',
  qualifications: jobDoc.qualifications || [],
  location: jobDoc.location || '',
  workMode: jobDoc.workMode || 'unspecified',
  jobType: jobDoc.jobType,
  salaryRange: jobDoc.salaryRange || null,
  applicationDeadline: jobDoc.applicationDeadline || null,
  publishedAt: jobDoc.publishedAt || jobDoc.createdAt,
  company: companyDoc
    ? {
        id: String(companyDoc._id),
        name: companyDoc.name,
        slug: companyDoc.slug,
        industry: companyDoc.industry,
        size: companyDoc.size || '',
        location: companyDoc.location,
        website: companyDoc.website || '',
        description: companyDoc.description,
        verificationStatus: companyDoc.verificationStatus,
        logoPath:
          companyDoc.verificationStatus === 'verified' && companyDoc.logo?.cloudinaryPublicId
            ? `/api/jobs/companies/${companyDoc._id}/logo`
            : null,
      }
    : null,
});

export const sanitizeApprovalRecord = (doc) => ({
  id: String(doc._id),
  jobId: String(doc.jobId),
  companyId: String(doc.companyId),
  isFirstCompanyJob: Boolean(doc.isFirstCompanyJob),
  status: doc.status,
  reviewNote: doc.reviewNote || '',
  reviewedAt: doc.reviewedAt || null,
  createdAt: doc.createdAt,
});

export const sanitizeEditRequest = (doc) => ({
  id: String(doc._id),
  jobId: String(doc.jobId),
  companyId: String(doc.companyId),
  proposedChanges: doc.proposedChanges,
  reason: doc.reason || '',
  status: doc.status,
  reviewNote: doc.reviewNote || '',
  reviewedAt: doc.reviewedAt || null,
  createdAt: doc.createdAt,
});
