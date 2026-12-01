import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  Globe,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '../../../components/ui/index.js';
import { candidateApplicationsApi, publicJobsApi, resolveApiAssetUrl } from '../../../services/apiClient.js';
import { useAuth } from '../../auth/context/authContext.js';
import { MatchBreakdownView } from '../../candidate/components/MatchBreakdownView.jsx';

const MATCHING_STRUCTURE = [
  { label: 'Mandatory Skills', weight: '50 pts', detail: 'Required technical and role skills' },
  { label: 'Preferred Skills', weight: '20 pts', detail: 'Bonus/nice-to-have capabilities' },
  { label: 'Experience', weight: '15 pts', detail: 'Years of relevant work experience' },
  { label: 'Education', weight: '10 pts', detail: 'Degree / academic qualification alignment' },
  { label: 'Location / Work Mode', weight: '5 pts', detail: 'Onsite, hybrid, or remote alignment' },
];

export function JobDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();

  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [readiness, setReadiness] = useState(null);
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [selectedResumeId, setSelectedResumeId] = useState('');
  const [coverLetter, setCoverLetter] = useState('');
  const [ackWarning, setAckWarning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [applyNotice, setApplyNotice] = useState(null);

  useEffect(() => {
    let active = true;
    publicJobsApi
      .getById(id)
      .then((res) => {
        if (!active) return;
        setJob(res.job);
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setJob(null);
        setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!isAuthenticated || user?.role !== 'candidate' || !job?.id) return;
    let active = true;
    candidateApplicationsApi
      .prepare(job.id)
      .then((res) => {
        if (!active) return;
        setReadiness(res);
        setSelectedResumeId(res.resumes?.[0]?.id || '');
      })
      .catch(() => {
        if (active) setReadiness(null);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, job?.id, user?.role]);

  const handleApplySubmit = async (event) => {
    event.preventDefault();
    if (!job) return;
    setSubmitting(true);
    setApplyNotice(null);
    try {
      const res = await candidateApplicationsApi.apply({
        jobId: job.id,
        resumeId: selectedResumeId || undefined,
        coverLetter: coverLetter.trim(),
        acknowledgedWarning: ackWarning,
      });
      setApplyModalOpen(false);
      navigate(`/candidate/applications/${res.application.id}`);
    } catch (err) {
      setApplyNotice({ variant: 'error', title: 'Application failed', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error || !job) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-12 sm:px-6 lg:px-8">
        <EmptyState
          icon={ClipboardList}
          statusBadge="Unavailable"
          title="Job posting unavailable"
          description={
            error ||
            'This job posting may be a draft, closed, expired, or from an unverified company.'
          }
          actions={<Button to="/jobs">Browse Open Jobs</Button>}
        />
      </div>
    );
  }

  const salaryText =
    job.salaryRange && (job.salaryRange.min != null || job.salaryRange.max != null)
      ? `${job.salaryRange.currency || 'INR'} ${job.salaryRange.min?.toLocaleString() || '0'} – ${
          job.salaryRange.max?.toLocaleString() || 'Open'
        } / ${job.salaryRange.period || 'yearly'}`
      : 'Not disclosed';

  const isCandidate = isAuthenticated && user?.role === 'candidate';

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <Button to="/jobs" variant="ghost" size="sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Find Jobs
        </Button>
      </div>

      <PageHeader
        badge={job.jobType}
        title={job.title}
        description={
          job.company ? `${job.company.name} • ${job.location || job.company.location}` : job.location
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <ClipboardList className="h-5 w-5 text-primary" aria-hidden="true" />
                <CardTitle>Job Overview &amp; Description</CardTitle>
              </div>
              <div className="flex flex-wrap gap-2">
                {job.workMode !== 'unspecified' && <Badge variant="neutral">{job.workMode}</Badge>}
                {job.experienceLevel !== 'unspecified' && (
                  <Badge variant="primary">{job.experienceLevel}</Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 rounded-xl border border-dark/10 bg-background/60 p-4 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-dark/60">Compensation</span>
                  <p className="mt-1 font-semibold text-dark">{salaryText}</p>
                </div>
                <div>
                  <span className="text-dark/60">Experience Range</span>
                  <p className="mt-1 font-semibold text-dark">
                    {job.minExperienceYears != null || job.maxExperienceYears != null
                      ? `${job.minExperienceYears ?? 0} – ${job.maxExperienceYears ?? '+'} years`
                      : 'Unspecified'}
                  </p>
                </div>
                <div>
                  <span className="text-dark/60">Application Deadline</span>
                  <p className="mt-1 flex items-center gap-1 font-semibold text-dark">
                    <CalendarClock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    {job.applicationDeadline
                      ? new Date(job.applicationDeadline).toLocaleDateString()
                      : 'Open until filled'}
                  </p>
                </div>
              </div>

              <div className="whitespace-pre-line text-sm leading-relaxed text-dark/80">
                {job.description}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Skills, Qualifications &amp; 100-Point Scoring Structure</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div>
                <h3 className="text-xs font-semibold tracking-wider text-dark/70 uppercase">
                  Mandatory Skills (50 pts)
                </h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {job.mandatorySkills?.length > 0 ? (
                    job.mandatorySkills.map((sk) => (
                      <Badge key={sk} variant="primary">
                        {sk}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-xs text-dark/60">Unspecified (awards full 50 pts)</span>
                  )}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold tracking-wider text-dark/70 uppercase">
                  Preferred Skills (20 pts)
                </h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {job.preferredSkills?.length > 0 ? (
                    job.preferredSkills.map((sk) => (
                      <Badge key={sk} variant="neutral">
                        {sk}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-xs text-dark/60">Unspecified (awards full 20 pts)</span>
                  )}
                </div>
              </div>

              {job.qualifications?.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold tracking-wider text-dark/70 uppercase">
                    Qualifications
                  </h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-dark/80">
                    {job.qualifications.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid gap-3 pt-2 sm:grid-cols-2">
                {MATCHING_STRUCTURE.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-start justify-between gap-3 rounded-xl border border-dark/10 bg-background/60 p-3.5"
                  >
                    <div>
                      <p className="text-sm font-semibold text-dark">{row.label}</p>
                      <p className="mt-0.5 text-xs text-dark/65">{row.detail}</p>
                    </div>
                    <Badge variant="primary" className="shrink-0">
                      {row.weight}
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {job.company && (
            <Card>
              <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  {job.company.logoPath ? (
                    <img
                      src={resolveApiAssetUrl(job.company.logoPath)}
                      alt={`${job.company.name} logo`}
                      className="h-9 w-9 rounded-lg border border-dark/10 object-cover"
                    />
                  ) : (
                    <Building2 className="h-5 w-5 text-primary" aria-hidden="true" />
                  )}
                  <CardTitle>{job.company.name}</CardTitle>
                </div>
                <Badge variant="success">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Verified Company
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-dark/80">
                <div className="flex flex-wrap gap-4 text-xs text-dark/70">
                  <span>{job.company.industry}</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    {job.company.location}
                  </span>
                  {job.company.website && (
                    <a
                      href={job.company.website}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                      Website
                    </a>
                  )}
                </div>
                <p className="leading-relaxed">{job.company.description}</p>
              </CardContent>
            </Card>
          )}
        </div>

        <aside className="space-y-6 lg:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle>Eligibility &amp; Application</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {readiness?.matchingPreview ? (
                <MatchBreakdownView
                  totalScore={readiness.matchingPreview.totalScore}
                  breakdown={readiness.matchingPreview.breakdown}
                  matchedMandatorySkills={readiness.matchingPreview.matchedMandatorySkills}
                  missingMandatorySkills={readiness.matchingPreview.missingMandatorySkills}
                  matchedPreferredSkills={readiness.matchingPreview.matchedPreferredSkills}
                  missingPreferredSkills={readiness.matchingPreview.missingPreferredSkills}
                  explanations={readiness.explanations}
                  eligibility={{
                    isEligible: readiness.eligibilityPreview?.isEligible,
                    status: readiness.eligibilityStatus,
                    warnings: readiness.eligibilityPreview?.warnings || [],
                  }}
                />
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-950">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                    Warn-but-Allow Policy
                  </p>
                  <p className="mt-1">
                    Sign in as a candidate to see your 100-point rule-based match breakdown, matched
                    vs. missing skills, and eligibility evaluation.
                  </p>
                </div>
              )}

              <div className="rounded-xl border border-dark/10 bg-background/50 p-4 text-xs leading-relaxed text-dark/70">
                <p className="flex items-center gap-1.5 font-semibold text-dark">
                  <FileCheck2 className="h-4 w-4 text-success" aria-hidden="true" />
                  Resume Authorization
                </p>
                <p className="mt-1">
                  Only authorized recruiters for this company can access your private resume
                  snapshot.
                </p>
              </div>

              {isCandidate ? (
                readiness?.alreadyApplied ? (
                  <Button
                    to={`/candidate/applications/${readiness.activeApplicationId}`}
                    variant="success"
                    className="w-full"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    View Active Application
                  </Button>
                ) : (
                  <div className="space-y-2">
                    {readiness && !readiness.hasActiveResume && (
                      <AlertBanner variant="warning" title="Active resume required">
                        {readiness.mediaUploadNotice}
                      </AlertBanner>
                    )}
                    <Button
                      onClick={() => {
                        setApplyNotice(null);
                        setApplyModalOpen(true);
                      }}
                      className="w-full"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Apply Now
                    </Button>
                  </div>
                )
              ) : (
                <Button to="/login" variant="outline" className="w-full">
                  Sign In as Candidate to Apply
                </Button>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>

      <Modal
        open={applyModalOpen}
        onClose={() => setApplyModalOpen(false)}
        title={`Apply for ${job.title}`}
        description="Your profile, selected resume metadata, matching score, and eligibility snapshot are captured immutably at submission."
      >
        <form onSubmit={handleApplySubmit} className="space-y-4">
          {applyNotice && (
            <AlertBanner variant={applyNotice.variant} title={applyNotice.title}>
              {applyNotice.text}
            </AlertBanner>
          )}

          {readiness?.resumes?.length > 0 ? (
            <Select
              id="apply-resume"
              label="Select Active Resume"
              value={selectedResumeId}
              onChange={(e) => setSelectedResumeId(e.target.value)}
            >
              {readiness.resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.fileName} (v{r.version})
                </option>
              ))}
            </Select>
          ) : (
            <div className="space-y-2.5">
              <AlertBanner variant="warning" title="Active resume required">
                Upload a PDF or DOCX resume (max 5 MB) in Resume Management before submitting this
                application.
              </AlertBanner>
              <Button to="/candidate/resume" size="sm" variant="outline">
                Upload Resume in Vault
              </Button>
            </div>
          )}

          {readiness?.eligibilityPreview && !readiness.eligibilityPreview.isEligible && (
            <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 cursor-pointer">
              <input
                type="checkbox"
                checked={ackWarning}
                onChange={(e) => setAckWarning(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <span>
                I acknowledge the eligibility warning(s) above and still wish to submit my
                application.
              </span>
            </label>
          )}

          <Textarea
            id="apply-cover-letter"
            label="Cover Letter (Optional)"
            rows={4}
            placeholder="Share why you are a strong fit for this role..."
            value={coverLetter}
            onChange={(e) => setCoverLetter(e.target.value)}
          />

          <div className="flex justify-end gap-2.5 pt-2">
            <Button variant="outline" onClick={() => setApplyModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting} disabled={!readiness?.hasActiveResume}>
              Submit Application
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
