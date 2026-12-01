import { BarChart3 } from 'lucide-react';
import { useEffect, useState } from 'react';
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
import { useRecruiterCompany } from '../hooks/useRecruiterCompany.js';

export function RecruiterAnalyticsPage() {
  const { companies, activeCompany, selectedId, setSelectedId, loading, error } =
    useRecruiterCompany();
  const [jobs, setJobs] = useState([]);
  const [applications, setApplications] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!activeCompany?.id) return undefined;
    let active = true;
    Promise.all([
      recruiterJobsApi.list(activeCompany.id).catch(() => ({ jobs: [] })),
      recruiterApplicationsApi.list(activeCompany.id, { limit: 50 }).catch(() => ({ applications: [] })),
      interviewsApi.listCompanyInterviews(activeCompany.id).catch(() => ({ interviews: [] })),
    ])
      .then(([jRes, aRes, iRes]) => {
        if (!active) return;
        setJobs(jRes?.jobs || []);
        setApplications(aRes?.applications || []);
        setInterviews(iRes?.interviews || []);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [activeCompany?.id]);

  if (loading) return <LoadingSkeleton rows={4} />;

  if (!activeCompany) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No company workspace found"
        description={error || 'Create or join a company to view live hiring analytics.'}
        actions={<Button to="/recruiter/company">Setup Company</Button>}
      />
    );
  }

  const stageCounts = applications.reduce((acc, app) => {
    acc[app.status] = (acc[app.status] || 0) + 1;
    return acc;
  }, {});
  const openJobsCount = jobs.filter((j) => j.status === 'open').length;
  const shortlistedOrBeyond = applications.filter((a) =>
    ['shortlisted', 'interview_scheduled', 'offered', 'hired'].includes(a.status),
  ).length;
  const avgMatchScore =
    applications.length > 0
      ? Math.round(
          applications.reduce((s, a) => s + (a.matchingSnapshot?.totalScore ?? 0), 0) /
            applications.length,
        )
      : null;

  const cards = [
    { label: 'Total / Open Jobs', value: `${jobs.length} / ${openJobsCount}` },
    { label: 'Applications Received', value: String(applications.length) },
    {
      label: 'Shortlisted+ Pipeline',
      value: `${shortlistedOrBeyond}${
        applications.length ? ` (${Math.round((shortlistedOrBeyond / applications.length) * 100)}%)` : ''
      }`,
    },
    {
      label: 'Interviews (Avg Match)',
      value: `${interviews.length}${avgMatchScore !== null ? ` (${avgMatchScore}/100)` : ''}`,
    },
  ];

  return (
    <>
      <PageHeader
        badge="Company Funnel Metrics"
        badgeVariant="success"
        title="Recruitment Analytics"
        description="Live company job counts, applicant match averages, pipeline stage distribution, and interview activity computed from MongoDB."
        actions={
          companies.length > 1 && (
            <Select
              id="recruiter-analytics-company"
              aria-label="Select company"
              value={selectedId}
              onChange={(e) => {
                setBusy(true);
                setSelectedId(e.target.value);
              }}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )
        }
      />

      {error && <AlertBanner variant="error">{error}</AlertBanner>}

      {busy ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {cards.map((c) => (
              <Card key={c.label}>
                <CardContent className="p-5">
                  <p className="text-xs font-semibold text-dark/65">{c.label}</p>
                  <p className="mt-2 font-display text-2xl font-bold text-dark">{c.value}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          {applications.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="No application pipeline data yet"
              description="Conversion breakdowns will populate as candidates apply to your open jobs."
              actions={
                <Button to="/recruiter/jobs" variant="outline">
                  Manage Jobs
                </Button>
              }
            />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Pipeline Stage Distribution ({applications.length} applications)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {[
                  'applied',
                  'under_review',
                  'shortlisted',
                  'interview_scheduled',
                  'offered',
                  'hired',
                  'rejected',
                  'withdrawn',
                ].map((stage) => {
                  const count = stageCounts[stage] || 0;
                  const pct = applications.length ? Math.round((count / applications.length) * 100) : 0;
                  return (
                    <div key={stage} className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-medium capitalize text-dark">
                          {stage.replace(/_/g, ' ')}
                        </span>
                        <Badge variant="neutral">
                          {count} ({pct}%)
                        </Badge>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-dark/10">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </>
  );
}
