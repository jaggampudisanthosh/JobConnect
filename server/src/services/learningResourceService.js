import mongoose from 'mongoose';
import { CandidateLearningItem } from '../models/CandidateLearningItem.js';
import { LearningResource } from '../models/LearningResource.js';
import { isValidHttpUrl } from '../models/shared/constants.js';
import { Skill } from '../models/Skill.js';
import { AppError } from '../utils/AppError.js';
import { auditService as defaultAuditService } from './auditService.js';
import { normalizeSkillName } from './matchingAndEligibilityService.js';
import { skillGapService as defaultSkillGapService } from './skillGapService.js';

const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'];
const RESOURCE_TYPES = ['course', 'documentation', 'video', 'project', 'article'];
const PROGRESS_STATUSES = ['saved', 'in_progress', 'completed'];

const sanitizeResource = (doc) => ({
  id: String(doc._id),
  title: doc.title,
  provider: doc.provider,
  url: doc.url,
  skillIds: (doc.skillIds || []).map(String),
  skillNames: Array.isArray(doc.skillNames) ? doc.skillNames : [],
  difficulty: doc.difficulty || 'beginner',
  resourceType: doc.resourceType || 'course',
  estimatedHours: doc.estimatedHours ?? null,
  isFree: Boolean(doc.isFree),
  isActive: Boolean(doc.isActive),
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

const sanitizeLearningItem = (item, resourceDoc) => ({
  id: String(item._id),
  resourceId: String(item.resourceId),
  targetSkillName: item.targetSkillName || '',
  status: item.status,
  progressPercent: item.progressPercent ?? 0,
  notes: item.notes || '',
  startedAt: item.startedAt || null,
  completedAt: item.completedAt || null,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
  resource: resourceDoc ? sanitizeResource(resourceDoc) : null,
});

const validateResourcePayload = (payload = {}, { isUpdate = false } = {}) => {
  const clean = {};

  if (!isUpdate || payload.title !== undefined) {
    const title = String(payload.title || '').trim();
    if (title.length < 3 || title.length > 200) {
      throw new AppError(
        'Resource title must be between 3 and 200 characters.',
        400,
        'VALIDATION_ERROR',
      );
    }
    clean.title = title;
  }

  if (!isUpdate || payload.provider !== undefined) {
    const provider = String(payload.provider || '').trim();
    if (provider.length < 2 || provider.length > 120) {
      throw new AppError(
        'Provider name must be between 2 and 120 characters.',
        400,
        'VALIDATION_ERROR',
      );
    }
    clean.provider = provider;
  }

  if (!isUpdate || payload.url !== undefined) {
    const url = String(payload.url || '').trim();
    if (!url || !isValidHttpUrl(url)) {
      throw new AppError('A valid http/https external resource URL is required.', 400, 'VALIDATION_ERROR');
    }
    clean.url = url;
  }

  if (payload.skillNames !== undefined || !isUpdate) {
    const rawNames = Array.isArray(payload.skillNames)
      ? payload.skillNames
      : String(payload.skillNames || '').split(',');
    const normalized = [...new Set(rawNames.map(normalizeSkillName).filter(Boolean))];
    if (!isUpdate && normalized.length === 0) {
      throw new AppError(
        'At least one associated skill name is required for a learning resource.',
        400,
        'VALIDATION_ERROR',
      );
    }
    clean.skillNames = normalized;
  }

  if (payload.skillIds !== undefined) {
    if (!Array.isArray(payload.skillIds)) {
      throw new AppError('skillIds must be an array.', 400, 'VALIDATION_ERROR');
    }
    clean.skillIds = payload.skillIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
  }

  if (payload.difficulty !== undefined) {
    const diff = String(payload.difficulty || '').trim();
    if (!DIFFICULTIES.includes(diff)) {
      throw new AppError('Invalid difficulty level.', 400, 'VALIDATION_ERROR');
    }
    clean.difficulty = diff;
  }

  if (payload.resourceType !== undefined) {
    const type = String(payload.resourceType || '').trim();
    if (!RESOURCE_TYPES.includes(type)) {
      throw new AppError('Invalid resource type.', 400, 'VALIDATION_ERROR');
    }
    clean.resourceType = type;
  }

  if (payload.estimatedHours !== undefined && payload.estimatedHours !== '') {
    const hrs = Number(payload.estimatedHours);
    if (!Number.isFinite(hrs) || hrs < 0 || hrs > 2000) {
      throw new AppError('estimatedHours must be between 0 and 2000.', 400, 'VALIDATION_ERROR');
    }
    clean.estimatedHours = hrs;
  }

  if (payload.isFree !== undefined) {
    clean.isFree = Boolean(payload.isFree);
  }
  if (payload.isActive !== undefined) {
    clean.isActive = Boolean(payload.isActive);
  }

  return clean;
};

export const createLearningResourceService = ({
  LearningResourceModel = LearningResource,
  CandidateLearningItemModel = CandidateLearningItem,
  SkillModel = Skill,
  skillGapService = defaultSkillGapService,
  auditService = defaultAuditService,
} = {}) => {
  const adminListResources = async ({
    isActive,
    skill = '',
    resourceType = '',
    difficulty = '',
    page = 1,
    limit = 20,
  } = {}) => {
    const parsedPage = Number.parseInt(page, 10);
    const parsedLimit = Number.parseInt(limit, 10);
    if (!Number.isFinite(parsedPage) || parsedPage < 1) {
      throw new AppError('page must be a positive integer.', 400, 'VALIDATION_ERROR');
    }
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      throw new AppError('limit must be between 1 and 50.', 400, 'VALIDATION_ERROR');
    }

    const query = {};
    if (isActive === 'true' || isActive === true) query.isActive = true;
    if (isActive === 'false' || isActive === false) query.isActive = false;
    if (resourceType) {
      if (!RESOURCE_TYPES.includes(resourceType)) {
        throw new AppError('Invalid resourceType filter.', 400, 'VALIDATION_ERROR');
      }
      query.resourceType = resourceType;
    }
    if (difficulty) {
      if (!DIFFICULTIES.includes(difficulty)) {
        throw new AppError('Invalid difficulty filter.', 400, 'VALIDATION_ERROR');
      }
      query.difficulty = difficulty;
    }

    const docs = await LearningResourceModel.find(query).lean();
    const skillNorm = normalizeSkillName(skill);
    const filtered = skillNorm
      ? docs.filter((d) => (d.skillNames || []).some((s) => s.includes(skillNorm)))
      : docs;

    const sorted = [...filtered].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / parsedLimit));
    const offset = (parsedPage - 1) * parsedLimit;

    return {
      resources: sorted.slice(offset, offset + parsedLimit).map(sanitizeResource),
      pagination: { page: parsedPage, limit: parsedLimit, total, totalPages },
    };
  };

  const adminCreateResource = async ({ payload, adminUserId, ipAddress, userAgent }) => {
    const clean = validateResourcePayload(payload, { isUpdate: false });

    // Link matching canonical Skill IDs when available
    if (clean.skillNames?.length) {
      const matchedSkills = await SkillModel.find({ isActive: true }).lean();
      const idByName = new Map(matchedSkills.map((s) => [s.normalizedName, s._id]));
      const derivedIds = clean.skillNames.map((n) => idByName.get(n)).filter(Boolean);
      clean.skillIds = [
        ...new Set([...(clean.skillIds || []).map(String), ...derivedIds.map(String)]),
      ].map((id) => new mongoose.Types.ObjectId(id));
    }

    const created = await LearningResourceModel.create({
      ...clean,
      isActive: clean.isActive !== undefined ? clean.isActive : true,
      createdBy: adminUserId,
    });

    await auditService.recordAdminAction({
      adminId: adminUserId,
      action: 'LEARNING_RESOURCE_CREATED',
      targetType: 'LearningResource',
      targetId: created._id,
      newState: { title: created.title, skillNames: created.skillNames, isActive: created.isActive },
      ipAddress,
      userAgent,
    });

    return sanitizeResource(created);
  };

  const adminUpdateResource = async ({
    resourceId,
    payload,
    adminUserId,
    ipAddress,
    userAgent,
  }) => {
    const doc = await LearningResourceModel.findById(resourceId);
    if (!doc) {
      throw new AppError('Learning resource not found.', 404, 'RESOURCE_NOT_FOUND');
    }

    const prevActive = doc.isActive;
    const clean = validateResourcePayload(payload, { isUpdate: true });
    Object.assign(doc, clean);
    await doc.save();

    const action =
      prevActive && doc.isActive === false
        ? 'LEARNING_RESOURCE_ARCHIVED'
        : !prevActive && doc.isActive === true
          ? 'LEARNING_RESOURCE_PUBLISHED'
          : 'LEARNING_RESOURCE_UPDATED';

    await auditService.recordAdminAction({
      adminId: adminUserId,
      action,
      targetType: 'LearningResource',
      targetId: doc._id,
      previousState: { isActive: prevActive },
      newState: { isActive: doc.isActive, title: doc.title },
      ipAddress,
      userAgent,
    });

    return sanitizeResource(doc);
  };

  const listCandidateCatalog = async ({
    candidateId,
    skill = '',
    resourceType = '',
    difficulty = '',
    recommendedOnly = false,
    page = 1,
    limit = 20,
  } = {}) => {
    const parsedPage = Number.parseInt(page, 10);
    const parsedLimit = Number.parseInt(limit, 10);
    if (!Number.isFinite(parsedPage) || parsedPage < 1) {
      throw new AppError('page must be a positive integer.', 400, 'VALIDATION_ERROR');
    }
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      throw new AppError('limit must be between 1 and 50.', 400, 'VALIDATION_ERROR');
    }

    if (resourceType && !RESOURCE_TYPES.includes(resourceType)) {
      throw new AppError('Invalid resourceType filter.', 400, 'VALIDATION_ERROR');
    }
    if (difficulty && !DIFFICULTIES.includes(difficulty)) {
      throw new AppError('Invalid difficulty filter.', 400, 'VALIDATION_ERROR');
    }

    const [resources, savedItems, gapAnalysis] = await Promise.all([
      LearningResourceModel.find({ isActive: true }).lean(),
      CandidateLearningItemModel.find({ candidateId }).lean(),
      skillGapService.analyzeSkillGaps({ candidateId, limit: 30 }),
    ]);

    const gapSkills = new Set(gapAnalysis.gaps.map((g) => g.skill));
    const savedByResId = new Map(savedItems.map((i) => [String(i.resourceId), i]));
    const skillFilter = normalizeSkillName(skill);

    const enriched = resources
      .filter((r) => {
        if (resourceType && r.resourceType !== resourceType) return false;
        if (difficulty && r.difficulty !== difficulty) return false;
        if (skillFilter && !(r.skillNames || []).some((s) => s.includes(skillFilter))) {
          return false;
        }
        return true;
      })
      .map((r) => {
        const matchingGapSkills = (r.skillNames || []).filter((s) => gapSkills.has(s));
        const saved = savedByResId.get(String(r._id));
        return {
          ...sanitizeResource(r),
          isRecommendedForGap: matchingGapSkills.length > 0,
          matchingGapSkills,
          savedItemId: saved ? String(saved._id) : null,
          savedStatus: saved?.status || null,
        };
      })
      .filter((r) => (!recommendedOnly || r.isRecommendedForGap));

    enriched.sort((a, b) => {
      if (a.isRecommendedForGap !== b.isRecommendedForGap) {
        return a.isRecommendedForGap ? -1 : 1;
      }
      if (b.matchingGapSkills.length !== a.matchingGapSkills.length) {
        return b.matchingGapSkills.length - a.matchingGapSkills.length;
      }
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    const total = enriched.length;
    const totalPages = Math.max(1, Math.ceil(total / parsedLimit));
    const offset = (parsedPage - 1) * parsedLimit;

    return {
      resources: enriched.slice(offset, offset + parsedLimit),
      pagination: { page: parsedPage, limit: parsedLimit, total, totalPages },
    };
  };

  const listMyLearningItems = async ({ candidateId, status = '' } = {}) => {
    if (status && !PROGRESS_STATUSES.includes(status)) {
      throw new AppError('Invalid learning status filter.', 400, 'VALIDATION_ERROR');
    }

    const query = { candidateId };
    if (status) query.status = status;

    const [items, resources] = await Promise.all([
      CandidateLearningItemModel.find(query).lean(),
      LearningResourceModel.find({}).lean(),
    ]);
    const resMap = new Map(resources.map((r) => [String(r._id), r]));
    const sorted = [...items].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

    return {
      items: sorted.map((i) => sanitizeLearningItem(i, resMap.get(String(i.resourceId)))),
    };
  };

  const saveLearningItem = async ({
    candidateId,
    resourceId,
    targetSkillName = '',
    notes = '',
  }) => {
    if (!resourceId || !mongoose.Types.ObjectId.isValid(resourceId)) {
      throw new AppError('Valid resourceId is required.', 400, 'INVALID_ID');
    }
    const resource = await LearningResourceModel.findOne({ _id: resourceId, isActive: true });
    if (!resource) {
      throw new AppError(
        'Published learning resource not found.',
        404,
        'RESOURCE_NOT_FOUND',
      );
    }

    const existing = await CandidateLearningItemModel.findOne({ candidateId, resourceId });
    if (existing) {
      throw new AppError(
        'This learning resource is already saved in your tracker.',
        409,
        'ALREADY_SAVED',
      );
    }

    try {
      const created = await CandidateLearningItemModel.create({
        candidateId,
        resourceId: resource._id,
        targetSkillName: normalizeSkillName(targetSkillName) || resource.skillNames?.[0] || undefined,
        status: 'saved',
        progressPercent: 0,
        notes: String(notes || '').trim().slice(0, 1000) || undefined,
      });

      return sanitizeLearningItem(created, resource);
    } catch (error) {
      if (error?.code === 11000) {
        throw new AppError(
          'This learning resource is already saved in your tracker.',
          409,
          'ALREADY_SAVED',
        );
      }
      throw error;
    }
  };

  const updateLearningItem = async ({
    candidateId,
    itemId,
    status,
    progressPercent,
    notes,
  }) => {
    const item = await CandidateLearningItemModel.findById(itemId);
    if (!item) {
      throw new AppError('Saved learning item not found.', 404, 'ITEM_NOT_FOUND');
    }
    if (String(item.candidateId) !== String(candidateId)) {
      throw new AppError('You do not have access to this learning item.', 403, 'FORBIDDEN');
    }

    if (status !== undefined) {
      if (!PROGRESS_STATUSES.includes(status)) {
        throw new AppError('Invalid learning status.', 400, 'VALIDATION_ERROR');
      }
      item.status = status;
      if (status === 'in_progress' && !item.startedAt) {
        item.startedAt = new Date();
      }
      if (status === 'completed') {
        item.startedAt = item.startedAt || new Date();
        item.completedAt = new Date();
        item.progressPercent = 100;
      }
    }

    if (progressPercent !== undefined && status !== 'completed') {
      const pct = Number(progressPercent);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        throw new AppError('progressPercent must be between 0 and 100.', 400, 'VALIDATION_ERROR');
      }
      item.progressPercent = pct;
      if (pct > 0 && pct < 100 && item.status === 'saved') {
        item.status = 'in_progress';
        item.startedAt = item.startedAt || new Date();
      } else if (pct === 100) {
        item.status = 'completed';
        item.startedAt = item.startedAt || new Date();
        item.completedAt = new Date();
      }
    }

    if (notes !== undefined) {
      item.notes = String(notes || '').trim().slice(0, 1000) || undefined;
    }

    await item.save();
    const resource = await LearningResourceModel.findById(item.resourceId).lean();
    return sanitizeLearningItem(item, resource);
  };

  const removeLearningItem = async ({ candidateId, itemId }) => {
    const item = await CandidateLearningItemModel.findById(itemId);
    if (!item) {
      throw new AppError('Saved learning item not found.', 404, 'ITEM_NOT_FOUND');
    }
    if (String(item.candidateId) !== String(candidateId)) {
      throw new AppError('You do not have access to this learning item.', 403, 'FORBIDDEN');
    }
    await CandidateLearningItemModel.deleteOne({ _id: item._id, candidateId });
    return { deletedId: String(item._id) };
  };

  return {
    adminListResources,
    adminCreateResource,
    adminUpdateResource,
    listCandidateCatalog,
    listMyLearningItems,
    saveLearningItem,
    updateLearningItem,
    removeLearningItem,
  };
};

export const learningResourceService = createLearningResourceService();
