import mongoose from 'mongoose';
import { CustomSkillRequest } from '../models/CustomSkillRequest.js';
import { Skill } from '../models/Skill.js';
import { AppError } from '../utils/AppError.js';
import { runWithOptionalTransaction } from '../utils/transactions.js';
import { auditService as defaultAuditService } from './auditService.js';
import { normalizeSkillName } from './matchingAndEligibilityService.js';

const sanitizeSkill = (sk) => ({
  id: String(sk._id),
  name: sk.name,
  normalizedName: sk.normalizedName,
  category: sk.category || 'general',
  aliases: Array.isArray(sk.aliases) ? sk.aliases : [],
  isActive: Boolean(sk.isActive),
  createdAt: sk.createdAt,
  updatedAt: sk.updatedAt,
});

const sanitizeSkillRequest = (reqDoc, skillMap = new Map()) => {
  const mapped = reqDoc.mappedSkillId ? skillMap.get(String(reqDoc.mappedSkillId)) : null;
  return {
    id: String(reqDoc._id),
    requestedName: reqDoc.requestedName,
    normalizedName: reqDoc.normalizedName,
    category: reqDoc.category || 'general',
    requestedBy: String(reqDoc.requestedBy),
    requestedByRole: reqDoc.requestedByRole,
    justification: reqDoc.justification || '',
    status: reqDoc.status,
    mappedSkillId: reqDoc.mappedSkillId ? String(reqDoc.mappedSkillId) : null,
    mappedSkillName: mapped?.name || null,
    reviewedBy: reqDoc.reviewedBy ? String(reqDoc.reviewedBy) : null,
    reviewedAt: reqDoc.reviewedAt || null,
    reviewNote: reqDoc.reviewNote || '',
    createdAt: reqDoc.createdAt,
  };
};

export const createSkillService = ({
  SkillModel = Skill,
  CustomSkillRequestModel = CustomSkillRequest,
  auditService = defaultAuditService,
  withTransaction = runWithOptionalTransaction,
} = {}) => {
  const listSkills = async ({
    q = '',
    category = '',
    includeInactive = false,
    page = 1,
    limit = 30,
  } = {}) => {
    const parsedPage = Number.parseInt(page, 10);
    const parsedLimit = Number.parseInt(limit, 10);
    if (!Number.isFinite(parsedPage) || parsedPage < 1) {
      throw new AppError('page must be a positive integer.', 400, 'VALIDATION_ERROR');
    }
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
      throw new AppError('limit must be between 1 and 100.', 400, 'VALIDATION_ERROR');
    }

    const dbQuery = includeInactive ? {} : { isActive: true };
    if (category && String(category).trim()) {
      dbQuery.category = String(category).trim();
    }

    const all = await SkillModel.find(dbQuery).lean();
    const search = normalizeSkillName(q);

    const filtered = search
      ? all.filter(
          (sk) =>
            normalizeSkillName(sk.name).includes(search) ||
            normalizeSkillName(sk.normalizedName).includes(search) ||
            (sk.aliases || []).some((a) => normalizeSkillName(a).includes(search)),
        )
      : all;

    const sorted = [...filtered].sort((a, b) => a.normalizedName.localeCompare(b.normalizedName));
    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / parsedLimit));
    const offset = (parsedPage - 1) * parsedLimit;

    return {
      skills: sorted.slice(offset, offset + parsedLimit).map(sanitizeSkill),
      pagination: { page: parsedPage, limit: parsedLimit, total, totalPages },
    };
  };

  const createSkill = async ({
    name,
    category = 'general',
    aliases = [],
    actorUserId,
    ipAddress,
  }) => {
    const cleanName = String(name || '').trim();
    if (cleanName.length < 1 || cleanName.length > 80) {
      throw new AppError('Skill name must be between 1 and 80 characters.', 400, 'VALIDATION_ERROR');
    }
    const normalizedName = normalizeSkillName(cleanName);
    const cleanCategory = String(category || 'general').trim().slice(0, 80) || 'general';
    const cleanAliases = [
      ...new Set(
        (Array.isArray(aliases) ? aliases : String(aliases || '').split(','))
          .map(normalizeSkillName)
          .filter((a) => a && a !== normalizedName),
      ),
    ];

    const existing = await SkillModel.findOne({ normalizedName }).lean();
    if (existing) {
      throw new AppError(
        `Standard skill '${normalizedName}' already exists.`,
        409,
        'SKILL_ALREADY_EXISTS',
      );
    }

    try {
      const created = await SkillModel.create({
        name: cleanName,
        normalizedName,
        category: cleanCategory,
        aliases: cleanAliases,
        isActive: true,
        createdBy: actorUserId,
      });

      await auditService.recordAudit({
        actorId: actorUserId,
        actorRole: 'admin',
        action: 'SKILL_CREATED',
        resourceType: 'Skill',
        resourceId: created._id,
        metadata: { normalizedName, category: cleanCategory },
        ipAddress,
      });

      return sanitizeSkill(created);
    } catch (error) {
      if (error?.code === 11000) {
        throw new AppError(
          `Standard skill '${normalizedName}' already exists.`,
          409,
          'SKILL_ALREADY_EXISTS',
        );
      }
      throw error;
    }
  };

  const updateSkill = async ({ skillId, payload = {}, actorUserId, ipAddress }) => {
    const skill = await SkillModel.findById(skillId);
    if (!skill) {
      throw new AppError('Skill not found.', 404, 'SKILL_NOT_FOUND');
    }

    if (payload.name !== undefined) {
      const cleanName = String(payload.name || '').trim();
      if (cleanName.length < 1 || cleanName.length > 80) {
        throw new AppError('Skill name must be between 1 and 80 characters.', 400, 'VALIDATION_ERROR');
      }
      const nextNorm = normalizeSkillName(cleanName);
      if (nextNorm !== skill.normalizedName) {
        const dup = await SkillModel.findOne({ normalizedName: nextNorm }).lean();
        if (dup && String(dup._id) !== String(skill._id)) {
          throw new AppError(
            `Another skill already uses normalized name '${nextNorm}'.`,
            409,
            'SKILL_ALREADY_EXISTS',
          );
        }
      }
      skill.name = cleanName;
      skill.normalizedName = nextNorm;
    }

    if (payload.category !== undefined) {
      skill.category = String(payload.category || 'general').trim().slice(0, 80) || 'general';
    }
    if (payload.aliases !== undefined) {
      const raw = Array.isArray(payload.aliases)
        ? payload.aliases
        : String(payload.aliases || '').split(',');
      skill.aliases = [
        ...new Set(raw.map(normalizeSkillName).filter((a) => a && a !== skill.normalizedName)),
      ];
    }
    if (payload.isActive !== undefined) {
      skill.isActive = Boolean(payload.isActive);
    }

    await skill.save();

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole: 'admin',
      action: 'SKILL_UPDATED',
      resourceType: 'Skill',
      resourceId: skill._id,
      metadata: { normalizedName: skill.normalizedName, isActive: skill.isActive },
      ipAddress,
    });

    return sanitizeSkill(skill);
  };

  const submitCustomSkillRequest = async ({
    requestedName,
    category = 'general',
    justification = '',
    actorUserId,
    actorRole,
    ipAddress,
  }) => {
    const cleanName = String(requestedName || '').trim();
    if (cleanName.length < 1 || cleanName.length > 80) {
      throw new AppError(
        'Requested skill name must be between 1 and 80 characters.',
        400,
        'VALIDATION_ERROR',
      );
    }
    const normalizedName = normalizeSkillName(cleanName);

    const allSkills = await SkillModel.find({ isActive: true }).lean();
    const matchedStandard = allSkills.find(
      (sk) =>
        sk.normalizedName === normalizedName ||
        (sk.aliases || []).some((a) => normalizeSkillName(a) === normalizedName),
    );
    if (matchedStandard) {
      throw new AppError(
        `Skill '${matchedStandard.name}' is already standardized in the catalog.`,
        409,
        'SKILL_ALREADY_EXISTS',
      );
    }

    const existingPending = await CustomSkillRequestModel.findOne({
      requestedBy: actorUserId,
      normalizedName,
      status: 'pending',
    }).lean();
    if (existingPending) {
      throw new AppError(
        'You already have a pending custom skill request for this skill.',
        409,
        'REQUEST_ALREADY_PENDING',
      );
    }

    const request = await CustomSkillRequestModel.create({
      requestedName: cleanName,
      normalizedName,
      category: String(category || 'general').trim().slice(0, 80) || 'general',
      requestedBy: actorUserId,
      requestedByRole: actorRole,
      justification: String(justification || '').trim().slice(0, 500) || undefined,
      status: 'pending',
    });

    await auditService.recordAudit({
      actorId: actorUserId,
      actorRole,
      action: 'CUSTOM_SKILL_REQUESTED',
      resourceType: 'CustomSkillRequest',
      resourceId: request._id,
      metadata: { requestedName: cleanName, normalizedName },
      ipAddress,
    });

    return sanitizeSkillRequest(request);
  };

  const listMySkillRequests = async (userId) => {
    const [requests, skills] = await Promise.all([
      CustomSkillRequestModel.find({ requestedBy: userId }).lean(),
      SkillModel.find({}).lean(),
    ]);
    const skillMap = new Map(skills.map((s) => [String(s._id), s]));
    const sorted = [...requests].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return sorted.map((r) => sanitizeSkillRequest(r, skillMap));
  };

  const adminListSkillRequests = async ({ status = '', page = 1, limit = 20 } = {}) => {
    const parsedPage = Number.parseInt(page, 10);
    const parsedLimit = Number.parseInt(limit, 10);
    if (!Number.isFinite(parsedPage) || parsedPage < 1) {
      throw new AppError('page must be a positive integer.', 400, 'VALIDATION_ERROR');
    }
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      throw new AppError('limit must be between 1 and 50.', 400, 'VALIDATION_ERROR');
    }

    const query = {};
    if (status) {
      if (!['pending', 'approved', 'rejected', 'merged'].includes(status)) {
        throw new AppError('Invalid custom skill request status filter.', 400, 'VALIDATION_ERROR');
      }
      query.status = status;
    }

    const [requests, skills] = await Promise.all([
      CustomSkillRequestModel.find(query).lean(),
      SkillModel.find({}).lean(),
    ]);
    const skillMap = new Map(skills.map((s) => [String(s._id), s]));
    const sorted = [...requests].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / parsedLimit));
    const offset = (parsedPage - 1) * parsedLimit;

    return {
      requests: sorted.slice(offset, offset + parsedLimit).map((r) => sanitizeSkillRequest(r, skillMap)),
      pagination: { page: parsedPage, limit: parsedLimit, total, totalPages },
    };
  };

  const adminReviewSkillRequest = async ({
    requestId,
    decision,
    mappedSkillId,
    category,
    reviewNote = '',
    adminUserId,
    ipAddress,
    userAgent,
  }) => {
    if (!['approved', 'merged', 'rejected'].includes(decision)) {
      throw new AppError(
        "Decision must be 'approved', 'merged', or 'rejected'.",
        400,
        'VALIDATION_ERROR',
      );
    }

    const reqDoc = await CustomSkillRequestModel.findById(requestId);
    if (!reqDoc) {
      throw new AppError('Custom skill request not found.', 404, 'REQUEST_NOT_FOUND');
    }
    if (reqDoc.status !== 'pending') {
      throw new AppError('This custom skill request has already been reviewed.', 409, 'ALREADY_DECIDED');
    }

    const cleanNote = String(reviewNote || '').trim().slice(0, 500);
    if (decision === 'rejected' && !cleanNote) {
      throw new AppError('A review note is required when rejecting a skill request.', 400, 'REASON_REQUIRED');
    }

    let linkedSkill = null;

    await withTransaction(async (dbSession) => {
      const opts = dbSession ? { session: dbSession } : {};

      if (decision === 'approved') {
        const dup = await SkillModel.findOne({ normalizedName: reqDoc.normalizedName });
        if (dup) {
          throw new AppError(
            `Skill '${reqDoc.normalizedName}' already exists. Use 'merged' to map this request to the existing skill.`,
            409,
            'SKILL_ALREADY_EXISTS',
          );
        }
        const [createdSkill] = await SkillModel.create(
          [
            {
              name: reqDoc.requestedName,
              normalizedName: reqDoc.normalizedName,
              category: String(category || reqDoc.category || 'general').trim() || 'general',
              aliases: [],
              isActive: true,
              createdBy: adminUserId,
            },
          ],
          opts,
        );
        linkedSkill = createdSkill;
        reqDoc.mappedSkillId = createdSkill._id;
      } else if (decision === 'merged') {
        if (!mappedSkillId || !mongoose.Types.ObjectId.isValid(mappedSkillId)) {
          throw new AppError('Valid mappedSkillId is required when merging.', 400, 'INVALID_ID');
        }
        linkedSkill = await SkillModel.findById(mappedSkillId);
        if (!linkedSkill) {
          throw new AppError('Target skill for merge not found.', 404, 'SKILL_NOT_FOUND');
        }
        const aliases = new Set((linkedSkill.aliases || []).map(normalizeSkillName));
        if (reqDoc.normalizedName !== linkedSkill.normalizedName) {
          aliases.add(reqDoc.normalizedName);
        }
        linkedSkill.aliases = [...aliases];
        await linkedSkill.save(opts);
        reqDoc.mappedSkillId = linkedSkill._id;
      }

      reqDoc.status = decision;
      reqDoc.reviewedBy = adminUserId;
      reqDoc.reviewedAt = new Date();
      reqDoc.reviewNote = cleanNote || undefined;
      await reqDoc.save(opts);

      await auditService.recordAdminAction(
        {
          adminId: adminUserId,
          action: `CUSTOM_SKILL_${decision.toUpperCase()}`,
          targetType: 'CustomSkillRequest',
          targetId: reqDoc._id,
          reason: cleanNote || undefined,
          previousState: { status: 'pending' },
          newState: {
            status: reqDoc.status,
            mappedSkillId: reqDoc.mappedSkillId ? String(reqDoc.mappedSkillId) : null,
          },
          ipAddress,
          userAgent,
        },
        dbSession,
      );
    });

    const skillMap = linkedSkill ? new Map([[String(linkedSkill._id), linkedSkill]]) : new Map();
    return {
      request: sanitizeSkillRequest(reqDoc, skillMap),
      skill: linkedSkill ? sanitizeSkill(linkedSkill) : null,
    };
  };

  return {
    listSkills,
    createSkill,
    updateSkill,
    submitCustomSkillRequest,
    listMySkillRequests,
    adminListSkillRequests,
    adminReviewSkillRequest,
  };
};

export const skillService = createSkillService();
