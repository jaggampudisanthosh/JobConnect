import { BarChart3, CalendarRange } from 'lucide-react';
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
  Input,
  LoadingSkeleton,
  PageHeader,
} from '../../../components/ui/index.js';
import { adminAnalyticsApi } from '../../../services/apiClient.js';
import { AdminTrendChart } from '../components/AdminTrendChart.jsx';

const formatDeltaNote = (comparison) => {
  if (!comparison) return 'Comparison unavailable';
  if (!comparison.comparisonAvailable) {
    return comparison.unavailableReason || 'No prior period data';
  }
  const sign = comparison.delta > 0 ? '+' : '';
  const pct =
    comparison.percentChange !== null ? ` (${sign}${comparison.percentChange}%)` : '';
  return `${sign}${comparison.delta}${pct} vs prior period (${comparison.previousCount})`;
};

function BreakdownCard({ title, items = [], total = 0 }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {total === 0 ? (
          <p className="text-xs text-dark/60">No records exist in database yet (count: 0).</p>
        ) : (
          items.map((item) => {
            const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
            return (
              <div key={item.label} className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium capitalize text-dark/80">{item.label}</span>
                  <span className="font-semibold text-dark">
                    {item.value} ({pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-dark/10">
                  <div
                    className={`h-full rounded-full ${item.color || 'bg-primary'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

export function AdminPlatformAnalyticsPage() {
  const [daysPreset, setDaysPreset] = useState('30');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [appliedQuery, setAppliedQuery] = useState({ days: '30' });

  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    adminAnalyticsApi
      .getOverview(appliedQuery)
      .then((res) => {
        if (active) {
          setOverview(res.overview);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [appliedQuery]);

  const applyPreset = (days) => {
    setLoading(true);
    setDaysPreset(days);
    setCustomFrom('');
    setCustomTo('');
    setAppliedQuery({ days });
  };

  const applyCustomRange = (e) => {
    e.preventDefault();
    if (!customFrom || !customTo) return;
    setLoading(true);
    setDaysPreset('custom');
    setAppliedQuery({ from: customFrom, to: customTo });
  };

  if (loading) return <LoadingSkeleton rows={5} />;

  const u = overview?.users;
  const c = overview?.companies;
  const j = overview?.jobs;
  const a = overview?.applications;
  const iv = overview?.interviews;
  const trends = overview?.trends || {};

  const kpiCards = [
    {
      label: 'Candidates & Recruiters',
      value: (u?.totals?.candidates ?? 0) + (u?.totals?.recruiters ?? 0),
      sub: `${u?.totals?.candidates ?? 0} Candidates • ${u?.totals?.recruiters ?? 0} Recruiters`,
      delta: `${u?.inRange?.totalRegistrations ?? 0} registered in range — ${formatDeltaNote(u?.comparison)}`,
    },
    {
      label: 'Companies & Verification',
      value: c?.totals?.totalCompanies ?? 0,
      sub: `${c?.totals?.verified ?? 0} Verified • ${c?.totals?.pending ?? 0} Pending • ${c?.totals?.suspended ?? 0} Suspended`,
      delta: `${c?.inRange?.verificationDecisions ?? 0} decisions in range — ${formatDeltaNote(c?.comparison)}`,
    },
    {
      label: 'Jobs (Published & Active)',
      value: j?.totals?.publishedAndActive ?? 0,
      sub: `${j?.totals?.totalJobs ?? 0} Total Jobs • ${j?.totals?.byStatus?.pending_approval ?? 0} Pending Approval`,
      delta: `${j?.inRange?.publishedJobs ?? 0} published in range — ${formatDeltaNote(j?.comparison)}`,
    },
    {
      label: 'Applications & Interviews',
      value: a?.totals?.totalApplications ?? 0,
      sub: `${iv?.totals?.totalInterviews ?? 0} Interviews (${iv?.totals?.scheduled ?? 0} Scheduled, ${iv?.totals?.completed ?? 0} Completed)`,
      delta: `${a?.inRange?.applicationsSubmitted ?? 0} applied in range — ${formatDeltaNote(a?.comparison)}`,
    },
  ];

  return (
    <>
      <PageHeader
        badge="MongoDB Aggregations"
        badgeVariant="dark"
        title="Platform Analytics"
        description={
          overview?.dateRange
            ? `Aggregate platform metrics computed directly from MongoDB records (${overview.dateRange.from} to ${overview.dateRange.to}).`
            : 'Aggregate platform metrics computed directly from MongoDB records.'
        }
      />

      {error && (
        <AlertBanner variant="error" title="Analytics query failed">
          {error}
        </AlertBanner>
      )}

      <Card>
        <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-dark/70">
              <CalendarRange className="h-4 w-4 text-primary" aria-hidden="true" />
              Range:
            </span>
            {['7', '30', '90'].map((d) => (
              <Button
                key={d}
                size="sm"
                variant={daysPreset === d ? 'primary' : 'outline'}
                onClick={() => applyPreset(d)}
              >
                Last {d} Days
              </Button>
            ))}
          </div>

          <form onSubmit={applyCustomRange} className="flex flex-wrap items-end gap-2">
            <Input
              id="analytics-from"
              type="date"
              label="From"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
            />
            <Input
              id="analytics-to"
              type="date"
              label="To"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
            />
            <Button type="submit" size="sm" variant="outline" disabled={!customFrom || !customTo}>
              Apply Range
            </Button>
          </form>
        </CardContent>
      </Card>

      {!overview?.hasData ? (
        <EmptyState
          icon={BarChart3}
          title="Database currently holds zero platform records"
          description="All counts are authentically 0 because no users, companies, jobs, or applications have been persisted in the active database yet."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {kpiCards.map((card) => (
              <Card key={card.label}>
                <CardContent className="space-y-1.5 p-5">
                  <p className="text-xs font-semibold text-dark/65">{card.label}</p>
                  <p className="font-display text-3xl font-bold text-dark">{card.value}</p>
                  <p className="text-xs text-dark/75">{card.sub}</p>
                  <p className="pt-1 text-[11px] text-dark/60">{card.delta}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <AdminTrendChart
              title="User Registration Trend"
              subtitle="Daily candidate + recruiter signups"
              series={trends.userRegistrations || []}
              valueKey="total"
              barColorClass="bg-primary"
            />
            <AdminTrendChart
              title="Job Publication Trend"
              subtitle="Daily approved job publications"
              series={trends.jobPublications || []}
              valueKey="count"
              barColorClass="bg-success"
            />
            <AdminTrendChart
              title="Application Submission Trend"
              subtitle="Daily candidate applications submitted"
              series={trends.applications || []}
              valueKey="count"
              barColorClass="bg-primary"
            />
            <AdminTrendChart
              title="Company Verification Decisions"
              subtitle="Daily employer verification reviews"
              series={trends.companyVerifications || []}
              valueKey="count"
              barColorClass="bg-dark"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <BreakdownCard
              title="Companies by Verification"
              total={c?.totals?.totalCompanies ?? 0}
              items={[
                { label: 'Verified', value: c?.totals?.verified ?? 0, color: 'bg-success' },
                { label: 'Pending', value: c?.totals?.pending ?? 0, color: 'bg-amber-500' },
                { label: 'Under Review', value: c?.totals?.underReview ?? 0, color: 'bg-primary' },
                { label: 'Rejected', value: c?.totals?.rejected ?? 0, color: 'bg-red-500' },
                { label: 'Suspended', value: c?.totals?.suspended ?? 0, color: 'bg-dark' },
              ]}
            />
            <BreakdownCard
              title="Jobs by Status"
              total={j?.totals?.totalJobs ?? 0}
              items={Object.entries(j?.totals?.byStatus || {}).map(([k, v]) => ({
                label: k.replace(/_/g, ' '),
                value: v,
                color: k === 'open' ? 'bg-success' : k === 'suspended' ? 'bg-red-500' : 'bg-primary',
              }))}
            />
            <BreakdownCard
              title="Applications by Stage"
              total={a?.totals?.totalApplications ?? 0}
              items={Object.entries(a?.totals?.byStatus || {}).map(([k, v]) => ({
                label: k.replace(/_/g, ' '),
                value: v,
                color: k === 'hired' ? 'bg-success' : k === 'rejected' ? 'bg-red-500' : 'bg-primary',
              }))}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Interview Operations Summary</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3 text-xs">
              <Badge variant="primary">Total: {iv?.totals?.totalInterviews ?? 0}</Badge>
              <Badge variant="neutral">Scheduled: {iv?.totals?.scheduled ?? 0}</Badge>
              <Badge variant="success">Completed: {iv?.totals?.completed ?? 0}</Badge>
              <Badge variant="danger">Cancelled: {iv?.totals?.cancelled ?? 0}</Badge>
              <Badge variant="neutral">Online: {iv?.totals?.online ?? 0}</Badge>
              <Badge variant="neutral">In-Person: {iv?.totals?.inPerson ?? 0}</Badge>
              <Badge variant="neutral">
                Feedback Records (Aggregate Count Only): {iv?.totals?.feedbackSubmissionsCount ?? 0}
              </Badge>
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}
