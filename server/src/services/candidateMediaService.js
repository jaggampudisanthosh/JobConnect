import mongoose from 'mongoose';
import { Application } from '../models/Application.js';
import { CandidateProfile } from '../models/CandidateProfile.js';
import { Resume } from '../models/Resume.js';
import { Skill } from '../models/Skill.js';
import {
  CANDIDATE_WORK_MODES,
  EDUCATION_LEVELS,
  JOB_TYPES,
  MAX_PROJECT_IMAGES,
  SKILL_PROFICIENCIES,
  isValidHttpUrl,
} from '../models/shared/constants.js';
import { AppError } from '../utils/AppError.js';
import { runWithOptionalTransaction } from '../utils/transactions.js';
import { auditService as defaultAuditService } from './auditService.js';
import { cloudinaryService as defaultCloudinaryService } from './cloudinaryService.js';
import { sanitizeAssetMetadata, validateUploadedFile } from './fileValidationService.js';
import { normalizeSkillName } from './matchingAndEligibilityService.js';
import { recommendationService as defaultRecommendationService } from './recommendationService.js';

const VALID_CANDIDATE_EDU = EDUCATION_LEVELS.filter((lvl) => lvl !== 'unspecified');

const sanitizeResumeRecord = (resume, activeResumeId) => ({
  id: String(resume._id),
  fileName: resume.fileName,
  mimeType: resume.mimeType,
  sizeBytes: resume.sizeBytes,
  version: resume.version || 1,
  isActive: Boolean(resume.isActive),
  isDefault: Boolean(activeResumeId && String(resume._id) === String(activeResumeId)),
  archivedAt: resume.archivedAt || null,
  createdAt: resume.createdAt,
  updatedAt: resume.updatedAt,
  downloadPath: `/api/candidate/resumes/${resume._id}/file`,
});

const sanitizeProject = (proj) => ({
  id: String(proj._id),
  title: proj.title,
  description: proj.description,
  technologies: Array.isArray(proj.technologies) ? proj.technologies : [],
  projectUrl: proj.projectUrl || '',
  repositoryUrl: proj.repositoryUrl || '',
  startDate: proj.startDate || null,
  endDate: proj.endDate || null,
  images: (proj.images || []).map((img) => ({
    ...sanitizeAssetMetadata(img),
    downloadPath: `/api/candidate/projects/${proj._id}/images/${img.assetId}/file`,
  })),
});

const sanitizeCertification = (cert) => ({
  id: String(cert._id),
  name: cert.name,
  issuingOrganization: cert.issuingOrganization,
  credentialId: cert.credentialId || '',
  credentialUrl: cert.credentialUrl || '',
  issuedAt: cert.issuedAt || null,
  expiresAt: cert.expiresAt || null,
  certificateFile: cert.certificateFile
    ? {
        ...sanitizeAssetMetadata(cert.certificateFile),
        downloadPath: `/api/candidate/certifications/${cert._id}/file`,
      }
    : null,
});

const computeCompleteness = (profile) => {
  let score = 0;
  if (profile.headline) score += 15;
  if (profile.summary) score += 10;
  if (profile.currentLocation) score += 10;
  if (Array.isArray(profile.skills) && profile.skills.length > 0) score += 20;
  if (Array.isArray(profile.education) && profile.education.length > 0) score += 15;
  if (Array.isArray(profile.experience) && profile.experience.length > 0) score += 10;
  if (Array.isArray(profile.projects) && profile.projects.length > 0) score += 10;
  if (profile.activeResumeId) score += 10;
  return Math.min(100, score);
};

export const sanitizeCandidateProfile = (profile) => ({
  id: String(profile._id),
  userId: String(profile.userId),
  headline: profile.headline || '',
  summary: profile.summary || '',
  totalExperienceYears: profile.totalExperienceYears ?? 0,
  highestEducationLevel: profile.highestEducationLevel || 'none',
  currentLocation: profile.currentLocation || '',
  preferredLocations: Array.isArray(profile.preferredLocations) ? profile.preferredLocations : [],
  preferredWorkModes: Array.isArray(profile.preferredWorkModes) ? profile.preferredWorkModes : [],
  preferredJobTypes: Array.isArray(profile.preferredJobTypes) ? profile.preferredJobTypes : [],
  expectedSalary: profile.expectedSalary || { currency: 'INR' },
  skills: (profile.skills || []).map((s) => ({
    id: s._id ? String(s._id) : undefined,
    name: s.name,
    normalizedName: s.normalizedName,
    proficiency: s.proficiency || 'intermediate',
    yearsOfExperience: s.yearsOfExperience ?? 0,
  })),
  education: (profile.education || []).map((e) => ({
    id: e._id ? String(e._id) : undefined,
    institution: e.institution,
    degree: e.degree,
    fieldOfStudy: e.fieldOfStudy || '',
    educationLevel: e.educationLevel || 'bachelors',
    startYear: e.startYear || null,
    endYear: e.endYear || null,
    isCurrent: Boolean(e.isCurrent),
  })),
  experience: (profile.experience || []).map((ex) => ({
    id: ex._id ? String(ex._id) : undefined,
    companyName: ex.companyName,
    title: ex.title,
    location: ex.location || '',
    workMode: ex.workMode || '',
    startDate: ex.startDate,
    endDate: ex.endDate || null,
    isCurrent: Boolean(ex.isCurrent),
    description: ex.description || '',
  })),
  projects: (profile.projects || []).map(sanitizeProject),
  certifications: (profile.certifications || []).map(sanitizeCertification),
  activeResumeId: profile.activeResumeId ? String(profile.activeResumeId) : null,
  profileCompleteness: computeCompleteness(profile),
  updatedAt: profile.updatedAt,
});

const validateProjectPayload = (payload = {}, { isUpdate = false } = {}) => {
  const clean = {};
  if (!isUpdate || payload.title !== undefined) {
    const title = String(payload.title || '').trim();
    if (title.length < 2 || title.length > 140) {
      throw new AppError('Project title must be between 2 and 140 characters.', 400, 'VALIDATION_ERROR');
    }
    clean.title = title;
  }
  if (!isUpdate || payload.description !== undefined) {
    const description = String(payload.description || '').trim();
    if (description.length < 5 || description.length > 2000) {
      throw new AppError(
        'Project description must be between 5 and 2000 characters.',
        400,
        'VALIDATION_ERROR',
      );
    }
    clean.description = description;
  }
  if (payload.technologies !== undefined) {
    const raw = Array.isArray(payload.technologies)
      ? payload.technologies
      : String(payload.technologies || '').split(',');
    clean.technologies = raw
      .map((t) => String(t).trim())
      .filter(Boolean)
      .slice(0, 20);
  }
  if (payload.projectUrl !== undefined) {
    const url = String(payload.projectUrl || '').trim();
    if (url && !isValidHttpUrl(url)) {
      throw new AppError('Project URL must be a valid http/https URL.', 400, 'VALIDATION_ERROR');
    }
    clean.projectUrl = url || undefined;
  }
  if (payload.repositoryUrl !== undefined) {
    const url = String(payload.repositoryUrl || '').trim();
    if (url && !isValidHttpUrl(url)) {
      throw new AppError('Repository URL must be a valid http/https URL.', 400, 'VALIDATION_ERROR');
    }
    clean.repositoryUrl = url || undefined;
  }
  if (payload.startDate !== undefined) {
    clean.startDate = payload.startDate ? new Date(payload.startDate) : undefined;
  }
  if (payload.endDate !== undefined) {
    clean.endDate = payload.endDate ? new Date(payload.endDate) : undefined;
  }
  return clean;
};

const validateCertificationPayload = (payload = {}, { isUpdate = false } = {}) => {
  const clean = {};
  if (!isUpdate || payload.name !== undefined) {
    const name = String(payload.name || '').trim();
    if (name.length < 2 || name.length > 160) {
      throw new AppError(
        'Certification name must be between 2 and 160 characters.',
        400,
        'VALIDATION_ERROR',
      );
    }
    clean.name = name;
  }
  if (!isUpdate || payload.issuingOrganization !== undefined) {
    const org = String(payload.issuingOrganization || '').trim();
    if (org.length < 2 || org.length > 160) {
      throw new AppError(
        'Issuing organization must be between 2 and 160 characters.',
        400,
        'VALIDATION_ERROR',
      );
    }
    clean.issuingOrganization = org;
  }
  if (payload.credentialId !== undefined) {
    clean.credentialId = String(payload.credentialId || '').trim().slice(0, 120) || undefined;
  }
  if (payload.credentialUrl !== undefined) {
    const url = String(payload.credentialUrl || '').trim();
    if (url && !isValidHttpUrl(url)) {
      throw new AppError('Credential URL must be a valid http/https URL.', 400, 'VALIDATION_ERROR');
    }
    clean.credentialUrl = url || undefined;
  }
  if (payload.issuedAt !== undefined) {
    clean.issuedAt = payload.issuedAt ? new Date(payload.issuedAt) : undefined;
  }
  if (payload.expiresAt !== undefined) {
    clean.expiresAt = payload.expiresAt ? new Date(payload.expiresAt) : undefined;
  }
  return clean;
};

export const createCandidateMediaService = ({
  CandidateProfileModel = CandidateProfile,
  ResumeModel = Resume,
  ApplicationModel = Application,
  SkillModel = null,
  cloudinaryService = defaultCloudinaryService,
  recommendationService = null,
  auditService = defaultAuditService,
  withTransaction = runWithOptionalTransaction,
} = {}) => {
  const getOrCreateProfileDoc = async (candidateId) => {
    let profile = await CandidateProfileModel.findOne({ userId: candidateId });
    if (!profile) {
      profile = await CandidateProfileModel.create({
        userId: candidateId,
        highestEducationLevel: 'none',
        totalExperienceYears: 0,
        skills: [],
        education: [],
        experience: [],
        projects: [],
        certifications: [],
      });
    }
    return profile;
  };

  const getProfile = async (candidateId) => {
    const profile = await getOrCreateProfileDoc(candidateId);
    return sanitizeCandidateProfile(profile);
  };

  const updateProfile = async (candidateId, payload = {}) => {
    const profile = await getOrCreateProfileDoc(candidateId);

    if (payload.headline !== undefined) {
      profile.headline = String(payload.headline || '').trim().slice(0, 160);
    }
    if (payload.summary !== undefined) {
      profile.summary = String(payload.summary || '').trim().slice(0, 2000);
    }
    if (payload.totalExperienceYears !== undefined && payload.totalExperienceYears !== '') {
      const yrs = Number(payload.totalExperienceYears);
      if (!Number.isFinite(yrs) || yrs < 0 || yrs > 60) {
        throw new AppError('Experience years must be between 0 and 60.', 400, 'VALIDATION_ERROR');
      }
      profile.totalExperienceYears = yrs;
    }
    if (payload.highestEducationLevel !== undefined) {
      const edu = String(payload.highestEducationLevel || '').trim();
      if (!VALID_CANDIDATE_EDU.includes(edu)) {
        throw new AppError('Invalid highestEducationLevel.', 400, 'VALIDATION_ERROR');
      }
      profile.highestEducationLevel = edu;
    }
    if (payload.currentLocation !== undefined) {
      profile.currentLocation = String(payload.currentLocation || '').trim().slice(0, 120);
    }
    if (payload.preferredLocations !== undefined) {
      const list = Array.isArray(payload.preferredLocations)
        ? payload.preferredLocations
        : String(payload.preferredLocations || '').split(',');
      profile.preferredLocations = list
        .map((l) => String(l).trim())
        .filter(Boolean)
        .slice(0, 15);
    }
    if (payload.preferredWorkModes !== undefined) {
      const modes = Array.isArray(payload.preferredWorkModes) ? payload.preferredWorkModes : [];
      for (const m of modes) {
        if (!CANDIDATE_WORK_MODES.includes(m)) {
          throw new AppError(`Invalid work mode: ${m}`, 400, 'VALIDATION_ERROR');
        }
      }
      profile.preferredWorkModes = [...new Set(modes)];
    }
    if (payload.preferredJobTypes !== undefined) {
      const types = Array.isArray(payload.preferredJobTypes) ? payload.preferredJobTypes : [];
      for (const t of types) {
        if (!JOB_TYPES.includes(t)) {
          throw new AppError(`Invalid job type: ${t}`, 400, 'VALIDATION_ERROR');
        }
      }
      profile.preferredJobTypes = [...new Set(types)];
    }
    if (payload.skills !== undefined) {
      if (!Array.isArray(payload.skills)) {
        throw new AppError('skills must be an array.', 400, 'VALIDATION_ERROR');
      }
      const catalogSkills = SkillModel ? await SkillModel.find({ isActive: true }).lean() : [];
      const catalogLookup = new Map();
      for (const cs of catalogSkills) {
        catalogLookup.set(normalizeSkillName(cs.normalizedName || cs.name), cs);
        for (const al of cs.aliases || []) {
          const normAl = normalizeSkillName(al);
          if (normAl && !catalogLookup.has(normAl)) catalogLookup.set(normAl, cs);
        }
      }

      const seen = new Set();
      const nextSkills = [];
      for (const sk of payload.skills) {
        const name = String(typeof sk === 'string' ? sk : sk?.name || '').trim();
        if (!name) continue;
        const normalizedName = normalizeSkillName(name);
        if (seen.has(normalizedName)) continue;
        seen.add(normalizedName);
        const catalogMatch = catalogLookup.get(normalizedName);
        const proficiency = SKILL_PROFICIENCIES.includes(sk?.proficiency)
          ? sk.proficiency
          : 'intermediate';
        const yearsOfExperience = Number.isFinite(Number(sk?.yearsOfExperience))
          ? Math.max(0, Math.min(50, Number(sk.yearsOfExperience)))
          : 0;
        nextSkills.push({
          _id: sk?.id && mongoose.Types.ObjectId.isValid(sk.id) ? sk.id : new mongoose.Types.ObjectId(),
          ...(catalogMatch?._id ? { skillId: catalogMatch._id } : {}),
          name: name.slice(0, 80),
          normalizedName,
          proficiency,
          yearsOfExperience,
        });
      }
      profile.skills = nextSkills;
    }

    profile.profileCompleteness = computeCompleteness(profile);
    await profile.save();
    if (recommendationService) {
      await recommendationService.invalidateForCandidate(candidateId);
    }
    return sanitizeCandidateProfile(profile);
  };

  // --- RESUMES ---
  const listResumes = async (candidateId) => {
    const [profile, resumes] = await Promise.all([
      getOrCreateProfileDoc(candidateId),
      ResumeModel.find({ candidateId }).lean(),
    ]);

    const sorted = [...resumes].sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      return (b.version || 1) - (a.version || 1);
    });

    return {
      resumes: sorted.map((r) => sanitizeResumeRecord(r, profile.activeResumeId)),
      activeResumeId: profile.activeResumeId ? String(profile.activeResumeId) : null,
      cloudinaryConfigured: cloudinaryService.isConfigured(),
    };
  };

  const uploadResume = async ({ candidateId, file, setAsDefault = true, ipAddress }) => {
    const validated = validateUploadedFile(file, 'RESUME');
    const profile = await getOrCreateProfileDoc(candidateId);

    const existing = await ResumeModel.find({ candidateId }).lean();
    const maxVersion = existing.reduce((max, r) => Math.max(max, r.version || 1), 0);

    const uploaded = await cloudinaryService.uploadBuffer({
      buffer: validated.buffer,
      category: 'resumes',
      ownerId: String(candidateId),
      resourceType: 'raw',
      deliveryType: 'authenticated',
    });

    try {
      const created = await withTransaction(async (dbSession) => {
        const opts = dbSession ? { session: dbSession } : {};
        const [resume] = await ResumeModel.create(
          [
            {
              candidateId,
              profileId: profile._id,
              storageProvider: 'cloudinary',
              cloudinaryPublicId: uploaded.cloudinaryPublicId,
              cloudinaryAssetId: uploaded.cloudinaryAssetId,
              resourceType: 'raw',
              deliveryType: 'authenticated',
              fileName: validated.fileName,
              mimeType: validated.mimeType,
              sizeBytes: validated.sizeBytes,
              version: maxVersion + 1,
              isActive: true,
            },
          ],
          opts,
        );

        if (setAsDefault || !profile.activeResumeId) {
          profile.activeResumeId = resume._id;
          profile.profileCompleteness = computeCompleteness(profile);
          await profile.save(opts);
        }

        await auditService.recordAudit(
          {
            actorId: candidateId,
            actorRole: 'candidate',
            action: 'RESUME_UPLOADED',
            resourceType: 'Resume',
            resourceId: resume._id,
            metadata: {
              fileName: validated.fileName,
              mimeType: validated.mimeType,
              sizeBytes: validated.sizeBytes,
              version: resume.version,
            },
            ipAddress,
          },
          dbSession,
        );

        return resume;
      });

      return sanitizeResumeRecord(created, profile.activeResumeId);
    } catch (error) {
      await cloudinaryService.deleteAsset({
        cloudinaryPublicId: uploaded.cloudinaryPublicId,
        resourceType: 'raw',
        deliveryType: 'authenticated',
      });
      throw error;
    }
  };

  const setDefaultResume = async ({ candidateId, resumeId, ipAddress }) => {
    const resume = await ResumeModel.findById(resumeId);
    if (!resume) {
      throw new AppError('Resume not found.', 404, 'RESUME_NOT_FOUND');
    }
    if (String(resume.candidateId) !== String(candidateId)) {
      throw new AppError('You do not own this resume.', 403, 'FORBIDDEN');
    }
    if (!resume.isActive) {
      throw new AppError('Archived resumes cannot be set as default.', 400, 'RESUME_ARCHIVED');
    }

    const profile = await getOrCreateProfileDoc(candidateId);
    profile.activeResumeId = resume._id;
    profile.profileCompleteness = computeCompleteness(profile);
    await profile.save();

    await auditService.recordAudit({
      actorId: candidateId,
      actorRole: 'candidate',
      action: 'RESUME_DEFAULT_UPDATED',
      resourceType: 'Resume',
      resourceId: resume._id,
      metadata: { version: resume.version || 1 },
      ipAddress,
    });

    return sanitizeResumeRecord(resume, profile.activeResumeId);
  };

  const replaceResume = async ({ candidateId, resumeId, file, ipAddress }) => {
    const oldResume = await ResumeModel.findById(resumeId);
    if (!oldResume) {
      throw new AppError('Resume not found.', 404, 'RESUME_NOT_FOUND');
    }
    if (String(oldResume.candidateId) !== String(candidateId)) {
      throw new AppError('You do not own this resume.', 403, 'FORBIDDEN');
    }

    const validated = validateUploadedFile(file, 'RESUME');
    const profile = await getOrCreateProfileDoc(candidateId);
    const allResumes = await ResumeModel.find({ candidateId }).lean();
    const maxVersion = allResumes.reduce((max, r) => Math.max(max, r.version || 1), 0);

    const uploaded = await cloudinaryService.uploadBuffer({
      buffer: validated.buffer,
      category: 'resumes',
      ownerId: String(candidateId),
      resourceType: 'raw',
      deliveryType: 'authenticated',
    });

    const wasDefault = String(profile.activeResumeId || '') === String(oldResume._id);

    try {
      const nextResume = await withTransaction(async (dbSession) => {
        const opts = dbSession ? { session: dbSession } : {};

        oldResume.isActive = false;
        oldResume.archivedAt = oldResume.archivedAt || new Date();
        await oldResume.save(opts);

        const [created] = await ResumeModel.create(
          [
            {
              candidateId,
              profileId: profile._id,
              storageProvider: 'cloudinary',
              cloudinaryPublicId: uploaded.cloudinaryPublicId,
              cloudinaryAssetId: uploaded.cloudinaryAssetId,
              resourceType: 'raw',
              deliveryType: 'authenticated',
              fileName: validated.fileName,
              mimeType: validated.mimeType,
              sizeBytes: validated.sizeBytes,
              version: maxVersion + 1,
              isActive: true,
            },
          ],
          opts,
        );

        if (wasDefault || !profile.activeResumeId) {
          profile.activeResumeId = created._id;
          profile.profileCompleteness = computeCompleteness(profile);
          await profile.save(opts);
        }

        await auditService.recordAudit(
          {
            actorId: candidateId,
            actorRole: 'candidate',
            action: 'RESUME_REPLACED',
            resourceType: 'Resume',
            resourceId: created._id,
            metadata: {
              replacedResumeId: String(oldResume._id),
              previousVersion: oldResume.version || 1,
              newVersion: created.version,
              fileName: validated.fileName,
            },
            ipAddress,
          },
          dbSession,
        );

        return created;
      });

      return sanitizeResumeRecord(nextResume, profile.activeResumeId);
    } catch (error) {
      await cloudinaryService.deleteAsset({
        cloudinaryPublicId: uploaded.cloudinaryPublicId,
        resourceType: 'raw',
        deliveryType: 'authenticated',
      });
      throw error;
    }
  };

  const archiveResume = async ({ candidateId, resumeId, ipAddress }) => {
    const resume = await ResumeModel.findById(resumeId);
    if (!resume) {
      throw new AppError('Resume not found.', 404, 'RESUME_NOT_FOUND');
    }
    if (String(resume.candidateId) !== String(candidateId)) {
      throw new AppError('You do not own this resume.', 403, 'FORBIDDEN');
    }
    if (!resume.isActive) {
      throw new AppError('Resume is already archived.', 409, 'ALREADY_ARCHIVED');
    }

    const profile = await getOrCreateProfileDoc(candidateId);
    resume.isActive = false;
    resume.archivedAt = new Date();
    await resume.save();

    if (String(profile.activeResumeId || '') === String(resume._id)) {
      const remaining = await ResumeModel.find({ candidateId, isActive: true }).lean();
      const nextDefault = [...remaining].sort((a, b) => (b.version || 1) - (a.version || 1))[0] || null;
      profile.activeResumeId = nextDefault ? nextDefault._id : undefined;
      profile.profileCompleteness = computeCompleteness(profile);
      await profile.save();
    }

    await auditService.recordAudit({
      actorId: candidateId,
      actorRole: 'candidate',
      action: 'RESUME_ARCHIVED',
      resourceType: 'Resume',
      resourceId: resume._id,
      metadata: { version: resume.version || 1 },
      ipAddress,
    });

    return sanitizeResumeRecord(resume, profile.activeResumeId);
  };

  const deleteResume = async ({ candidateId, resumeId, ipAddress }) => {
    const resume = await ResumeModel.findById(resumeId);
    if (!resume) {
      throw new AppError('Resume not found.', 404, 'RESUME_NOT_FOUND');
    }
    if (String(resume.candidateId) !== String(candidateId)) {
      throw new AppError('You do not own this resume.', 403, 'FORBIDDEN');
    }

    const candidateApps = await ApplicationModel.find({ candidateId }).lean();
    const isReferenced = candidateApps.some(
      (app) => String(app.resumeSnapshot?.resumeId || '') === String(resume._id),
    );
    if (isReferenced) {
      throw new AppError(
        'This resume is referenced by submitted application snapshots and cannot be permanently deleted. Archive it instead to preserve application history.',
        409,
        'RESUME_IN_USE',
      );
    }

    const profile = await getOrCreateProfileDoc(candidateId);
    await ResumeModel.deleteOne({ _id: resume._id, candidateId });

    if (String(profile.activeResumeId || '') === String(resume._id)) {
      const remaining = await ResumeModel.find({ candidateId, isActive: true }).lean();
      const nextDefault = [...remaining].sort((a, b) => (b.version || 1) - (a.version || 1))[0] || null;
      profile.activeResumeId = nextDefault ? nextDefault._id : undefined;
      profile.profileCompleteness = computeCompleteness(profile);
      await profile.save();
    }

    await cloudinaryService.deleteAsset({
      cloudinaryPublicId: resume.cloudinaryPublicId,
      resourceType: resume.resourceType || 'raw',
      deliveryType: resume.deliveryType || 'authenticated',
    });

    await auditService.recordAudit({
      actorId: candidateId,
      actorRole: 'candidate',
      action: 'RESUME_DELETED',
      resourceType: 'Resume',
      resourceId: resume._id,
      metadata: { fileName: resume.fileName, version: resume.version || 1 },
      ipAddress,
    });

    return { deletedId: String(resume._id), activeResumeId: profile.activeResumeId ? String(profile.activeResumeId) : null };
  };

  const getCandidateResumeFile = async ({ candidateId, resumeId, ipAddress }) => {
    const resume = await ResumeModel.findById(resumeId);
    if (!resume) {
      throw new AppError('Resume not found.', 404, 'RESUME_NOT_FOUND');
    }
    if (String(resume.candidateId) !== String(candidateId)) {
      throw new AppError('You do not have access to this resume.', 403, 'FORBIDDEN');
    }

    const { buffer, contentType } = await cloudinaryService.fetchAssetBuffer({
      cloudinaryPublicId: resume.cloudinaryPublicId,
      resourceType: resume.resourceType || 'raw',
      deliveryType: resume.deliveryType || 'authenticated',
      mimeType: resume.mimeType,
      fileName: resume.fileName,
    });

    await auditService.recordAudit({
      actorId: candidateId,
      actorRole: 'candidate',
      action: 'RESUME_FILE_ACCESSED',
      resourceType: 'Resume',
      resourceId: resume._id,
      metadata: { fileName: resume.fileName },
      ipAddress,
    });

    return {
      buffer,
      contentType: resume.mimeType || contentType,
      fileName: resume.fileName,
    };
  };

  // --- PROJECTS & PROJECT IMAGES ---
  const createProject = async (candidateId, payload) => {
    const clean = validateProjectPayload(payload, { isUpdate: false });
    const profile = await getOrCreateProfileDoc(candidateId);
    const project = {
      _id: new mongoose.Types.ObjectId(),
      ...clean,
      images: [],
    };
    profile.projects = [...(profile.projects || []), project];
    profile.profileCompleteness = computeCompleteness(profile);
    await profile.save();
    return sanitizeProject(profile.projects.at(-1));
  };

  const updateProject = async (candidateId, projectId, payload) => {
    const clean = validateProjectPayload(payload, { isUpdate: true });
    const profile = await getOrCreateProfileDoc(candidateId);
    const proj = (profile.projects || []).find((p) => String(p._id) === String(projectId));
    if (!proj) {
      throw new AppError('Project not found.', 404, 'PROJECT_NOT_FOUND');
    }
    Object.assign(proj, clean);
    await profile.save();
    return sanitizeProject(proj);
  };

  const deleteProject = async (candidateId, projectId) => {
    const profile = await getOrCreateProfileDoc(candidateId);
    const proj = (profile.projects || []).find((p) => String(p._id) === String(projectId));
    if (!proj) {
      throw new AppError('Project not found.', 404, 'PROJECT_NOT_FOUND');
    }
    const oldImages = [...(proj.images || [])];
    profile.projects = (profile.projects || []).filter((p) => String(p._id) !== String(projectId));
    profile.profileCompleteness = computeCompleteness(profile);
    await profile.save();

    await Promise.all(
      oldImages.map((img) =>
        cloudinaryService.deleteAsset({
          cloudinaryPublicId: img.cloudinaryPublicId,
          resourceType: 'image',
          deliveryType: img.deliveryType || 'authenticated',
        }),
      ),
    );
    return { deletedId: String(projectId) };
  };

  const uploadProjectImage = async ({ candidateId, projectId, file, ipAddress }) => {
    const validated = validateUploadedFile(file, 'PROJECT_IMAGE');
    const profile = await getOrCreateProfileDoc(candidateId);
    const proj = (profile.projects || []).find((p) => String(p._id) === String(projectId));
    if (!proj) {
      throw new AppError('Project not found.', 404, 'PROJECT_NOT_FOUND');
    }
    if ((proj.images || []).length >= MAX_PROJECT_IMAGES) {
      throw new AppError(
        `A project can have at most ${MAX_PROJECT_IMAGES} images.`,
        400,
        'PROJECT_IMAGE_LIMIT_REACHED',
      );
    }

    const uploaded = await cloudinaryService.uploadBuffer({
      buffer: validated.buffer,
      category: `projects/${projectId}`,
      ownerId: String(candidateId),
      resourceType: 'image',
      deliveryType: 'authenticated',
    });

    try {
      const asset = {
        assetId: uploaded.assetId,
        cloudinaryPublicId: uploaded.cloudinaryPublicId,
        resourceType: 'image',
        deliveryType: 'authenticated',
        fileName: validated.fileName,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        uploadedAt: new Date(),
      };
      proj.images = [...(proj.images || []), asset];
      await profile.save();

      await auditService.recordAudit({
        actorId: candidateId,
        actorRole: 'candidate',
        action: 'PROJECT_IMAGE_UPLOADED',
        resourceType: 'CandidateProfile',
        resourceId: profile._id,
        metadata: { projectId: String(projectId), assetId: asset.assetId },
        ipAddress,
      });

      return sanitizeProject(proj);
    } catch (error) {
      await cloudinaryService.deleteAsset({
        cloudinaryPublicId: uploaded.cloudinaryPublicId,
        resourceType: 'image',
        deliveryType: 'authenticated',
      });
      throw error;
    }
  };

  const replaceProjectImage = async ({ candidateId, projectId, assetId, file, ipAddress }) => {
    const validated = validateUploadedFile(file, 'PROJECT_IMAGE');
    const profile = await getOrCreateProfileDoc(candidateId);
    const proj = (profile.projects || []).find((p) => String(p._id) === String(projectId));
    if (!proj) {
      throw new AppError('Project not found.', 404, 'PROJECT_NOT_FOUND');
    }
    const existingIdx = (proj.images || []).findIndex((img) => img.assetId === assetId);
    if (existingIdx < 0) {
      throw new AppError('Project image not found.', 404, 'ASSET_NOT_FOUND');
    }
    const oldImg = proj.images[existingIdx];

    const uploaded = await cloudinaryService.uploadBuffer({
      buffer: validated.buffer,
      category: `projects/${projectId}`,
      ownerId: String(candidateId),
      resourceType: 'image',
      deliveryType: 'authenticated',
    });

    try {
      const replacement = {
        assetId: uploaded.assetId,
        cloudinaryPublicId: uploaded.cloudinaryPublicId,
        resourceType: 'image',
        deliveryType: 'authenticated',
        fileName: validated.fileName,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        uploadedAt: new Date(),
      };
      proj.images[existingIdx] = replacement;
      await profile.save();

      await cloudinaryService.deleteAsset({
        cloudinaryPublicId: oldImg.cloudinaryPublicId,
        resourceType: 'image',
        deliveryType: oldImg.deliveryType || 'authenticated',
      });

      await auditService.recordAudit({
        actorId: candidateId,
        actorRole: 'candidate',
        action: 'PROJECT_IMAGE_REPLACED',
        resourceType: 'CandidateProfile',
        resourceId: profile._id,
        metadata: { projectId: String(projectId), oldAssetId: assetId, newAssetId: replacement.assetId },
        ipAddress,
      });

      return sanitizeProject(proj);
    } catch (error) {
      await cloudinaryService.deleteAsset({
        cloudinaryPublicId: uploaded.cloudinaryPublicId,
        resourceType: 'image',
        deliveryType: 'authenticated',
      });
      throw error;
    }
  };

  const deleteProjectImage = async ({ candidateId, projectId, assetId, ipAddress }) => {
    const profile = await getOrCreateProfileDoc(candidateId);
    const proj = (profile.projects || []).find((p) => String(p._id) === String(projectId));
    if (!proj) {
      throw new AppError('Project not found.', 404, 'PROJECT_NOT_FOUND');
    }
    const target = (proj.images || []).find((img) => img.assetId === assetId);
    if (!target) {
      throw new AppError('Project image not found.', 404, 'ASSET_NOT_FOUND');
    }
    proj.images = (proj.images || []).filter((img) => img.assetId !== assetId);
    await profile.save();

    await cloudinaryService.deleteAsset({
      cloudinaryPublicId: target.cloudinaryPublicId,
      resourceType: 'image',
      deliveryType: target.deliveryType || 'authenticated',
    });

    await auditService.recordAudit({
      actorId: candidateId,
      actorRole: 'candidate',
      action: 'PROJECT_IMAGE_DELETED',
      resourceType: 'CandidateProfile',
      resourceId: profile._id,
      metadata: { projectId: String(projectId), assetId },
      ipAddress,
    });

    return sanitizeProject(proj);
  };

  const getProjectImageFile = async ({ candidateId, projectId, assetId }) => {
    const profile = await getOrCreateProfileDoc(candidateId);
    const proj = (profile.projects || []).find((p) => String(p._id) === String(projectId));
    if (!proj) {
      throw new AppError('Project not found.', 404, 'PROJECT_NOT_FOUND');
    }
    const img = (proj.images || []).find((item) => item.assetId === assetId);
    if (!img) {
      throw new AppError('Project image not found.', 404, 'ASSET_NOT_FOUND');
    }
    const { buffer, contentType } = await cloudinaryService.fetchAssetBuffer({
      cloudinaryPublicId: img.cloudinaryPublicId,
      resourceType: 'image',
      deliveryType: img.deliveryType || 'authenticated',
      mimeType: img.mimeType,
      fileName: img.fileName,
    });
    return { buffer, contentType: img.mimeType || contentType, fileName: img.fileName };
  };

  // --- CERTIFICATIONS & FILES ---
  const createCertification = async (candidateId, payload) => {
    const clean = validateCertificationPayload(payload, { isUpdate: false });
    const profile = await getOrCreateProfileDoc(candidateId);
    const cert = {
      _id: new mongoose.Types.ObjectId(),
      ...clean,
    };
    profile.certifications = [...(profile.certifications || []), cert];
    await profile.save();
    return sanitizeCertification(profile.certifications.at(-1));
  };

  const updateCertification = async (candidateId, certId, payload) => {
    const clean = validateCertificationPayload(payload, { isUpdate: true });
    const profile = await getOrCreateProfileDoc(candidateId);
    const cert = (profile.certifications || []).find((c) => String(c._id) === String(certId));
    if (!cert) {
      throw new AppError('Certification not found.', 404, 'CERTIFICATION_NOT_FOUND');
    }
    Object.assign(cert, clean);
    await profile.save();
    return sanitizeCertification(cert);
  };

  const deleteCertification = async (candidateId, certId) => {
    const profile = await getOrCreateProfileDoc(candidateId);
    const cert = (profile.certifications || []).find((c) => String(c._id) === String(certId));
    if (!cert) {
      throw new AppError('Certification not found.', 404, 'CERTIFICATION_NOT_FOUND');
    }
    const oldFile = cert.certificateFile;
    profile.certifications = (profile.certifications || []).filter(
      (c) => String(c._id) !== String(certId),
    );
    await profile.save();

    if (oldFile?.cloudinaryPublicId) {
      await cloudinaryService.deleteAsset({
        cloudinaryPublicId: oldFile.cloudinaryPublicId,
        resourceType: oldFile.resourceType || 'raw',
        deliveryType: oldFile.deliveryType || 'authenticated',
      });
    }
    return { deletedId: String(certId) };
  };

  const uploadCertificationFile = async ({ candidateId, certId, file, ipAddress }) => {
    const validated = validateUploadedFile(file, 'CERTIFICATION');
    const profile = await getOrCreateProfileDoc(candidateId);
    const cert = (profile.certifications || []).find((c) => String(c._id) === String(certId));
    if (!cert) {
      throw new AppError('Certification not found.', 404, 'CERTIFICATION_NOT_FOUND');
    }
    const previousFile = cert.certificateFile;

    const uploaded = await cloudinaryService.uploadBuffer({
      buffer: validated.buffer,
      category: `certifications/${certId}`,
      ownerId: String(candidateId),
      resourceType: validated.resourceType,
      deliveryType: 'authenticated',
    });

    try {
      cert.certificateFile = {
        assetId: uploaded.assetId,
        cloudinaryPublicId: uploaded.cloudinaryPublicId,
        resourceType: validated.resourceType,
        deliveryType: 'authenticated',
        fileName: validated.fileName,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
        uploadedAt: new Date(),
      };
      await profile.save();

      if (previousFile?.cloudinaryPublicId) {
        await cloudinaryService.deleteAsset({
          cloudinaryPublicId: previousFile.cloudinaryPublicId,
          resourceType: previousFile.resourceType || 'raw',
          deliveryType: previousFile.deliveryType || 'authenticated',
        });
      }

      await auditService.recordAudit({
        actorId: candidateId,
        actorRole: 'candidate',
        action: 'CERTIFICATION_FILE_UPLOADED',
        resourceType: 'CandidateProfile',
        resourceId: profile._id,
        metadata: { certificationId: String(certId), assetId: uploaded.assetId },
        ipAddress,
      });

      return sanitizeCertification(cert);
    } catch (error) {
      await cloudinaryService.deleteAsset({
        cloudinaryPublicId: uploaded.cloudinaryPublicId,
        resourceType: validated.resourceType,
        deliveryType: 'authenticated',
      });
      throw error;
    }
  };

  const deleteCertificationFile = async ({ candidateId, certId, ipAddress }) => {
    const profile = await getOrCreateProfileDoc(candidateId);
    const cert = (profile.certifications || []).find((c) => String(c._id) === String(certId));
    if (!cert || !cert.certificateFile) {
      throw new AppError('Certification document not found.', 404, 'ASSET_NOT_FOUND');
    }
    const oldFile = cert.certificateFile;
    cert.certificateFile = undefined;
    await profile.save();

    await cloudinaryService.deleteAsset({
      cloudinaryPublicId: oldFile.cloudinaryPublicId,
      resourceType: oldFile.resourceType || 'raw',
      deliveryType: oldFile.deliveryType || 'authenticated',
    });

    await auditService.recordAudit({
      actorId: candidateId,
      actorRole: 'candidate',
      action: 'CERTIFICATION_FILE_DELETED',
      resourceType: 'CandidateProfile',
      resourceId: profile._id,
      metadata: { certificationId: String(certId) },
      ipAddress,
    });

    return sanitizeCertification(cert);
  };

  const getCertificationFile = async ({ candidateId, certId }) => {
    const profile = await getOrCreateProfileDoc(candidateId);
    const cert = (profile.certifications || []).find((c) => String(c._id) === String(certId));
    if (!cert || !cert.certificateFile) {
      throw new AppError('Certification document not found.', 404, 'ASSET_NOT_FOUND');
    }
    const fileMeta = cert.certificateFile;
    const { buffer, contentType } = await cloudinaryService.fetchAssetBuffer({
      cloudinaryPublicId: fileMeta.cloudinaryPublicId,
      resourceType: fileMeta.resourceType || 'raw',
      deliveryType: fileMeta.deliveryType || 'authenticated',
      mimeType: fileMeta.mimeType,
      fileName: fileMeta.fileName,
    });
    return {
      buffer,
      contentType: fileMeta.mimeType || contentType,
      fileName: fileMeta.fileName,
    };
  };

  return {
    getProfile,
    updateProfile,
    listResumes,
    uploadResume,
    setDefaultResume,
    replaceResume,
    archiveResume,
    deleteResume,
    getCandidateResumeFile,
    createProject,
    updateProject,
    deleteProject,
    uploadProjectImage,
    replaceProjectImage,
    deleteProjectImage,
    getProjectImageFile,
    createCertification,
    updateCertification,
    deleteCertification,
    uploadCertificationFile,
    deleteCertificationFile,
    getCertificationFile,
  };
};

export const candidateMediaService = createCandidateMediaService({
  SkillModel: Skill,
  recommendationService: defaultRecommendationService,
});
