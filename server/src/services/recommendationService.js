import { Application } from '../models/Application.js';
import { CandidateProfile } from '../models/CandidateProfile.js';
import { Company } from '../models/Company.js';
import { Job } from '../models/Job.js';
import { JobMatchRecommendation } from '../models/JobMatchRecommendation.js';
import { Skill } from '../models/Skill.js';
import { AppError } from '../utils/AppError.js';
import { isJobPubliclyVisible, jobDeadlineService as defaultDeadlineService } from './jobDeadlineService.js';
import { sanitizePublicJob } from './jobValidation.js';
import {
  buildSkillAliasMap,
  evaluateMatchingAndEligibility,
} from './matchingAndEligibilityService.js';

export const DEFAULT_MIN_RECOMMENDATION_SCORE = 40;
export const MAX_RECOMMENDATIONS_LIMIT = 10;

export const createRecommendationService = ({
  JobMatchRecommendationModel = JobMatchRecommendation,
  JobModel = Job,
  CompanyModel = Company,
  CandidateProfileModel = CandidateProfile,
  ApplicationModel = Application,
  SkillModel = Skill,
  deadlineService = defaultDeadlineService,
} = {}) => {
  const invalidateForCandidate = async (candidateId) => {
    if (!candidateId) return;
    await JobMatchRecommendationModel.updateMany(
      { candidateId },
      { $set: { isStale: true } },
    );
  };

  const invalidateForJob = async (jobId) => {
    if (!jobId) return;
    await JobMatchRecommendationModel.updateMany(
      { jobId },
      { $set: { isStale: true } },
    );
  };

  const invalidateForCompany = async (companyId) => {
    if (!companyId) return;
    const jobs = await JobModel.find({ companyId }).select('_id').lean();
    const jobIds = jobs.map((j) => j._id);
    if (jobIds.length === 0) return;
    await JobMatchRecommendationModel.updateMany(
      { jobId: { $in: jobIds } },
      { $set: { isStale: true } },
    );
  };

  const getJobMatchForCandidate = async ({ candidateId, jobId }) => {
    const now = new Date();
    await deadlineService.closeExpiredJobs({ now });

    const job = await JobModel.findById(jobId).lean();
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }
    const company = await CompanyModel.findById(job.companyId).lean();
    if (!isJobPubliclyVisible(job, company, now)) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }

    const [profile, skills, existingActive] = await Promise.all([
      CandidateProfileModel.findOne({ userId: candidateId }).lean(),
      SkillModel.find({ isActive: true }).lean(),
      ApplicationModel.findOne({ candidateId, jobId: job._id, isActive: true }).lean(),
    ]);

    const skillAliasMap = buildSkillAliasMap(skills);
    const evaluation = evaluateMatchingAndEligibility({
      profile: profile || {},
      job,
      skillAliasMap,
    });

    return {
      job: sanitizePublicJob(job, company),
      alreadyApplied: Boolean(existingActive),
      match: {
        ...evaluation.matchingSnapshot,
        eligibility: {
          isEligible: evaluation.eligibilitySnapshot.isEligible,
          status: evaluation.eligibilityStatus,
          warnings: evaluation.eligibilitySnapshot.warnings,
        },
        explanations: evaluation.explanations,
      },
    };
  };

  const getRecommendations = async ({
    candidateId,
    minScore = DEFAULT_MIN_RECOMMENDATION_SCORE,
    limit = MAX_RECOMMENDATIONS_LIMIT,
    refresh = false,
  } = {}) => {
    const parsedMin = Number(minScore);
    const parsedLimit = Number.parseInt(limit, 10);
    if (!Number.isFinite(parsedMin) || parsedMin < 0 || parsedMin > 100) {
      throw new AppError('minScore must be between 0 and 100.', 400, 'VALIDATION_ERROR');
    }
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1 || parsedLimit > MAX_RECOMMENDATIONS_LIMIT) {
      throw new AppError(
        `limit must be between 1 and ${MAX_RECOMMENDATIONS_LIMIT}.`,
        400,
        'VALIDATION_ERROR',
      );
    }

    const now = new Date();
    await deadlineService.closeExpiredJobs({ now });

    const [profile, verifiedCompanies, openJobs, activeApps, skills, cachedDocs] =
      await Promise.all([
        CandidateProfileModel.findOne({ userId: candidateId }).lean(),
        CompanyModel.find({ verificationStatus: 'verified' }).lean(),
        JobModel.find({ status: 'open', visibility: 'public', approvalState: 'approved' }).lean(),
        ApplicationModel.find({ candidateId, isActive: true }).lean(),
        SkillModel.find({ isActive: true }).lean(),
        JobMatchRecommendationModel.find({ candidateId }).lean(),
      ]);

    const companyMap = new Map(verifiedCompanies.map((c) => [String(c._id), c]));
    const appliedJobIds = new Set(activeApps.map((a) => String(a.jobId)));
    const skillAliasMap = buildSkillAliasMap(skills);

    const eligibleJobs = openJobs.filter((job) => {
      if (appliedJobIds.has(String(job._id))) return false;
      const company = companyMap.get(String(job.companyId));
      return isJobPubliclyVisible(job, company, now);
    });

    const cachedByJobId = new Map(cachedDocs.map((d) => [String(d.jobId), d]));
    const profileUpdatedAt = profile?.updatedAt ? new Date(profile.updatedAt).getTime() : 0;

    const isCacheFresh =
      !refresh &&
      eligibleJobs.every((job) => {
        const cached = cachedByJobId.get(String(job._id));
        if (!cached || cached.isStale) return false;
        const computedMs = cached.computedAt ? new Date(cached.computedAt).getTime() : 0;
        const jobUpdatedMs = job.updatedAt ? new Date(job.updatedAt).getTime() : 0;
        return computedMs >= profileUpdatedAt && computedMs >= jobUpdatedMs;
      });

    const evaluatedItems = [];

    if (isCacheFresh) {
      for (const job of eligibleJobs) {
        const cached = cachedByJobId.get(String(job._id));
        if (!cached || cached.isDismissed) continue;

        // Hydrate explanations & detailed matched/missing breakdown deterministically
        const evalDetails = evaluateMatchingAndEligibility({
          profile: profile || {},
          job,
          skillAliasMap,
        });

        evaluatedItems.push({
          job,
          company: companyMap.get(String(job.companyId)),
          totalScore: cached.totalScore,
          weights: cached.weights || evalDetails.matchingSnapshot.weights,
          breakdown: cached.breakdown || evalDetails.matchingSnapshot.breakdown,
          matchedMandatorySkills: evalDetails.matchingSnapshot.matchedMandatorySkills,
          missingMandatorySkills: evalDetails.matchingSnapshot.missingMandatorySkills,
          matchedPreferredSkills: evalDetails.matchingSnapshot.matchedPreferredSkills,
          missingPreferredSkills: evalDetails.matchingSnapshot.missingPreferredSkills,
          unspecifiedFullPointCategories:
            evalDetails.matchingSnapshot.unspecifiedFullPointCategories,
          isEligible: cached.isEligible,
          eligibilityStatus: evalDetails.eligibilityStatus,
          eligibilityWarnings: cached.eligibilityWarnings || evalDetails.eligibilitySnapshot.warnings,
          explanations: evalDetails.explanations,
          computedAt: cached.computedAt,
        });
      }
    } else {
      for (const job of eligibleJobs) {
        const company = companyMap.get(String(job.companyId));
        const existing = cachedByJobId.get(String(job._id));
        const evalDetails = evaluateMatchingAndEligibility({
          profile: profile || {},
          job,
          skillAliasMap,
        });

        const { matchingSnapshot, eligibilitySnapshot, eligibilityStatus, explanations } =
          evalDetails;

        const matchedSkills = [
          ...matchingSnapshot.matchedMandatorySkills,
          ...matchingSnapshot.matchedPreferredSkills,
        ];
        const missingSkills = [
          ...matchingSnapshot.missingMandatorySkills,
          ...matchingSnapshot.missingPreferredSkills,
        ];

        const existingDoc = existing
          ? await JobMatchRecommendationModel.findOne({ candidateId, jobId: job._id })
          : null;

        if (existingDoc) {
          existingDoc.totalScore = matchingSnapshot.totalScore;
          existingDoc.weights = matchingSnapshot.weights;
          existingDoc.breakdown = matchingSnapshot.breakdown;
          existingDoc.matchedSkills = matchedSkills;
          existingDoc.missingSkills = missingSkills;
          existingDoc.isEligible = eligibilitySnapshot.isEligible;
          existingDoc.eligibilityWarnings = eligibilitySnapshot.warnings;
          existingDoc.computedAt = now;
          existingDoc.isStale = false;
          await existingDoc.save();
        } else {
          await JobMatchRecommendationModel.create({
            candidateId,
            jobId: job._id,
            totalScore: matchingSnapshot.totalScore,
            weights: matchingSnapshot.weights,
            breakdown: matchingSnapshot.breakdown,
            matchedSkills,
            missingSkills,
            isEligible: eligibilitySnapshot.isEligible,
            eligibilityWarnings: eligibilitySnapshot.warnings,
            computedAt: now,
            isDismissed: false,
            isStale: false,
          });
        }

        if (existing?.isDismissed) continue;

        evaluatedItems.push({
          job,
          company,
          totalScore: matchingSnapshot.totalScore,
          weights: matchingSnapshot.weights,
          breakdown: matchingSnapshot.breakdown,
          matchedMandatorySkills: matchingSnapshot.matchedMandatorySkills,
          missingMandatorySkills: matchingSnapshot.missingMandatorySkills,
          matchedPreferredSkills: matchingSnapshot.matchedPreferredSkills,
          missingPreferredSkills: matchingSnapshot.missingPreferredSkills,
          unspecifiedFullPointCategories: matchingSnapshot.unspecifiedFullPointCategories,
          isEligible: eligibilitySnapshot.isEligible,
          eligibilityStatus,
          eligibilityWarnings: eligibilitySnapshot.warnings,
          explanations,
          computedAt: now,
        });
      }
    }

    const aboveThreshold = evaluatedItems.filter((item) => item.totalScore >= parsedMin);

    aboveThreshold.sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (a.isEligible !== b.isEligible) return a.isEligible ? -1 : 1;
      if (b.breakdown.mandatorySkills !== a.breakdown.mandatorySkills) {
        return b.breakdown.mandatorySkills - a.breakdown.mandatorySkills;
      }
      const pubA = new Date(a.job.publishedAt || a.job.createdAt || 0).getTime();
      const pubB = new Date(b.job.publishedAt || b.job.createdAt || 0).getTime();
      if (pubB !== pubA) return pubB - pubA;
      return String(a.job._id).localeCompare(String(b.job._id));
    });

    const topItems = aboveThreshold.slice(0, parsedLimit);

    return {
      recommendations: topItems.map((item) => ({
        job: sanitizePublicJob(item.job, item.company),
        totalScore: item.totalScore,
        weights: item.weights,
        breakdown: item.breakdown,
        matchedMandatorySkills: item.matchedMandatorySkills,
        missingMandatorySkills: item.missingMandatorySkills,
        matchedPreferredSkills: item.matchedPreferredSkills,
        missingPreferredSkills: item.missingPreferredSkills,
        unspecifiedFullPointCategories: item.unspecifiedFullPointCategories,
        eligibility: {
          isEligible: item.isEligible,
          status: item.eligibilityStatus,
          warnings: item.eligibilityWarnings,
        },
        explanations: item.explanations,
        computedAt: item.computedAt,
      })),
      meta: {
        minScore: parsedMin,
        limit: parsedLimit,
        totalOpenUnappliedJobs: eligibleJobs.length,
        totalMatchingThreshold: aboveThreshold.length,
        fromCache: isCacheFresh,
        incompleteProfile: !profile || !(profile.skills?.length > 0),
      },
    };
  };

  const dismissRecommendation = async ({ candidateId, jobId }) => {
    const existing = await JobMatchRecommendationModel.findOne({ candidateId, jobId });
    if (existing) {
      existing.isDismissed = true;
      await existing.save();
      return { jobId: String(jobId), isDismissed: true };
    }

    const job = await JobModel.findById(jobId).lean();
    if (!job) {
      throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
    }

    const [profile, skills] = await Promise.all([
      CandidateProfileModel.findOne({ userId: candidateId }).lean(),
      SkillModel.find({ isActive: true }).lean(),
    ]);
    const evalDetails = evaluateMatchingAndEligibility({
      profile: profile || {},
      job,
      skillAliasMap: buildSkillAliasMap(skills),
    });

    await JobMatchRecommendationModel.create({
      candidateId,
      jobId: job._id,
      totalScore: evalDetails.matchingSnapshot.totalScore,
      weights: evalDetails.matchingSnapshot.weights,
      breakdown: evalDetails.matchingSnapshot.breakdown,
      matchedSkills: [],
      missingSkills: [],
      isEligible: evalDetails.eligibilitySnapshot.isEligible,
      eligibilityWarnings: evalDetails.eligibilitySnapshot.warnings,
      computedAt: new Date(),
      isDismissed: true,
      isStale: false,
    });

    return { jobId: String(jobId), isDismissed: true };
  };

  return {
    invalidateForCandidate,
    invalidateForJob,
    invalidateForCompany,
    getJobMatchForCandidate,
    getRecommendations,
    dismissRecommendation,
  };
};

export const recommendationService = createRecommendationService();
