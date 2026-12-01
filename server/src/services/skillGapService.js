import { CandidateProfile } from '../models/CandidateProfile.js';
import { Company } from '../models/Company.js';
import { Job } from '../models/Job.js';
import { LearningResource } from '../models/LearningResource.js';
import { JOB_TYPES, WORK_MODES } from '../models/shared/constants.js';
import { Skill } from '../models/Skill.js';
import { AppError } from '../utils/AppError.js';
import { isJobPubliclyVisible, jobDeadlineService as defaultDeadlineService } from './jobDeadlineService.js';
import {
  buildSkillAliasMap,
  normalizeSkillName,
  resolveCanonicalSkill,
} from './matchingAndEligibilityService.js';

const sanitizeResourceSummary = (res) => ({
  id: String(res._id),
  title: res.title,
  provider: res.provider,
  url: res.url,
  skillNames: Array.isArray(res.skillNames) ? res.skillNames : [],
  difficulty: res.difficulty || 'beginner',
  resourceType: res.resourceType || 'course',
  estimatedHours: res.estimatedHours ?? null,
  isFree: Boolean(res.isFree),
});

export const createSkillGapService = ({
  CandidateProfileModel = CandidateProfile,
  JobModel = Job,
  CompanyModel = Company,
  LearningResourceModel = LearningResource,
  SkillModel = Skill,
  deadlineService = defaultDeadlineService,
} = {}) => {
  const analyzeSkillGaps = async ({
    candidateId,
    jobId = '',
    q = '',
    jobType = '',
    workMode = '',
    limit = 20,
  } = {}) => {
    const parsedLimit = Number.parseInt(limit, 10);
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      throw new AppError('limit must be between 1 and 50.', 400, 'VALIDATION_ERROR');
    }

    if (jobType && !JOB_TYPES.includes(jobType)) {
      throw new AppError('Invalid jobType filter.', 400, 'VALIDATION_ERROR');
    }
    if (workMode && !WORK_MODES.includes(workMode)) {
      throw new AppError('Invalid workMode filter.', 400, 'VALIDATION_ERROR');
    }

    const now = new Date();
    await deadlineService.closeExpiredJobs({ now });

    const [profile, verifiedCompanies, openJobs, skills, activeResources] = await Promise.all([
      CandidateProfileModel.findOne({ userId: candidateId }).lean(),
      CompanyModel.find({ verificationStatus: 'verified' }).lean(),
      JobModel.find({ status: 'open', visibility: 'public', approvalState: 'approved' }).lean(),
      SkillModel.find({ isActive: true }).lean(),
      LearningResourceModel.find({ isActive: true }).lean(),
    ]);

    const companyMap = new Map(verifiedCompanies.map((c) => [String(c._id), c]));
    const skillAliasMap = buildSkillAliasMap(skills);
    const search = normalizeSkillName(q);

    const targetJobs = openJobs.filter((job) => {
      const company = companyMap.get(String(job.companyId));
      if (!isJobPubliclyVisible(job, company, now)) return false;
      if (jobId && String(job._id) !== String(jobId)) return false;
      if (jobType && job.jobType !== jobType) return false;
      if (workMode && job.workMode !== workMode) return false;
      if (search) {
        const hay = [
          job.title,
          company?.name,
          ...(job.mandatorySkills || []).map((s) => s.name),
          ...(job.preferredSkills || []).map((s) => s.name),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const candidateSkills = new Set(
      (profile?.skills || [])
        .map((s) => resolveCanonicalSkill(s.normalizedName || s.name, skillAliasMap))
        .filter(Boolean),
    );

    const gapMap = new Map();

    for (const job of targetJobs) {
      const seenInJobMandatory = new Set();
      for (const sk of job.mandatorySkills || []) {
        const canon = resolveCanonicalSkill(sk.normalizedName || sk.name, skillAliasMap);
        if (!canon || candidateSkills.has(canon) || seenInJobMandatory.has(canon)) continue;
        seenInJobMandatory.add(canon);

        if (!gapMap.has(canon)) {
          gapMap.set(canon, {
            normalizedName: canon,
            displayName: sk.name || canon,
            mandatoryCount: 0,
            preferredCount: 0,
            jobIds: new Set(),
            sampleJobTitles: [],
          });
        }
        const entry = gapMap.get(canon);
        entry.mandatoryCount += 1;
        if (!entry.jobIds.has(String(job._id))) {
          entry.jobIds.add(String(job._id));
          if (entry.sampleJobTitles.length < 3) entry.sampleJobTitles.push(job.title);
        }
      }

      const seenInJobPreferred = new Set();
      for (const sk of job.preferredSkills || []) {
        const canon = resolveCanonicalSkill(sk.normalizedName || sk.name, skillAliasMap);
        if (
          !canon ||
          candidateSkills.has(canon) ||
          seenInJobMandatory.has(canon) ||
          seenInJobPreferred.has(canon)
        ) {
          continue;
        }
        seenInJobPreferred.add(canon);

        if (!gapMap.has(canon)) {
          gapMap.set(canon, {
            normalizedName: canon,
            displayName: sk.name || canon,
            mandatoryCount: 0,
            preferredCount: 0,
            jobIds: new Set(),
            sampleJobTitles: [],
          });
        }
        const entry = gapMap.get(canon);
        entry.preferredCount += 1;
        if (!entry.jobIds.has(String(job._id))) {
          entry.jobIds.add(String(job._id));
          if (entry.sampleJobTitles.length < 3) entry.sampleJobTitles.push(job.title);
        }
      }
    }

    const analyzedJobCount = targetJobs.length;
    const resourcesByCanon = new Map();
    for (const res of activeResources) {
      const canons = new Set(
        (res.skillNames || []).map((s) => resolveCanonicalSkill(s, skillAliasMap)).filter(Boolean),
      );
      for (const canon of canons) {
        if (!resourcesByCanon.has(canon)) resourcesByCanon.set(canon, []);
        resourcesByCanon.get(canon).push(sanitizeResourceSummary(res));
      }
    }

    const gaps = [...gapMap.values()].map((entry) => {
      const totalJobCount = entry.jobIds.size;
      const priorityScore = entry.mandatoryCount * 3 + entry.preferredCount;
      const frequencyPercent = analyzedJobCount
        ? Math.round((totalJobCount / analyzedJobCount) * 100)
        : 0;
      const priorityTier =
        entry.mandatoryCount >= 2 || priorityScore >= 5
          ? 'high'
          : entry.mandatoryCount >= 1 || priorityScore >= 2
            ? 'medium'
            : 'low';

      const parts = [];
      if (entry.mandatoryCount > 0) {
        parts.push(`mandatory requirement in ${entry.mandatoryCount} open role(s)`);
      }
      if (entry.preferredCount > 0) {
        parts.push(`preferred skill in ${entry.preferredCount} open role(s)`);
      }

      const explanation =
        parts.length > 0
          ? `Listed as a ${parts.join(' and ')} (${frequencyPercent}% of analyzed jobs).`
          : 'Observed in target job descriptions.';

      return {
        skill: entry.normalizedName,
        displayName: entry.displayName,
        mandatoryCount: entry.mandatoryCount,
        preferredCount: entry.preferredCount,
        totalJobCount,
        frequencyPercent,
        priorityScore,
        priorityTier,
        explanation,
        sampleJobTitles: entry.sampleJobTitles,
        learningResources: resourcesByCanon.get(entry.normalizedName) || [],
      };
    });

    gaps.sort((a, b) => {
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      if (b.mandatoryCount !== a.mandatoryCount) return b.mandatoryCount - a.mandatoryCount;
      if (b.totalJobCount !== a.totalJobCount) return b.totalJobCount - a.totalJobCount;
      return a.skill.localeCompare(b.skill);
    });

    return {
      analyzedJobCount,
      candidateSkillCount: candidateSkills.size,
      incompleteProfile: candidateSkills.size === 0,
      gaps: gaps.slice(0, parsedLimit),
    };
  };

  return { analyzeSkillGaps };
};

export const skillGapService = createSkillGapService();
