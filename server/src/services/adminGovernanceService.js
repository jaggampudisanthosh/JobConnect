import mongoose from 'mongoose';
import { AdminLog } from '../models/AdminLog.js';
import { AuditLog } from '../models/AuditLog.js';
import { SecurityEvent } from '../models/SecurityEvent.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { analyticsCache } from '../utils/analyticsCache.js';
import {
  escapeRegex,
  parseDateRange,
  parsePagination,
  redactSensitiveData,
} from '../utils/redaction.js';
import { auditService as defaultAuditService } from './auditService.js';

const SECURITY_EVENT_TYPES = [
  'refresh_token_reuse',
  'csrf_failure',
  'rate_limit_exceeded',
  'unauthorized_resume_access',
  'suspended_login_attempt',
  'admin_seed_execution',
  'account_lockout',
  'login_failed',
  'session_revoked',
  'password_reset',
  'account_suspended',
  'account_reactivated',
];

const SEVERITIES = ['low', 'medium', 'high', 'critical'];

export const createAdminGovernanceService = ({
  AuditLogModel = AuditLog,
  AdminLogModel = AdminLog,
  SecurityEventModel = SecurityEvent,
  UserModel = User,
  auditService = defaultAuditService,
} = {}) => {
  const isLiveCollection = (model, mongooseModel) =>
    mongoose.connection.readyState === 1 &&
    model === mongooseModel &&
    typeof model.aggregate === 'function';

  const loadUserMap = async (ids) => {
    const unique = [...new Set(ids.filter(Boolean).map(String))];
    if (unique.length === 0) return new Map();
    const users = await UserModel.find({ _id: { $in: unique } })
      .select('name email role')
      .lean();
    return new Map(users.map((u) => [String(u._id), u]));
  };

  const normalizeAdminLog = (doc, userMap) => {
    const actor = userMap.get(String(doc.adminId));
    return {
      id: String(doc._id),
      source: 'admin_log',
      actorId: String(doc.adminId),
      actorName: actor?.name || 'Admin',
      actorEmail: actor?.email || '',
      actorRole: 'admin',
      action: doc.action,
      resourceType: doc.targetType,
      resourceId: doc.targetId ? String(doc.targetId) : null,
      outcome: 'success',
      reason: doc.reason || '',
      previousState: redactSensitiveData(doc.previousState ?? null),
      newState: redactSensitiveData(doc.newState ?? null),
      metadata: redactSensitiveData({ reason: doc.reason }),
      ipAddress: doc.ipAddress || '',
      createdAt: doc.createdAt,
    };
  };

  const normalizeAuditLog = (doc, userMap) => {
    const actor = userMap.get(String(doc.actorId));
    return {
      id: String(doc._id),
      source: 'audit_log',
      actorId: String(doc.actorId),
      actorName: actor?.name || doc.actorRole || 'User',
      actorEmail: actor?.email || '',
      actorRole: doc.actorRole,
      action: doc.action,
      resourceType: doc.resourceType,
      resourceId: doc.resourceId ? String(doc.resourceId) : null,
      companyId: doc.companyId ? String(doc.companyId) : null,
      outcome: doc.outcome || 'success',
      reason: doc.metadata?.reason ? String(doc.metadata.reason) : '',
      previousState: redactSensitiveData(doc.metadata?.previousState ?? null),
      newState: redactSensitiveData(doc.metadata?.newState ?? null),
      metadata: redactSensitiveData(doc.metadata ?? {}),
      ipAddress: doc.ipAddress || '',
      createdAt: doc.createdAt,
    };
  };

  const buildDateFilter = (query) => {
    if (!query.from && !query.to) return null;
    const { fromDate, toDate } = parseDateRange(query, { defaultDays: 30, maxDays: 365 });
    return { $gte: fromDate, $lte: toDate };
  };

  const queryPagedCollection = async (model, mongoModel, filter, { offset, limit }) => {
    if (isLiveCollection(model, mongoModel) && typeof model.countDocuments === 'function') {
      const [total, docs] = await Promise.all([
        model.countDocuments(filter),
        model.find(filter).sort({ createdAt: -1 }).skip(offset).limit(limit).lean(),
      ]);
      return { total, docs };
    }
    const all = await model.find(filter).lean();
    const sorted = [...all].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return { total: sorted.length, docs: sorted.slice(offset, offset + limit) };
  };

  const listAuditLogs = async (query = {}) => {
    const { page, limit, offset } = parsePagination(query, { defaultLimit: 20, maxLimit: 50 });
    const source = String(query.source || 'all').trim();
    if (!['all', 'admin_log', 'audit_log'].includes(source)) {
      throw new AppError("source must be 'all', 'admin_log', or 'audit_log'.", 400, 'VALIDATION_ERROR');
    }

    const actionFilter = String(query.action || '').trim();
    const resourceTypeFilter = String(query.resourceType || '').trim();
    const outcomeFilter = String(query.outcome || '').trim();
    const actorIdFilter = String(query.actorId || '').trim();
    const search = String(query.q || '').trim().toLowerCase();
    const createdRange = buildDateFilter(query);

    if (actorIdFilter && !mongoose.Types.ObjectId.isValid(actorIdFilter)) {
      throw new AppError('Invalid actorId format.', 400, 'INVALID_ID');
    }
    if (outcomeFilter && !['success', 'denied', 'failure'].includes(outcomeFilter)) {
      throw new AppError('Invalid outcome filter.', 400, 'VALIDATION_ERROR');
    }

    const adminFilter = {};
    const auditFilter = {};

    if (actionFilter) {
      adminFilter.action = actionFilter;
      auditFilter.action = actionFilter;
    }
    if (resourceTypeFilter) {
      adminFilter.targetType = resourceTypeFilter;
      auditFilter.resourceType = resourceTypeFilter;
    }
    if (actorIdFilter) {
      adminFilter.adminId = actorIdFilter;
      auditFilter.actorId = actorIdFilter;
    }
    if (outcomeFilter) {
      auditFilter.outcome = outcomeFilter;
    }
    if (createdRange) {
      adminFilter.createdAt = createdRange;
      auditFilter.createdAt = createdRange;
    }

    if (search && isLiveCollection(AuditLogModel, AuditLog)) {
      const rx = new RegExp(escapeRegex(search), 'i');
      adminFilter.$or = [{ action: rx }, { targetType: rx }, { reason: rx }];
      auditFilter.$or = [{ action: rx }, { resourceType: rx }, { actorRole: rx }];
    }

    if (source === 'admin_log') {
      if (outcomeFilter && outcomeFilter !== 'success') {
        return { logs: [], pagination: { page, limit, total: 0, totalPages: 1 } };
      }
      const { total, docs } = await queryPagedCollection(AdminLogModel, AdminLog, adminFilter, {
        offset,
        limit,
      });
      const userMap = await loadUserMap(docs.map((d) => d.adminId));
      return {
        logs: docs.map((d) => normalizeAdminLog(d, userMap)),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }

    if (source === 'audit_log') {
      const { total, docs } = await queryPagedCollection(AuditLogModel, AuditLog, auditFilter, {
        offset,
        limit,
      });
      const userMap = await loadUserMap(docs.map((d) => d.actorId));
      return {
        logs: docs.map((d) => normalizeAuditLog(d, userMap)),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    }

    // Unified view ('all'): bounded fetch of top (offset + limit) from each collection instead of scanning entire tables
    const fetchWindow = offset + limit;
    const includeAdmin = !outcomeFilter || outcomeFilter === 'success';

    const [adminResult, auditResult] = await Promise.all([
      includeAdmin
        ? queryPagedCollection(AdminLogModel, AdminLog, adminFilter, { offset: 0, limit: fetchWindow })
        : Promise.resolve({ total: 0, docs: [] }),
      queryPagedCollection(AuditLogModel, AuditLog, auditFilter, { offset: 0, limit: fetchWindow }),
    ]);

    const userMap = await loadUserMap([
      ...adminResult.docs.map((d) => d.adminId),
      ...auditResult.docs.map((d) => d.actorId),
    ]);

    let combined = [
      ...adminResult.docs.map((d) => normalizeAdminLog(d, userMap)),
      ...auditResult.docs.map((d) => normalizeAuditLog(d, userMap)),
    ];

    if (search) {
      combined = combined.filter((entry) => {
        const hay = `${entry.action} ${entry.resourceType} ${entry.actorName} ${entry.actorEmail} ${entry.reason}`.toLowerCase();
        return hay.includes(search);
      });
    }

    combined.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const total = search ? combined.length : adminResult.total + auditResult.total;
    return {
      logs: combined.slice(offset, offset + limit),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  };

  const listSecurityEvents = async (query = {}) => {
    const { page, limit, offset } = parsePagination(query, { defaultLimit: 20, maxLimit: 50 });
    const eventType = String(query.eventType || '').trim();
    const severity = String(query.severity || '').trim();
    const resolvedParam = String(query.resolved || '').trim();
    const userId = String(query.userId || '').trim();
    const search = String(query.q || '').trim().toLowerCase();
    const createdRange = buildDateFilter(query);

    if (eventType && !SECURITY_EVENT_TYPES.includes(eventType)) {
      throw new AppError('Invalid eventType filter.', 400, 'VALIDATION_ERROR');
    }
    if (severity && !SEVERITIES.includes(severity)) {
      throw new AppError('Invalid severity filter.', 400, 'VALIDATION_ERROR');
    }
    if (resolvedParam && !['true', 'false'].includes(resolvedParam)) {
      throw new AppError("resolved filter must be 'true' or 'false'.", 400, 'VALIDATION_ERROR');
    }
    if (userId && !mongoose.Types.ObjectId.isValid(userId)) {
      throw new AppError('Invalid userId format.', 400, 'INVALID_ID');
    }

    const filter = {};
    if (eventType) filter.eventType = eventType;
    if (severity) filter.severity = severity;
    if (resolvedParam) filter.resolved = resolvedParam === 'true';
    if (userId) filter.userId = userId;
    if (createdRange) filter.createdAt = createdRange;

    if (search && isLiveCollection(SecurityEventModel, SecurityEvent)) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ eventType: rx }, { route: rx }, { ipAddress: rx }];
    }

    let total = 0;
    let docs = [];
    let summary = {
      totalEvents: 0,
      unresolvedCount: 0,
      byType: {},
      bySeverity: {},
    };

    if (isLiveCollection(SecurityEventModel, SecurityEvent)) {
      const [paged, facetResult] = await Promise.all([
        queryPagedCollection(SecurityEventModel, SecurityEvent, filter, { offset, limit }),
        SecurityEventModel.aggregate([
          ...(createdRange ? [{ $match: { createdAt: createdRange } }] : []),
          {
            $facet: {
              totals: [
                {
                  $group: {
                    _id: null,
                    totalEvents: { $sum: 1 },
                    unresolvedCount: { $sum: { $cond: [{ $eq: ['$resolved', false] }, 1, 0] } },
                  },
                },
              ],
              byType: [{ $group: { _id: '$eventType', count: { $sum: 1 } } }],
              bySeverity: [{ $group: { _id: '$severity', count: { $sum: 1 } } }],
            },
          },
        ]),
      ]);
      total = paged.total;
      docs = paged.docs;
      const facet = facetResult[0] || {};
      summary.totalEvents = facet.totals?.[0]?.totalEvents || 0;
      summary.unresolvedCount = facet.totals?.[0]?.unresolvedCount || 0;
      for (const row of facet.byType || []) summary.byType[row._id] = row.count;
      for (const row of facet.bySeverity || []) summary.bySeverity[row._id] = row.count;
    } else {
      const all = await SecurityEventModel.find(filter).lean();
      const filtered = search
        ? all.filter((ev) =>
            `${ev.eventType} ${ev.route || ''} ${ev.ipAddress || ''}`.toLowerCase().includes(search),
          )
        : all;
      const sorted = [...filtered].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      total = sorted.length;
      docs = sorted.slice(offset, offset + limit);

      const allPeriod = await SecurityEventModel.find(createdRange ? { createdAt: createdRange } : {}).lean();
      summary.totalEvents = allPeriod.length;
      summary.unresolvedCount = allPeriod.filter((e) => !e.resolved).length;
      for (const ev of allPeriod) {
        summary.byType[ev.eventType] = (summary.byType[ev.eventType] || 0) + 1;
        summary.bySeverity[ev.severity] = (summary.bySeverity[ev.severity] || 0) + 1;
      }
    }

    const userMap = await loadUserMap([
      ...docs.map((d) => d.userId),
      ...docs.map((d) => d.resolvedBy),
    ]);

    return {
      events: docs.map((ev) => {
        const u = ev.userId ? userMap.get(String(ev.userId)) : null;
        const resolver = ev.resolvedBy ? userMap.get(String(ev.resolvedBy)) : null;
        return {
          id: String(ev._id),
          eventType: ev.eventType,
          severity: ev.severity,
          userId: ev.userId ? String(ev.userId) : null,
          userEmail: u?.email || null,
          userRole: u?.role || null,
          ipAddress: ev.ipAddress || '',
          userAgent: ev.userAgent ? String(ev.userAgent).slice(0, 160) : '',
          route: ev.route || '',
          details: redactSensitiveData(ev.details ?? {}),
          resolved: Boolean(ev.resolved),
          resolvedBy: ev.resolvedBy ? String(ev.resolvedBy) : null,
          resolvedByName: resolver?.name || null,
          resolvedAt: ev.resolvedAt || null,
          createdAt: ev.createdAt,
        };
      }),
      summary,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  };

  const resolveSecurityEvent = async ({ eventId, adminUserId, note = '', ipAddress, userAgent }) => {
    const ev = await SecurityEventModel.findById(eventId);
    if (!ev) {
      throw new AppError('Security event not found.', 404, 'SECURITY_EVENT_NOT_FOUND');
    }
    if (ev.resolved) {
      throw new AppError('Security event is already resolved.', 409, 'ALREADY_RESOLVED');
    }

    const cleanNote = String(note || '').trim().slice(0, 500);
    ev.resolved = true;
    ev.resolvedBy = adminUserId;
    ev.resolvedAt = new Date();
    if (cleanNote) {
      ev.details = { ...(ev.details || {}), resolutionNote: cleanNote };
    }
    await ev.save();

    await auditService.recordAdminAction({
      adminId: adminUserId,
      action: 'SECURITY_EVENT_RESOLVED',
      targetType: 'SecurityEvent',
      targetId: ev._id,
      reason: cleanNote || 'Acknowledged and resolved by Admin.',
      previousState: { resolved: false },
      newState: { resolved: true, eventType: ev.eventType },
      ipAddress,
      userAgent,
    });

    analyticsCache.invalidate();

    return {
      event: {
        id: String(ev._id),
        eventType: ev.eventType,
        severity: ev.severity,
        resolved: true,
        resolvedBy: String(adminUserId),
        resolvedAt: ev.resolvedAt,
        details: redactSensitiveData(ev.details ?? {}),
      },
    };
  };

  return {
    listAuditLogs,
    listSecurityEvents,
    resolveSecurityEvent,
  };
};

export const adminGovernanceService = createAdminGovernanceService();
