import { Company } from '../models/Company.js';
import { Job } from '../models/Job.js';
import { SavedSearch } from '../models/SavedSearch.js';
import {
  CANDIDATE_WORK_MODES,
  EXPERIENCE_LEVELS,
  JOB_TYPES,
} from '../models/shared/constants.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { emailService as defaultEmailService } from './emailService.js';
import { isJobPubliclyVisible, jobDeadlineService as defaultDeadlineService } from './jobDeadlineService.js';
import { notificationService as defaultNotificationService } from './notificationService.js';

const MAX_SAVED_SEARCHES_PER_CANDIDATE = 20;

export const sanitizeSavedSearch = (doc) => ({
  id: String(doc._id),
  candidateId: String(doc.candidateId),
  name: doc.name,
  filters: {
    keyword: doc.filters?.keyword || '',
    location: doc.filters?.location || '',
    workMode: doc.filters?.workMode || '',
    jobType: doc.filters?.jobType || '',
    experienceLevel: doc.filters?.experienceLevel || '',
  },
  alertEnabled: Boolean(doc.alertEnabled),
  lastAlertedAt: doc.lastAlertedAt || null,
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

export const matchesSavedSearchFilters = (job, company, filters = {}) => {
  const kw = String(filters.keyword || '').trim().toLowerCase();
  if (kw) {
    const haystack = [
      job.title,
      job.description,
      company?.name,
      ...(job.mandatorySkills || []).map((s) => s.name),
      ...(job.preferredSkills || []).map((s) => s.name),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(kw)) return false;
  }

  const loc = String(filters.location || '').trim().toLowerCase();
  if (loc && !String(job.location || '').toLowerCase().includes(loc)) {
    return false;
  }

  if (filters.workMode && job.workMode !== filters.workMode) {
    return false;
  }
  if (filters.jobType && job.jobType !== filters.jobType) {
    return false;
  }
  if (filters.experienceLevel && job.experienceLevel !== filters.experienceLevel) {
    return false;
  }

  return true;
};

const validateSavedSearchPayload = (payload = {}, { isUpdate = false } = {}) => {
  const clean = {};

  if (!isUpdate || payload.name !== undefined) {
    const name = String(payload.name || '').trim();
    if (name.length < 2 || name.length > 100) {
      throw new AppError(
        'Saved search name must be between 2 and 100 characters.',
        400,
        'VALIDATION_ERROR',
      );
    }
    clean.name = name;
  }

  if (payload.filters !== undefined || !isUpdate) {
    const f = payload.filters || {};
    const workMode = String(f.workMode || '').trim();
    if (workMode && !CANDIDATE_WORK_MODES.includes(workMode)) {
      throw new AppError('Invalid workMode filter.', 400, 'VALIDATION_ERROR');
    }
    const jobType = String(f.jobType || '').trim();
    if (jobType && !JOB_TYPES.includes(jobType)) {
      throw new AppError('Invalid jobType filter.', 400, 'VALIDATION_ERROR');
    }
    const experienceLevel = String(f.experienceLevel || '').trim();
    if (experienceLevel && !EXPERIENCE_LEVELS.includes(experienceLevel)) {
      throw new AppError('Invalid experienceLevel filter.', 400, 'VALIDATION_ERROR');
    }

    clean.filters = {
      keyword: String(f.keyword || '').trim().slice(0, 120) || undefined,
      location: String(f.location || '').trim().slice(0, 120) || undefined,
      workMode: workMode || '',
      jobType: jobType || '',
      experienceLevel: experienceLevel || undefined,
    };
  }

  if (payload.alertEnabled !== undefined) {
    clean.alertEnabled = Boolean(payload.alertEnabled);
  }

  return clean;
};

export const createSavedSearchService = ({
  SavedSearchModel = SavedSearch,
  JobModel = Job,
  CompanyModel = Company,
  UserModel = User,
  deadlineService = defaultDeadlineService,
  notificationService = null,
  emailService = defaultEmailService,
} = {}) => {
  const listMySavedSearches = async (candidateId) => {
    const docs = await SavedSearchModel.find({ candidateId }).lean();
    const sorted = [...docs].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return { savedSearches: sorted.map(sanitizeSavedSearch) };
  };

  const createSavedSearch = async ({ candidateId, payload = {} }) => {
    const existing = await SavedSearchModel.find({ candidateId }).lean();
    if (existing.length >= MAX_SAVED_SEARCHES_PER_CANDIDATE) {
      throw new AppError(
        `Maximum ${MAX_SAVED_SEARCHES_PER_CANDIDATE} saved searches allowed per candidate.`,
        400,
        'LIMIT_EXCEEDED',
      );
    }

    const clean = validateSavedSearchPayload(payload, { isUpdate: false });
    const created = await SavedSearchModel.create({
      candidateId,
      name: clean.name,
      filters: clean.filters,
      alertEnabled: Boolean(clean.alertEnabled),
    });
    return sanitizeSavedSearch(created);
  };

  const updateSavedSearch = async ({ candidateId, searchId, payload = {} }) => {
    const doc = await SavedSearchModel.findById(searchId);
    if (!doc) {
      throw new AppError('Saved search not found.', 404, 'SAVED_SEARCH_NOT_FOUND');
    }
    if (String(doc.candidateId) !== String(candidateId)) {
      throw new AppError('You do not own this saved search.', 403, 'FORBIDDEN');
    }

    const clean = validateSavedSearchPayload(payload, { isUpdate: true });
    if (clean.name !== undefined) doc.name = clean.name;
    if (clean.filters !== undefined) doc.filters = clean.filters;
    if (clean.alertEnabled !== undefined) doc.alertEnabled = clean.alertEnabled;
    await doc.save();

    return sanitizeSavedSearch(doc);
  };

  const deleteSavedSearch = async ({ candidateId, searchId }) => {
    const doc = await SavedSearchModel.findById(searchId);
    if (!doc) {
      throw new AppError('Saved search not found.', 404, 'SAVED_SEARCH_NOT_FOUND');
    }
    if (String(doc.candidateId) !== String(candidateId)) {
      throw new AppError('You do not own this saved search.', 403, 'FORBIDDEN');
    }

    await SavedSearchModel.deleteOne({ _id: doc._id, candidateId });
    return { deletedId: String(doc._id) };
  };

  const evaluateSavedSearchAlerts = async ({ now = new Date(), targetJobId = null } = {}) => {
    await deadlineService.closeExpiredJobs({ now });

    const [activeSearches, verifiedCompanies, openJobs] = await Promise.all([
      SavedSearchModel.find({ alertEnabled: true }).lean(),
      CompanyModel.find({ verificationStatus: 'verified' }).lean(),
      targetJobId
        ? JobModel.find({ _id: targetJobId, status: 'open', visibility: 'public', approvalState: 'approved' }).lean()
        : JobModel.find({ status: 'open', visibility: 'public', approvalState: 'approved' }).lean(),
    ]);

    if (activeSearches.length === 0 || openJobs.length === 0) {
      return { evaluatedSearches: activeSearches.length, alertsCreated: 0 };
    }

    const companyMap = new Map(verifiedCompanies.map((c) => [String(c._id), c]));
    const visibleJobs = openJobs.filter((job) =>
      isJobPubliclyVisible(job, companyMap.get(String(job.companyId)), now),
    );
    if (visibleJobs.length === 0) {
      return { evaluatedSearches: activeSearches.length, alertsCreated: 0 };
    }

    const candidateIds = [...new Set(activeSearches.map((s) => String(s.candidateId)))];
    const candidates = await UserModel.find({ _id: { $in: candidateIds } })
      .select('name email accountStatus isEmailVerified notificationPreferences')
      .lean();
    const candidateMap = new Map(candidates.map((u) => [String(u._id), u]));

    let alertsCreated = 0;

    for (const search of activeSearches) {
      const candidate = candidateMap.get(String(search.candidateId));
      if (!candidate || candidate.accountStatus === 'suspended' || !candidate.isEmailVerified) {
        continue;
      }

      const alreadyAlerted = new Set((search.alertedJobIds || []).map(String));
      const matchedNewJobs = [];

      for (const job of visibleJobs) {
        if (alreadyAlerted.has(String(job._id))) continue;
        const company = companyMap.get(String(job.companyId));
        if (matchesSavedSearchFilters(job, company, search.filters)) {
          matchedNewJobs.push({ job, company });
        }
      }

      if (matchedNewJobs.length === 0) continue;

      const searchDoc = await SavedSearchModel.findById(search._id);
      if (!searchDoc || !searchDoc.alertEnabled) continue;
      const docAlertedSet = new Set((searchDoc.alertedJobIds || []).map(String));

      for (const { job, company } of matchedNewJobs) {
        if (docAlertedSet.has(String(job._id))) continue;

        const emailTemplate = emailService?.buildSavedSearchAlertEmailTemplate({
          candidateName: candidate.name || 'Candidate',
          searchName: searchDoc.name,
          jobTitle: job.title,
          companyName: company?.name || 'Verified Employer',
          jobId: job._id,
        });

        const res = notificationService
          ? await notificationService.notifyUser({
              recipientId: candidate._id,
              type: 'saved_search_alert',
              title: `Job Alert: ${job.title}`,
              message: `"${job.title}" at ${company?.name || 'Employer'} matches your saved search "${searchDoc.name}".`,
              entityType: 'Job',
              entityId: job._id,
              actionUrl: `/jobs/${job._id}`,
              dedupeKey: `saved_search:${searchDoc._id}:${job._id}`,
              emailTemplate,
            })
          : null;

        docAlertedSet.add(String(job._id));
        if (res && !res.deduplicated) alertsCreated += 1;
      }

      searchDoc.alertedJobIds = [...docAlertedSet];
      searchDoc.lastAlertedAt = now;
      await searchDoc.save();
    }

    return { evaluatedSearches: activeSearches.length, alertsCreated };
  };

  return {
    listMySavedSearches,
    createSavedSearch,
    updateSavedSearch,
    deleteSavedSearch,
    evaluateSavedSearchAlerts,
  };
};

export const savedSearchService = createSavedSearchService({
  notificationService: defaultNotificationService,
});
