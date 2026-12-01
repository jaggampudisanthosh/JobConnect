import {
  Briefcase,
  Building2,
  ClipboardList,
  Lock,
  Scale,
  ShieldAlert,
  Users,
} from 'lucide-react';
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
} from '../../../components/ui/index.js';
import { adminAnalyticsApi } from '../../../services/apiClient.js';

export function AdminOverviewPage() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    adminAnalyticsApi
      .getOverview({ days: 30 })
      .then((res) => {
        if (active) setOverview(res.overview);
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
  }, []);

  if (loading) return <LoadingSkeleton rows={5} />;

  const usersTotals = overview?.users?.totals || {};
  const companiesTotals = overview?.companies?.totals || {};
  const companyQueues = overview?.companies?.queues || {};
  const jobsTotals = overview?.jobs?.totals || {};
  const recentAdmin = overview?.governance?.recentAdminActions || [];
  const recentSecurity = overview?.governance?.recentSecurityEvents || [];

  const cards = [
    {
      label: 'Registered Users',
      value: overview ? String(usersTotals.totalUsers ?? 0) : '—',
      icon: Users,
      helper: overview
        ? `${usersTotals.candidates ?? 0} Candidates • ${usersTotals.recruiters ?? 0} Recruiters`
        : 'Unavailable',
    },
    {
      label: 'Pending Verifications',
      value: overview ? String(companyQueues.pendingVerificationRequests ?? 0) : '—',
      icon: Building2,
      helper: overview
        ? `${companiesTotals.verified ?? 0} Verified of ${companiesTotals.totalCompanies ?? 0} Companies`
        : 'Unavailable',
    },
    {
      label: 'Active / Flagged Jobs',
      value: overview ? String(jobsTotals.publishedAndActive ?? 0) : '—',
      icon: Briefcase,
      helper: overview
        ? `${jobsTotals.byStatus?.pending_approval ?? 0} Pending Approval • ${
            (jobsTotals.byStatus?.suspended ?? 0) + (jobsTotals.byStatus?.moderated_removed ?? 0)
          } Moderated`
        : 'Unavailable',
    },
    {
      label: 'Open Appeals Queue',
      value: overview
        ? String((companyQueues.pendingAppeals ?? 0) + (companyQueues.pendingLateAppeals ?? 0))
        : '—',
      icon: Scale,
      helper: overview
        ? `${companyQueues.pendingAppeals ?? 0} Appeals • ${companyQueues.pendingLateAppeals ?? 0} Late Requests`
        : 'Unavailable',
    },
  ];

  return (
    <>
      <PageHeader
        badge="Admin Only"
        badgeVariant="dark"
        title="Admin Overview"
        description="Live MongoDB platform metrics, company governance queues, moderation shortcuts, and recent security telemetry."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button to="/admin/analytics" size="sm">
              Platform Analytics
            </Button>
            <Button to="/admin/verifications" variant="outline" size="sm">
              Verification Queue
            </Button>
            <Button to="/admin/audit-logs" variant="outline" size="sm">
              Audit Logs
            </Button>
          </div>
        }
      />

      {error && (
        <AlertBanner variant="error" title="Could not load overview">
          {error}
        </AlertBanner>
      )}

      <AlertBanner variant="warning" title="Restricted Governance Controls">
        <span className="inline-flex items-center gap-1.5">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Admin accounts are provisioned solely via CLI seeding. All moderation actions, audit
          records, and metrics reflect live database state with sensitive tokens redacted.
        </span>
      </AlertBanner>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label} hover>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-dark/65">{card.label}</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-dark/10 text-dark">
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
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>
                Recent Admin Activity Logs (
                {overview?.governance?.totalAdminLogsCount ?? recentAdmin.length})
              </CardTitle>
              <p className="mt-0.5 text-xs text-dark/60">
                All Platform Audit Logs: {overview?.governance?.totalAuditLogsCount ?? 0}
              </p>
            </div>
            <Button to="/admin/audit-logs" variant="ghost" size="sm">
              All Platform Audit Logs ({overview?.governance?.totalAuditLogsCount ?? 0})
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {recentAdmin.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No admin actions recorded yet"
                description="Verification reviews, user suspensions, job moderations, and appeal decisions will appear here."
                className="py-6"
              />
            ) : (
              recentAdmin.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-dark/10 bg-background/50 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="dark">{log.action}</Badge>
                    <span className="text-dark/55">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1.5 text-dark/80">
                    {log.adminName} • Target: {log.targetType}
                    {log.reason ? ` — "${log.reason}"` : ''}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Recent Security Signals</CardTitle>
            <Button to="/admin/security" variant="ghost" size="sm">
              Monitor
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {recentSecurity.length === 0 ? (
              <EmptyState
                icon={ShieldAlert}
                title="No security events recorded"
                description="Token reuse detections, failed logins, rate-limit events, and account actions appear here."
                className="py-6"
              />
            ) : (
              recentSecurity.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl border border-dark/10 bg-background/50 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          ['high', 'critical'].includes(ev.severity)
                            ? 'danger'
                            : ev.severity === 'medium'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {ev.eventType} ({ev.severity})
                      </Badge>
                      {ev.resolved && <Badge variant="success">Resolved</Badge>}
                    </div>
                    <span className="text-dark/55">
                      {new Date(ev.createdAt).toLocaleString()}
                    </span>
                  </div>
                  {ev.route && <p className="mt-1 text-dark/65">Route: {ev.route}</p>}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
