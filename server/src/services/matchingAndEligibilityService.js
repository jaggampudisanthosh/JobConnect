import { MATCHING_WEIGHTS } from '../models/shared/constants.js';

const EDUCATION_RANK = Object.freeze({
  unspecified: 0,
  none: 0,
  high_school: 1,
  diploma: 2,
  bachelors: 3,
  masters: 4,
  doctorate: 5,
});

const clonePlain = (value) => JSON.parse(JSON.stringify(value ?? null));

export const normalizeSkillName = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export const buildSkillAliasMap = (skillDocs = []) => {
  const aliasMap = new Map();
  for (const sk of skillDocs) {
    if (sk.isActive === false) continue;
    const canonical = normalizeSkillName(sk.normalizedName || sk.name);
    if (!canonical) continue;
    aliasMap.set(canonical, canonical);
    for (const alias of sk.aliases || []) {
      const normAlias = normalizeSkillName(alias);
      if (normAlias && !aliasMap.has(normAlias)) {
        aliasMap.set(normAlias, canonical);
      }
    }
  }
  return aliasMap;
};

export const resolveCanonicalSkill = (raw, aliasMap) => {
  const norm = normalizeSkillName(raw);
  if (!norm) return '';
  return aliasMap?.get(norm) || norm;
};

const normalizeSkillSet = (skills = [], aliasMap = null) =>
  new Set(
    skills
      .map((s) => (typeof s === 'string' ? s : s?.normalizedName || s?.name || ''))
      .map((s) => resolveCanonicalSkill(s, aliasMap))
      .filter(Boolean),
  );

const deduplicateJobSkills = (skills = [], aliasMap = null) => {
  const seen = new Set();
  const list = [];
  for (const sk of skills) {
    const rawName = typeof sk === 'string' ? sk : sk?.name || sk?.normalizedName || '';
    const canon = resolveCanonicalSkill(typeof sk === 'string' ? sk : sk?.normalizedName || sk?.name, aliasMap);
    if (!canon || seen.has(canon)) continue;
    seen.add(canon);
    list.push({ name: rawName.trim() || canon, canonical: canon });
  }
  return list;
};

export const evaluateMatchingAndEligibility = ({ profile = {}, job = {}, skillAliasMap = null }) => {
  const candidateSkills = normalizeSkillSet(profile?.skills || [], skillAliasMap);
  const mandatoryList = deduplicateJobSkills(job?.mandatorySkills || [], skillAliasMap);
  const preferredList = deduplicateJobSkills(job?.preferredSkills || [], skillAliasMap);
  const unspecifiedFullPointCategories = [];

  // 1. Mandatory Skills (50 pts)
  let mandatoryScore = MATCHING_WEIGHTS.mandatorySkills;
  const matchedMandatorySkills = [];
  const missingMandatorySkills = [];
  if (mandatoryList.length === 0) {
    unspecifiedFullPointCategories.push('mandatorySkills');
  } else {
    for (const sk of mandatoryList) {
      if (candidateSkills.has(sk.canonical)) matchedMandatorySkills.push(sk.name);
      else missingMandatorySkills.push(sk.name);
    }
    mandatoryScore = Math.round(
      (MATCHING_WEIGHTS.mandatorySkills * matchedMandatorySkills.length) / mandatoryList.length,
    );
  }

  // 2. Preferred Skills (20 pts)
  let preferredScore = MATCHING_WEIGHTS.preferredSkills;
  const matchedPreferredSkills = [];
  const missingPreferredSkills = [];
  if (preferredList.length === 0) {
    unspecifiedFullPointCategories.push('preferredSkills');
  } else {
    for (const sk of preferredList) {
      if (candidateSkills.has(sk.canonical)) matchedPreferredSkills.push(sk.name);
      else missingPreferredSkills.push(sk.name);
    }
    preferredScore = Math.round(
      (MATCHING_WEIGHTS.preferredSkills * matchedPreferredSkills.length) / preferredList.length,
    );
  }

  // 3. Experience (15 pts)
  const candExp = Number(profile?.totalExperienceYears ?? 0);
  let experienceScore = MATCHING_WEIGHTS.experience;
  if (job?.minExperienceYears == null && job?.maxExperienceYears == null) {
    unspecifiedFullPointCategories.push('experience');
  } else {
    const minExp = job.minExperienceYears ?? 0;
    if (candExp >= minExp) {
      experienceScore = MATCHING_WEIGHTS.experience;
    } else if (minExp > 0) {
      experienceScore = Math.max(0, Math.round((MATCHING_WEIGHTS.experience * candExp) / minExp));
    }
  }

  // 4. Education (10 pts)
  const reqEdu = job?.requiredEducationLevel || 'unspecified';
  const candEdu = profile?.highestEducationLevel || 'none';
  let educationScore = MATCHING_WEIGHTS.education;
  if (reqEdu === 'unspecified' || reqEdu === 'none') {
    unspecifiedFullPointCategories.push('education');
  } else {
    const reqRank = EDUCATION_RANK[reqEdu] ?? 0;
    const candRank = EDUCATION_RANK[candEdu] ?? 0;
    if (candRank >= reqRank) educationScore = MATCHING_WEIGHTS.education;
    else if (candRank === reqRank - 1) educationScore = Math.round(MATCHING_WEIGHTS.education / 2);
    else educationScore = 0;
  }

  // 5. Location / Work Arrangement (5 pts)
  const jobWorkMode = job?.workMode || 'unspecified';
  const jobLocation = (job?.location || '').trim().toLowerCase();
  let locationScore = MATCHING_WEIGHTS.locationWorkMode;
  if (jobWorkMode === 'unspecified' && !jobLocation) {
    unspecifiedFullPointCategories.push('locationWorkMode');
  } else {
    const prefModes = (profile?.preferredWorkModes || []).map((m) => m.toLowerCase());
    const prefLocs = [profile?.currentLocation, ...(profile?.preferredLocations || [])]
      .filter(Boolean)
      .map((l) => l.trim().toLowerCase());

    const modeMatches =
      jobWorkMode === 'unspecified' ||
      jobWorkMode === 'remote' ||
      prefModes.length === 0 ||
      prefModes.includes(jobWorkMode);
    const locMatches =
      !jobLocation ||
      jobWorkMode === 'remote' ||
      prefLocs.some((loc) => loc.includes(jobLocation) || jobLocation.includes(loc));

    if (modeMatches && locMatches) locationScore = MATCHING_WEIGHTS.locationWorkMode;
    else if (modeMatches || locMatches) locationScore = 3;
    else locationScore = 0;
  }

  const totalScore =
    mandatoryScore + preferredScore + experienceScore + educationScore + locationScore;

  // Independent Eligibility Evaluation (Warn-but-Allow)
  const warnings = [];
  if (job?.minExperienceYears != null && candExp < job.minExperienceYears) {
    warnings.push({
      criterion: 'experience',
      expected: `${job.minExperienceYears}+ years`,
      actual: `${candExp} years`,
      message: `Role requires at least ${job.minExperienceYears} years of experience (profile has ${candExp}).`,
    });
  }

  if (reqEdu !== 'unspecified' && reqEdu !== 'none') {
    const reqRank = EDUCATION_RANK[reqEdu] ?? 0;
    const candRank = EDUCATION_RANK[candEdu] ?? 0;
    if (candRank < reqRank) {
      warnings.push({
        criterion: 'education',
        expected: reqEdu,
        actual: candEdu,
        message: `Role prefers minimum education level '${reqEdu}' (profile has '${candEdu}').`,
      });
    }
  }

  if (missingMandatorySkills.length > 0) {
    warnings.push({
      criterion: 'mandatorySkills',
      expected: mandatoryList.map((s) => s.name).join(', '),
      actual: matchedMandatorySkills.join(', ') || 'None matched',
      message: `Missing mandatory skills: ${missingMandatorySkills.join(', ')}.`,
    });
  }

  // Determine tri-state eligibility classification separately from matching score
  let eligibilityStatus = 'eligible';
  if (warnings.length > 0) {
    let totalSpecifiedChecks = 0;
    let passedSpecifiedChecks = 0;
    if (job?.minExperienceYears != null) {
      totalSpecifiedChecks += 1;
      if (candExp >= job.minExperienceYears) passedSpecifiedChecks += 1;
    }
    if (reqEdu !== 'unspecified' && reqEdu !== 'none') {
      totalSpecifiedChecks += 1;
      if ((EDUCATION_RANK[candEdu] ?? 0) >= (EDUCATION_RANK[reqEdu] ?? 0)) {
        passedSpecifiedChecks += 1;
      }
    }
    if (mandatoryList.length > 0) {
      totalSpecifiedChecks += 1;
      if (matchedMandatorySkills.length > 0) passedSpecifiedChecks += 1;
    }
    eligibilityStatus =
      totalSpecifiedChecks > 0 && passedSpecifiedChecks > 0 ? 'partially_eligible' : 'not_eligible';
  }

  const explanations = {
    mandatorySkills:
      mandatoryList.length === 0
        ? `Full ${MATCHING_WEIGHTS.mandatorySkills}/${MATCHING_WEIGHTS.mandatorySkills} pts awarded (no mandatory skills specified by the job).`
        : `Matched ${matchedMandatorySkills.length} of ${mandatoryList.length} mandatory skills (${mandatoryScore}/${MATCHING_WEIGHTS.mandatorySkills} pts).`,
    preferredSkills:
      preferredList.length === 0
        ? `Full ${MATCHING_WEIGHTS.preferredSkills}/${MATCHING_WEIGHTS.preferredSkills} pts awarded (no preferred skills specified by the job).`
        : `Matched ${matchedPreferredSkills.length} of ${preferredList.length} preferred skills (${preferredScore}/${MATCHING_WEIGHTS.preferredSkills} pts).`,
    experience:
      job?.minExperienceYears == null && job?.maxExperienceYears == null
        ? `Full ${MATCHING_WEIGHTS.experience}/${MATCHING_WEIGHTS.experience} pts awarded (no minimum experience specified by the job).`
        : `Profile has ${candExp} yr(s) vs. ${job.minExperienceYears ?? 0}+ yr(s) required (${experienceScore}/${MATCHING_WEIGHTS.experience} pts).`,
    education:
      reqEdu === 'unspecified' || reqEdu === 'none'
        ? `Full ${MATCHING_WEIGHTS.education}/${MATCHING_WEIGHTS.education} pts awarded (no education level specified by the job).`
        : `Profile education '${candEdu}' vs. '${reqEdu}' required (${educationScore}/${MATCHING_WEIGHTS.education} pts).`,
    locationWorkMode:
      jobWorkMode === 'unspecified' && !jobLocation
        ? `Full ${MATCHING_WEIGHTS.locationWorkMode}/${MATCHING_WEIGHTS.locationWorkMode} pts awarded (no location or work mode restriction).`
        : `Evaluated work mode '${jobWorkMode}' and location '${jobLocation || 'any'}' (${locationScore}/${MATCHING_WEIGHTS.locationWorkMode} pts).`,
  };

  return {
    matchingSnapshot: {
      totalScore,
      weights: { ...MATCHING_WEIGHTS },
      breakdown: {
        mandatorySkills: mandatoryScore,
        preferredSkills: preferredScore,
        experience: experienceScore,
        education: educationScore,
        locationWorkMode: locationScore,
      },
      matchedMandatorySkills,
      missingMandatorySkills,
      matchedPreferredSkills,
      missingPreferredSkills,
      unspecifiedFullPointCategories,
    },
    eligibilitySnapshot: {
      isEligible: warnings.length === 0,
      warnings,
      acknowledgedWarning: false,
    },
    eligibilityStatus,
    explanations,
  };
};

export const buildImmutableSnapshots = ({
  user,
  profile,
  resume,
  job,
  company,
  acknowledgedWarning = false,
}) => {
  const { matchingSnapshot, eligibilitySnapshot } = evaluateMatchingAndEligibility({
    profile: profile || {},
    job,
  });
  eligibilitySnapshot.acknowledgedWarning = Boolean(acknowledgedWarning);

  const candidateProfileSnapshot = clonePlain({
    userId: String(user._id),
    fullName: user.name,
    email: user.email,
    headline: profile?.headline || '',
    summary: profile?.summary || '',
    totalExperienceYears: profile?.totalExperienceYears ?? 0,
    highestEducationLevel: profile?.highestEducationLevel || 'none',
    currentLocation: profile?.currentLocation || '',
    preferredWorkModes: profile?.preferredWorkModes || [],
    skills: (profile?.skills || []).map((s) => ({
      name: s.name,
      proficiency: s.proficiency,
      yearsOfExperience: s.yearsOfExperience,
    })),
    education: profile?.education || [],
    experience: profile?.experience || [],
    projects: profile?.projects || [],
    certifications: profile?.certifications || [],
    capturedAt: new Date().toISOString(),
  });

  const resumeSnapshot = {
    resumeId: resume._id,
    cloudinaryPublicId: resume.cloudinaryPublicId,
    resourceType: resume.resourceType || 'raw',
    deliveryType: resume.deliveryType || 'authenticated',
    fileName: resume.fileName,
    mimeType: resume.mimeType,
    sizeBytes: resume.sizeBytes,
    version: resume.version || 1,
    capturedAt: new Date(),
  };

  const jobSnapshot = clonePlain({
    jobId: String(job._id),
    companyId: String(job.companyId),
    companyName: company?.name || '',
    companySlug: company?.slug || '',
    title: job.title,
    slug: job.slug,
    jobType: job.jobType,
    workMode: job.workMode || 'unspecified',
    location: job.location || '',
    experienceLevel: job.experienceLevel || 'unspecified',
    minExperienceYears: job.minExperienceYears ?? null,
    maxExperienceYears: job.maxExperienceYears ?? null,
    requiredEducationLevel: job.requiredEducationLevel || 'unspecified',
    mandatorySkills: (job.mandatorySkills || []).map((s) => s.name),
    preferredSkills: (job.preferredSkills || []).map((s) => s.name),
    salaryRange: job.salaryRange || null,
    applicationDeadline: job.applicationDeadline || null,
    capturedAt: new Date().toISOString(),
  });

  return {
    candidateProfileSnapshot,
    resumeSnapshot,
    jobSnapshot,
    matchingSnapshot,
    eligibilitySnapshot,
  };
};
