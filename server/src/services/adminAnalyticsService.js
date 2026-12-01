import mongoose from 'mongoose';
import { AdminLog } from '../models/AdminLog.js';
import { Application } from '../models/Application.js';
import { AuditLog } from '../models/AuditLog.js';
import { Company } from '../models/Company.js';
import { CompanyAppeal } from '../models/CompanyAppeal.js';
import { CompanyVerificationRequest } from '../models/CompanyVerificationRequest.js';
import { Interview } from '../models/Interview.js';
import { InterviewFeedback } from '../models/InterviewFeedback.js';
import { Job } from '../models/Job.js';
import { JobEditRequest } from '../models/JobEditRequest.js';
import { LateAppealPermissionRequest } from '../models/LateAppealPermissionRequest.js';
import { SecurityEvent } from '../models/SecurityEvent.js';
import { User } from '../models/User.js';
import { analyticsCache as defaultAnalyticsCache } from '../utils/analyticsCache.js';
import { parseDateRange, redactSensitiveData } from '../utils/redaction.js';

const buildComparison = (currentCount, previousCount, previousPeriodHasAnyData) => {
  if (!previousPeriodHasAnyData && previousCount === 0) {
    return {
      currentCount,
      previousCount: null,
      delta: null,
      percentChange: null,
      comparisonAvailable: false,
      unavailableReason: 'No historical records available in the prior comparison period.',
    };
  }
  const delta = currentCount - previousCount;
  const percentChange =
    previousCount > 0 ? Math.round(((currentCount - previousCount) / previousCount) * 1000) / 10 : null;
  return {
    currentCount,
    previousCount,
    delta,
    percentChange,
    comparisonAvailable: true,
    unavailableReason: previousCount === 0 ? 'Prior period baseline was zero.' : null,
  };
};

const fillDailySeries = (dayKeys, countsByDay) =>
  dayKeys.map((date) => ({
    date,
    count: countsByDay.get(date) || 0,
  }));

export const createAdminAnalyticsService = ({
  UserModel = User,
  CompanyModel = Company,
  VerificationRequestModel = CompanyVerificationRequest,
  JobModel = Job,
  JobEditRequestModel = JobEditRequest,
  ApplicationModel = Application,
  InterviewModel = Interview,
  InterviewFeedbackModel = InterviewFeedback,
  CompanyAppealModel = CompanyAppeal,
  LateAppealModel = LateAppealPermissionRequest,
  AdminLogModel = AdminLog,
  AuditLogModel = AuditLog,
  SecurityEventModel = SecurityEvent,
  cache = defaultAnalyticsCache,
  cacheTtlMs = 30000,
} = {}) => {
  const canAggregate = (model, mongooseModel) =>
    mongoose.connection.readyState === 1 &&
    model === mongooseModel &&
    typeof model.aggregate === 'function';

  const groupFieldCounts = async (model, mongooseModel, fieldName, matchFilter = {}) => {
    if (canAggregate(model, mongooseModel)) {
      const rows = await model.aggregate([
        ...(Object.keys(matchFilter).length ? [{ $match: matchFilter }] : []),
        { $group: { _id: `$${fieldName}`, count: { $sum: 1 } } },
      ]);
      const out = {};
      for (const r of rows) {
        if (r._id !== undefined && r._id !== null) out[String(r._id)] = r.count;
      }
      return out;
    }

    const docs = await model.find(matchFilter).lean();
    const out = {};
    for (const d of docs) {
      const key = d[fieldName];
      if (key !== undefined && key !== null) {
        out[String(key)] = (out[String(key)] || 0) + 1;
      }
    }
    return out;
  };

  const countInRange = async (model, mongooseModel, dateField, fromDate, toDate, extraMatch = {}) => {
    const match = {
      ...extraMatch,
      [dateField]: { $gte: fromDate, $lte: toDate },
    };
    if (canAggregate(model, mongooseModel) && typeof model.countDocuments === 'function') {
      return model.countDocuments(match);
    }
    const docs = await model.find(extraMatch).lean();
    return docs.filter((d) => {
      const val = d[dateField];
      if (!val) return false;
      const dt = new Date(val);
      return dt >= fromDate && dt <= toDate;
    }).length;
  };

  const countDailyBuckets = async (
    model,
    mongooseModel,
    dateField,
    range,
    extraMatch = {},
  ) => {
    const map = new Map();
    if (canAggregate(model, mongooseModel)) {
      const rows = await model.aggregate([
        {
          $match: {
            ...extraMatch,
            [dateField]: { $gte: range.fromDate, $lte: range.toDate },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: `$${dateField}`, timezone: 'UTC' },
            },
            count: { $sum: 1 },
          },
        },
      ]);
      for (const r of rows) {
        map.set(r._id, r.count);
      }
      return fillDailySeries(range.dayKeys, map);
    }

    const docs = await model.find(extraMatch).lean();
    for (const d of docs) {
      const val = d[dateField];
      if (!val) continue;
      const dt = new Date(val);
      if (dt < range.fromDate || dt > range.toDate) continue;
      const key = dt.toISOString().slice(0, 10);
      map.set(key, (map.get(key) || 0) + 1);
    }
    return fillDailySeries(range.dayKeys, map);
  };

  const hasAnyBefore = async (model, mongooseModel, dateField, beforeDate, extraMatch = {}) => {
    if (canAggregate(model, mongooseModel) && typeof model.countDocuments === 'function') {
      const cnt = await model.countDocuments({ ...extraMatch, [dateField]: { $lt: beforeDate } });
      return cnt > 0;
    }
    const docs = await model.find(extraMatch).lean();
    return docs.some((d) => d[dateField] && new Date(d[dateField]) < beforeDate);
  };

  const getUserStatistics = async (query = {}) => {
    const range = parseDateRange(query);

    const [
      byRole,
      byStatus,
      verifiedCount,
      inRangeCandidates,
      inRangeRecruiters,
      prevCandidates,
      prevRecruiters,
      hasOlderUsers,
      candDaily,
      recDaily,
    ] = await Promise.all([
      groupFieldCounts(UserModel, User, 'role'),
      groupFieldCounts(UserModel, User, 'accountStatus'),
      canAggregate(UserModel, User)
        ? UserModel.countDocuments({ isEmailVerified: true })
        : UserModel.find({ isEmailVerified: true })
            .lean()
            .then((d) => d.length),
      countInRange(UserModel, User, 'createdAt', range.fromDate, range.toDate, {
        role: 'candidate',
      }),
      countInRange(UserModel, User, 'createdAt', range.fromDate, range.toDate, {
        role: 'recruiter',
      }),
      countInRange(UserModel, User, 'createdAt', range.prevFromDate, range.prevToDate, {
        role: 'candidate',
      }),
      countInRange(UserModel, User, 'createdAt', range.prevFromDate, range.prevToDate, {
        role: 'recruiter',
      }),
      hasAnyBefore(UserModel, User, 'createdAt', range.fromDate),
      countDailyBuckets(UserModel, User, 'createdAt', range, { role: 'candidate' }),
      countDailyBuckets(UserModel, User, 'createdAt', range, { role: 'recruiter' }),
    ]);

    const totalCandidates = byRole.candidate || 0;
    const totalRecruiters = byRole.recruiter || 0;
    const totalAdmins = byRole.admin || 0;
    const totalInRange = inRangeCandidates + inRangeRecruiters;
    const totalPrev = prevCandidates + prevRecruiters;

    const registrationSeries = range.dayKeys.map((date, idx) => ({
      date,
      candidates: candDaily[idx]?.count || 0,
      recruiters: recDaily[idx]?.count || 0,
      total: (candDaily[idx]?.count || 0) + (recDaily[idx]?.count || 0),
    }));

    return {
      dateRange: { from: range.fromIso, to: range.toIso, days: range.totalDays },
      totals: {
        totalUsers: totalCandidates + totalRecruiters + totalAdmins,
        candidates: totalCandidates,
        recruiters: totalRecruiters,
        admins: totalAdmins,
        active: byStatus.active || 0,
        suspended: byStatus.suspended || 0,
        verifiedEmails: verifiedCount,
      },
      inRange: {
        totalRegistrations: totalInRange,
        candidates: inRangeCandidates,
        recruiters: inRangeRecruiters,
      },
      comparison: buildComparison(totalInRange, totalPrev, hasOlderUsers),
      trends: registrationSeries,
    };
  };

  const getCompanyStatistics = async (query = {}) => {
    const range = parseDateRange(query);

    const [
      byStatus,
      trustedCount,
      pendingVerificationRequests,
      pendingAppeals,
      pendingLateAppeals,
      verificationsInRange,
      verificationsPrev,
      hasOlderVerifs,
      verificationDaily,
    ] = await Promise.all([
      groupFieldCounts(CompanyModel, Company, 'verificationStatus'),
      canAggregate(CompanyModel, Company)
        ? CompanyModel.countDocuments({ isTrustedForAutoPublish: true })
        : CompanyModel.find({ isTrustedForAutoPublish: true })
            .lean()
            .then((d) => d.length),
      groupFieldCounts(VerificationRequestModel, CompanyVerificationRequest, 'status'),
      groupFieldCounts(CompanyAppealModel, CompanyAppeal, 'status'),
      groupFieldCounts(LateAppealModel, LateAppealPermissionRequest, 'status'),
      countInRange(
        VerificationRequestModel,
        CompanyVerificationRequest,
        'reviewedAt',
        range.fromDate,
        range.toDate,
      ),
      countInRange(
        VerificationRequestModel,
        CompanyVerificationRequest,
        'reviewedAt',
        range.prevFromDate,
        range.prevToDate,
      ),
      hasAnyBefore(VerificationRequestModel, CompanyVerificationRequest, 'createdAt', range.fromDate),
      countDailyBuckets(VerificationRequestModel, CompanyVerificationRequest, 'reviewedAt', range),
    ]);

    const totalCompanies = Object.values(byStatus).reduce((sum, n) => sum + n, 0);

    return {
      dateRange: { from: range.fromIso, to: range.toIso, days: range.totalDays },
      totals: {
        totalCompanies,
        verified: byStatus.verified || 0,
        pending: byStatus.pending || 0,
        underReview: byStatus.under_review || 0,
        rejected: byStatus.rejected || 0,
        suspended: byStatus.suspended || 0,
        trustedForAutoPublish: trustedCount,
      },
      queues: {
        pendingVerificationRequests:
          (pendingVerificationRequests.pending || 0) +
          (pendingVerificationRequests.under_review || 0),
        pendingAppeals: (pendingAppeals.pending || 0) + (pendingAppeals.under_review || 0),
        pendingLateAppeals: pendingLateAppeals.pending || 0,
      },
      inRange: {
        verificationDecisions: verificationsInRange,
      },
      comparison: buildComparison(verificationsInRange, verificationsPrev, hasOlderVerifs),
      trends: verificationDaily,
    };
  };

  const getJobStatistics = async (query = {}) => {
    const range = parseDateRange(query);
    const now = new Date();

    const [
      byStatus,
      editRequestStatusCounts,
      verifiedCompanies,
      openPublicJobs,
      publishedInRange,
      publishedPrev,
      hasOlderJobs,
      publicationDaily,
    ] = await Promise.all([
      groupFieldCounts(JobModel, Job, 'status'),
      groupFieldCounts(JobEditRequestModel, JobEditRequest, 'status'),
      CompanyModel.find({ verificationStatus: 'verified' }).select('_id').lean(),
      JobModel.find({ status: 'open', visibility: 'public', approvalState: 'approved' })
        .select('companyId applicationDeadline')
        .lean(),
      countInRange(JobModel, Job, 'publishedAt', range.fromDate, range.toDate),
      countInRange(JobModel, Job, 'publishedAt', range.prevFromDate, range.prevToDate),
      hasAnyBefore(JobModel, Job, 'createdAt', range.fromDate),
      countDailyBuckets(JobModel, Job, 'publishedAt', range),
    ]);

    const verifiedIdSet = new Set(verifiedCompanies.map((c) => String(c._id)));
    const publishedAndActiveCount = openPublicJobs.filter((j) => {
      if (!verifiedIdSet.has(String(j.companyId))) return false;
      if (j.applicationDeadline && new Date(j.applicationDeadline) < now) return false;
      return true;
    }).length;

    const totalJobs = Object.values(byStatus).reduce((sum, n) => sum + n, 0);

    return {
      dateRange: { from: range.fromIso, to: range.toIso, days: range.totalDays },
      totals: {
        totalJobs,
        publishedAndActive: publishedAndActiveCount,
        byStatus: {
          draft: byStatus.draft || 0,
          pending_approval: byStatus.pending_approval || 0,
          open: byStatus.open || 0,
          closed: byStatus.closed || 0,
          expired: byStatus.expired || 0,
          suspended: byStatus.suspended || 0,
          moderated_removed: byStatus.moderated_removed || 0,
        },
        pendingEditRequests: editRequestStatusCounts.pending || 0,
      },
      inRange: {
        publishedJobs: publishedInRange,
      },
      comparison: buildComparison(publishedInRange, publishedPrev, hasOlderJobs),
      trends: publicationDaily,
    };
  };

  const getApplicationStatistics = async (query = {}) => {
    const range = parseDateRange(query);

    const [byStatus, inRangeCount, prevCount, hasOlderApps, dailySeries] = await Promise.all([
      groupFieldCounts(ApplicationModel, Application, 'status'),
      countInRange(ApplicationModel, Application, 'createdAt', range.fromDate, range.toDate),
      countInRange(ApplicationModel, Application, 'createdAt', range.prevFromDate, range.prevToDate),
      hasAnyBefore(ApplicationModel, Application, 'createdAt', range.fromDate),
      countDailyBuckets(ApplicationModel, Application, 'createdAt', range),
    ]);

    const totalApplications = Object.values(byStatus).reduce((sum, n) => sum + n, 0);

    return {
      dateRange: { from: range.fromIso, to: range.toIso, days: range.totalDays },
      totals: {
        totalApplications,
        byStatus: {
          applied: byStatus.applied || 0,
          under_review: byStatus.under_review || 0,
          shortlisted: byStatus.shortlisted || 0,
          interview_scheduled: byStatus.interview_scheduled || 0,
          offered: byStatus.offered || 0,
          hired: byStatus.hired || 0,
          rejected: byStatus.rejected || 0,
          withdrawn: byStatus.withdrawn || 0,
        },
      },
      inRange: {
        applicationsSubmitted: inRangeCount,
      },
      comparison: buildComparison(inRangeCount, prevCount, hasOlderApps),
      trends: dailySeries,
    };
  };

  const getInterviewStatistics = async (query = {}) => {
    const range = parseDateRange(query);

    const [byStatus, byMode, feedbackTotal, scheduledInRange, prevScheduled, hasOlder] =
      await Promise.all([
        groupFieldCounts(InterviewModel, Interview, 'status'),
        groupFieldCounts(InterviewModel, Interview, 'mode'),
        canAggregate(InterviewFeedbackModel, InterviewFeedback)
          ? InterviewFeedbackModel.countDocuments({})
          : InterviewFeedbackModel.find({})
              .lean()
              .then((d) => d.length),
        countInRange(InterviewModel, Interview, 'createdAt', range.fromDate, range.toDate),
        countInRange(InterviewModel, Interview, 'createdAt', range.prevFromDate, range.prevToDate),
        hasAnyBefore(InterviewModel, Interview, 'createdAt', range.fromDate),
      ]);

    const totalInterviews = Object.values(byStatus).reduce((sum, n) => sum + n, 0);

    return {
      dateRange: { from: range.fromIso, to: range.toIso, days: range.totalDays },
      totals: {
        totalInterviews,
        scheduled: byStatus.scheduled || 0,
        completed: byStatus.completed || 0,
        cancelled: byStatus.cancelled || 0,
        online: byMode.online || 0,
        inPerson: byMode['in-person'] || 0,
        feedbackSubmissionsCount: feedbackTotal,
      },
      inRange: {
        interviewsCreated: scheduledInRange,
      },
      comparison: buildComparison(scheduledInRange, prevScheduled, hasOlder),
    };
  };

  const getGovernanceActivity = async ({ limit = 10 } = {}) => {
    const safeLimit = Math.min(25, Math.max(1, Number.parseInt(limit, 10) || 10));

    const fetchTop = async (model, mongoModel) => {
      if (canAggregate(model, mongoModel)) {
        return model.find({}).sort({ createdAt: -1 }).limit(safeLimit).lean();
      }
      const docs = await model.find({}).lean();
      return [...docs]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, safeLimit);
    };

    const [adminLogs, securityEvents] = await Promise.all([
      fetchTop(AdminLogModel, AdminLog),
      fetchTop(SecurityEventModel, SecurityEvent),
    ]);

    const actorIds = [...new Set(adminLogs.map((l) => String(l.adminId)).filter(Boolean))];
    const users = actorIds.length
      ? await UserModel.find({ _id: { $in: actorIds } })
          .select('name email')
          .lean()
      : [];
    const userMap = new Map(users.map((u) => [String(u._id), u]));

    return {
      recentAdminActions: adminLogs.map((l) => ({
        id: String(l._id),
        adminName: userMap.get(String(l.adminId))?.name || 'Admin',
        action: l.action,
        targetType: l.targetType,
        reason: l.reason || '',
        createdAt: l.createdAt,
      })),
      recentSecurityEvents: securityEvents.map((ev) => ({
        id: String(ev._id),
        eventType: ev.eventType,
        severity: ev.severity,
        resolved: Boolean(ev.resolved),
        route: ev.route || '',
        details: redactSensitiveData(ev.details ?? {}),
        createdAt: ev.createdAt,
      })),
    };
  };

  const getTrendAnalytics = async (query = {}) => {
    const [users, companies, jobs, applications] = await Promise.all([
      getUserStatistics(query),
      getCompanyStatistics(query),
      getJobStatistics(query),
      getApplicationStatistics(query),
    ]);

    const hasAnyRecords =
      users.totals.totalUsers > 0 ||
      companies.totals.totalCompanies > 0 ||
      jobs.totals.totalJobs > 0 ||
      applications.totals.totalApplications > 0;

    return {
      dateRange: users.dateRange,
      hasData: hasAnyRecords,
      userRegistrations: users.trends,
      jobPublications: jobs.trends,
      applications: applications.trends,
      companyVerifications: companies.trends,
    };
  };

  const getOverviewAnalytics = async (query = {}) => {
    const range = parseDateRange(query);
    const cacheKey = `overview:${range.fromIso}:${range.toIso}`;
    const cached = cache?.get(cacheKey);
    if (cached) return cached;

    const [users, companies, jobs, applications, interviews, governance] = await Promise.all([
      getUserStatistics(query),
      getCompanyStatistics(query),
      getJobStatistics(query),
      getApplicationStatistics(query),
      getInterviewStatistics(query),
      getGovernanceActivity({ limit: 8 }),
    ]);

    const [auditLogsCount, adminLogsCount] = await Promise.all([
      canAggregate(AuditLogModel, AuditLog)
        ? AuditLogModel.countDocuments({})
        : AuditLogModel.find({}).lean().then((docs) => docs.length),
      canAggregate(AdminLogModel, AdminLog)
        ? AdminLogModel.countDocuments({})
        : AdminLogModel.find({}).lean().then((docs) => docs.length),
    ]);

    const payload = {
      dateRange: users.dateRange,
      hasData:
        users.totals.totalUsers > 0 ||
        companies.totals.totalCompanies > 0 ||
        jobs.totals.totalJobs > 0 ||
        applications.totals.totalApplications > 0,
      users: {
        totals: users.totals,
        inRange: users.inRange,
        comparison: users.comparison,
      },
      companies: {
        totals: companies.totals,
        queues: companies.queues,
        inRange: companies.inRange,
        comparison: companies.comparison,
      },
      jobs: {
        totals: jobs.totals,
        inRange: jobs.inRange,
        comparison: jobs.comparison,
      },
      applications: {
        totals: applications.totals,
        inRange: applications.inRange,
        comparison: applications.comparison,
      },
      interviews: {
        totals: interviews.totals,
        inRange: interviews.inRange,
        comparison: interviews.comparison,
      },
      trends: {
        userRegistrations: users.trends,
        jobPublications: jobs.trends,
        applications: applications.trends,
        companyVerifications: companies.trends,
      },
      governance: {
        ...governance,
        totalAdminLogsCount: adminLogsCount,
        totalAuditLogsCount: auditLogsCount,
      },
    };

    cache?.set(cacheKey, payload, cacheTtlMs);
    return payload;
  };

  return {
    getOverviewAnalytics,
    getUserStatistics,
    getCompanyStatistics,
    getJobStatistics,
    getApplicationStatistics,
    getInterviewStatistics,
    getTrendAnalytics,
    getGovernanceActivity,
    invalidateCache: () => cache?.invalidate(),
  };
};

export const adminAnalyticsService = createAdminAnalyticsService();
