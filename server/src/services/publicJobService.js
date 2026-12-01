import { Company } from '../models/Company.js';
import { Job } from '../models/Job.js';
import { EXPERIENCE_LEVELS, JOB_TYPES, WORK_MODES } from '../models/shared/constants.js';
import { AppError } from '../utils/AppError.js';
import { isJobPubliclyVisible, jobDeadlineService as defaultDeadlineService } from './jobDeadlineService.js';
import { sanitizePublicJob } from './jobValidation.js';

const ALLOWED_SORTS = ['newest', 'relevance', 'salary_desc', 'salary_asc', 'deadline_asc'];

export const createPublicJobService = ({
  JobModel = Job,
  CompanyModel = Company,
  deadlineService = defaultDeadlineService,
} = {}) => {
  const searchPublicJobs = async (rawQuery = {}) => {
    const now = new Date();
    await deadlineService.closeExpiredJobs({ now });

    const page = rawQuery.page === undefined ? 1 : Number.parseInt(rawQuery.page, 10);
    const limit = rawQuery.limit === undefined ? 12 : Number.parseInt(rawQuery.limit, 10);
    if (!Number.isFinite(page) || page < 1) {
      throw new AppError('page must be a positive integer.', 400, 'VALIDATION_ERROR');
    }
    if (!Number.isFinite(limit) || limit < 1 || limit > 50) {
      throw new AppError('limit must be an integer between 1 and 50.', 400, 'VALIDATION_ERROR');
    }

    const sort = String(rawQuery.sort || 'newest').trim();
    if (!ALLOWED_SORTS.includes(sort)) {
      throw new AppError('Invalid sort parameter.', 400, 'VALIDATION_ERROR');
    }

    const jobType = rawQuery.jobType ? String(rawQuery.jobType).trim() : '';
    if (jobType && !JOB_TYPES.includes(jobType)) {
      throw new AppError('Invalid jobType filter.', 400, 'VALIDATION_ERROR');
    }

    const workMode = rawQuery.workMode ? String(rawQuery.workMode).trim() : '';
    if (workMode && !WORK_MODES.includes(workMode)) {
      throw new AppError('Invalid workMode filter.', 400, 'VALIDATION_ERROR');
    }

    const experienceLevel = rawQuery.experienceLevel ? String(rawQuery.experienceLevel).trim() : '';
    if (experienceLevel && !EXPERIENCE_LEVELS.includes(experienceLevel)) {
      throw new AppError('Invalid experienceLevel filter.', 400, 'VALIDATION_ERROR');
    }

    const minSalary =
      rawQuery.minSalary !== undefined && rawQuery.minSalary !== ''
        ? Number(rawQuery.minSalary)
        : undefined;
    if (minSalary !== undefined && (!Number.isFinite(minSalary) || minSalary < 0)) {
      throw new AppError('minSalary must be a non-negative number.', 400, 'VALIDATION_ERROR');
    }

    const maxSalary =
      rawQuery.maxSalary !== undefined && rawQuery.maxSalary !== ''
        ? Number(rawQuery.maxSalary)
        : undefined;
    if (maxSalary !== undefined && (!Number.isFinite(maxSalary) || maxSalary < 0)) {
      throw new AppError('maxSalary must be a non-negative number.', 400, 'VALIDATION_ERROR');
    }

    const keyword = String(rawQuery.q || '').trim().toLowerCase();
    const locationFilter = String(rawQuery.location || '').trim().toLowerCase();
    const skillFilters = rawQuery.skills
      ? String(rawQuery.skills)
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      : [];

    // Fetch verified companies and open/public/approved jobs, then enforce visibility predicate centrally
    const [verifiedCompanies, candidateJobs] = await Promise.all([
      CompanyModel.find({ verificationStatus: 'verified' }).lean(),
      JobModel.find({ status: 'open', visibility: 'public', approvalState: 'approved' }).lean(),
    ]);

    const companyMap = new Map(verifiedCompanies.map((c) => [String(c._id), c]));

    const filtered = candidateJobs.filter((job) => {
      const company = companyMap.get(String(job.companyId));
      if (!isJobPubliclyVisible(job, company, now)) return false;

      if (jobType && job.jobType !== jobType) return false;
      if (workMode && job.workMode !== workMode) return false;
      if (experienceLevel && job.experienceLevel !== experienceLevel) return false;
      if (locationFilter && !(job.location || '').toLowerCase().includes(locationFilter)) {
        return false;
      }

      if (minSalary !== undefined) {
        const jobMax = job.salaryRange?.max ?? job.salaryRange?.min;
        if (jobMax == null || jobMax < minSalary) return false;
      }
      if (maxSalary !== undefined) {
        const jobMin = job.salaryRange?.min ?? job.salaryRange?.max;
        if (jobMin == null || jobMin > maxSalary) return false;
      }

      if (skillFilters.length > 0) {
        const jobSkills = new Set([
          ...(job.mandatorySkills || []).map((s) => s.normalizedName),
          ...(job.preferredSkills || []).map((s) => s.normalizedName),
        ]);
        const hasAny = skillFilters.some((sk) => jobSkills.has(sk));
        if (!hasAny) return false;
      }

      if (keyword) {
        const haystack = [
          job.title,
          job.description,
          job.location,
          company.name,
          ...(job.mandatorySkills || []).map((s) => s.name),
          ...(job.preferredSkills || []).map((s) => s.name),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }

      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (sort === 'salary_desc') {
        return (b.salaryRange?.max ?? b.salaryRange?.min ?? 0) - (a.salaryRange?.max ?? a.salaryRange?.min ?? 0);
      }
      if (sort === 'salary_asc') {
        return (a.salaryRange?.min ?? a.salaryRange?.max ?? Number.MAX_SAFE_INTEGER) -
          (b.salaryRange?.min ?? b.salaryRange?.max ?? Number.MAX_SAFE_INTEGER);
      }
      if (sort === 'deadline_asc') {
        const aTime = a.applicationDeadline ? new Date(a.applicationDeadline).getTime() : Number.MAX_SAFE_INTEGER;
        const bTime = b.applicationDeadline ? new Date(b.applicationDeadline).getTime() : Number.MAX_SAFE_INTEGER;
        return aTime - bTime;
      }
      return new Date(b.publishedAt || b.createdAt) - new Date(a.publishedAt || a.createdAt);
    });

    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    const items = sorted
      .slice(offset, offset + limit)
      .map((job) => sanitizePublicJob(job, companyMap.get(String(job.companyId))));

    return {
      jobs: items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  };

  const getPublicJobById = async (jobId) => {
    const now = new Date();
    await deadlineService.closeExpiredJobs({ now });

    const job = await JobModel.findById(jobId);
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }

    const company = await CompanyModel.findById(job.companyId);
    if (!isJobPubliclyVisible(job, company, now)) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }

    return sanitizePublicJob(job, company);
  };

  return {
    searchPublicJobs,
    getPublicJobById,
  };
};

export const publicJobService = createPublicJobService();
