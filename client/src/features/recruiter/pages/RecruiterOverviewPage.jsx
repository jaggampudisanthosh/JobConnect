import { BarChart3, Briefcase, Building2, CalendarClock, PlusCircle, ShieldCheck, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
  PageHeader,
  Select,
} from '../../../components/ui/index.js';
import {
  interviewsApi,
  recruiterApplicationsApi,
  recruiterJobsApi,
} from '../../../services/apiClient.js';
import { APP_STATUS_BADGES } from '../../applications/constants.js';
import { useRecruiterCompany, VERIFICATION_BADGE_MAP } from '../hooks/useRecruiterCompany.js';

export function RecruiterOverviewPage() {
  const { companies, activeCompany, selectedId, setSelectedId, loading, error } =
    useRecruiterCompany();
  const [summary, setSummary] = useState({ jobs: [], applications: [], totalApps: 0, interviews: [] });
  const [dataLoading, setDataLoading] = useState(false);

  useEffect(() => {
    if (!activeCompany?.id) return undefined;
    let active = true;
    Promise.all([
      recruiterJobsApi.list(activeCompany.id).catch(() => ({ jobs: [] })),
      recruiterApplicationsApi.list(activeCompany.id, { limit: 6 }).catch(() => ({
        applications: [],
        pagination: { total: 0 },
      })),
      interviewsApi
        .listCompanyInterviews(activeCompany.id, { status: 'scheduled' })
        .catch(() => ({ interviews: [] })),
    ])
      .then(([jobsRes, appsRes, ivRes]) => {
        if (!active) return;
        setSummary({
          jobs: jobsRes?.jobs || [],
          applications: appsRes?.applications || [],
          totalApps: appsRes?.pagination?.total ?? (appsRes?.applications || []).length,
          interviews: ivRes?.interviews || [],
        });
      })
      .finally(() => {
        if (active) setDataLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeCompany?.id]);

  if (loading) return <LoadingSkeleton rows={4} />;

  const verificationMeta = activeCompany
    ? VERIFICATION_BADGE_MAP[activeCompany.verificationStatus] || VERIFICATION_BADGE_MAP.pending
    : null;
  const openJobs = summary.jobs.filter((j) => j.status === 'open').length;

  const cards = [
    {
      label: 'Company Verification',
      value: verificationMeta?.label || 'No Company',
      icon: ShieldCheck,
      helper: activeCompany
        ? activeCompany.verificationStatus === 'verified'
          ? 'Approved for public job publishing'
          : 'Jobs stay hidden until Admin verification'
        : 'Create or accept an invitation to start',
    },
    {
      label: 'Open Job Postings',
      value: String(openJobs),
      icon: Briefcase,
      helper: `${summary.jobs.length} total roles across drafts & active`,
    },
    {
      label: 'Total Applicants',
      value: String(summary.totalApps),
      icon: Users,
      helper: 'Scored with deterministic 100-pt matcher',
    },
    {
      label: 'Scheduled Interviews',
      value: String(summary.interviews.length),
      icon: CalendarClock,
      helper: 'Active fixed interview slots',
    },
  ];

  return (
    <>
      <PageHeader
        badge="Recruiter Workspace"
        badgeVariant="success"
        title="Recruiter Overview"
        description="Manage company verification, publish roles, evaluate matched applicants, and schedule interviews."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {companies.length > 1 && (
              <Select
                id="recruiter-overview-company"
                aria-label="Select company"
                value={selectedId}
                onChange={(e) => {
                  setDataLoading(true);
                  setSelectedId(e.target.value);
                }}
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
            <Button to="/recruiter/jobs/new" size="sm">
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              Create Job
            </Button>
            <Button to="/recruiter/company" variant="outline" size="sm">
              Company Profile
            </Button>
          </div>
        }
      />

      {error && (
        <AlertBanner variant="error" title="Company workspace unavailable">
          {error}
        </AlertBanner>
      )}

      {activeCompany && activeCompany.verificationStatus !== 'verified' && (
        <AlertBanner variant="warning" title={`Company Status: ${verificationMeta?.label}`}>
          You can draft and prepare job postings now, though jobs become visible to candidates
          strictly after Admin company verification and job approval.
        </AlertBanner>
      )}

      {dataLoading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {cards.map((card) => {
              const Icon = card.icon;
              return (
                <Card key={card.label} hover>
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-dark/65">{card.label}</span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </div>
                    <p className="mt-3 font-display text-2xl font-bold text-dark">{card.value}</p>
                    <p className="mt-1 text-xs text-dark/60">{card.helper}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex items-center justify-between">
                <CardTitle>Recent Applicants</CardTitle>
                <Button to="/recruiter/applications" variant="ghost" size="sm">
                  Review Pipeline
                </Button>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {summary.applications.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="No applicant records yet"
                    description="Applicants, match score breakdowns, and authorized resumes will appear here."
                    className="py-6"
                  />
                ) : (
                  summary.applications.map((app) => {
                    const statusMeta = APP_STATUS_BADGES[app.status] || APP_STATUS_BADGES.applied;
                    return (
                      <Link
                        key={app.id}
                        to={`/recruiter/applications/${app.id}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-dark/10 bg-background/50 p-3 text-xs transition hover:border-primary/40"
                      >
                        <div>
                          <p className="font-semibold text-dark">
                            {app.candidateSnapshot?.fullName || 'Applicant'} —{' '}
                            {app.jobSnapshot?.title}
                          </p>
                          <p className="text-dark/65">
                            Match: {app.matchingSnapshot?.totalScore ?? 0}/100
                          </p>
                        </div>
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                      </Link>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex items-center justify-between">
                <CardTitle>Hiring Analytics &amp; Company Shortcuts</CardTitle>
                <Button to="/recruiter/analytics" variant="ghost" size="sm">
                  Full Analytics
                </Button>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="rounded-xl border border-dark/10 bg-background/50 p-4 space-y-2">
                  <p className="flex items-center gap-1.5 font-semibold text-dark">
                    <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
                    Recruitment Funnel Readiness
                  </p>
                  <p className="text-dark/70">
                    Track stage conversions across {summary.jobs.length} jobs and{' '}
                    {summary.totalApps} submitted applications.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button to="/recruiter/analytics" size="sm" variant="outline">
                      Open Analytics
                    </Button>
                    <Button to="/recruiter/verification" size="sm" variant="outline">
                      <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Verification Status
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
