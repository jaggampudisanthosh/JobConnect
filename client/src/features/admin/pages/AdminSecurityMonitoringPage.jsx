import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '../../../components/ui/index.js';
import { adminGovernanceApi } from '../../../services/apiClient.js';
import { AdminPagination } from '../components/AdminPagination.jsx';

export function AdminSecurityMonitoringPage() {
  const [filters, setFilters] = useState({
    eventType: '',
    severity: '',
    resolved: '',
    from: '',
    to: '',
    page: 1,
  });
  const [events, setEvents] = useState([]);
  const [summary, setSummary] = useState({
    totalEvents: 0,
    unresolvedCount: 0,
    byType: {},
    bySeverity: {},
  });
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  const [resolveTarget, setResolveTarget] = useState(null);
  const [resolveNote, setResolveNote] = useState('');
  const [resolving, setResolving] = useState(false);

  useEffect(() => {
    let active = true;
    adminGovernanceApi
      .listSecurityEvents(filters)
      .then((res) => {
        if (!active) return;
        setEvents(res.events || []);
        setSummary(
          res.summary || { totalEvents: 0, unresolvedCount: 0, byType: {}, bySeverity: {} },
        );
        setPagination(res.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
      })
      .catch((err) => {
        if (active) setNotice({ variant: 'error', title: 'Load failed', text: err.message });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters]);

  const reloadCurrent = async () => {
    const res = await adminGovernanceApi.listSecurityEvents(filters);
    setEvents(res.events || []);
    setSummary(res.summary || { totalEvents: 0, unresolvedCount: 0, byType: {}, bySeverity: {} });
    setPagination(res.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
  };

  const handleResolve = async () => {
    if (!resolveTarget) return;
    setResolving(true);
    try {
      await adminGovernanceApi.resolveSecurityEvent(resolveTarget.id, {
        note: resolveNote.trim(),
      });
      setResolveTarget(null);
      setResolveNote('');
      setNotice({
        variant: 'success',
        title: 'Security event resolved',
        text: 'Resolution logged to AdminLogs & AuditLogs.',
      });
      await reloadCurrent();
    } catch (err) {
      setNotice({ variant: 'error', title: 'Resolve failed', text: err.message });
    } finally {
      setResolving(false);
    }
  };

  const metricCards = [
    {
      label: 'Refresh Token Reuse Detections',
      value: summary.byType?.refresh_token_reuse ?? 0,
      detail: 'Token family revocations triggered',
    },
    {
      label: 'Rate Limit Triggers',
      value: summary.byType?.rate_limit_exceeded ?? 0,
      detail: 'API threshold enforcement events',
    },
    {
      label: 'Unauthorized Resume / Unresolved',
      value: `${summary.byType?.unauthorized_resume_access ?? 0} / ${summary.unresolvedCount ?? 0}`,
      detail: 'Access denials / Total unresolved signals',
    },
  ];

  return (
    <>
      <PageHeader
        badge="Security Operations"
        badgeVariant="dark"
        title="Security Monitoring"
        description="Inspect authentication anomalies, token reuse families, failed login bursts, session revocations, and protected resource access denials."
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {metricCards.map((item) => (
          <Card key={item.label}>
            <CardContent className="p-5">
              <p className="text-xs font-semibold text-dark/65">{item.label}</p>
              <p className="mt-2 font-display text-2xl font-bold text-dark">{item.value}</p>
              <p className="mt-1 text-xs text-dark/55">{item.detail}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <Select
            id="sec-event-type"
            aria-label="Event Type"
            value={filters.eventType}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, eventType: e.target.value, page: 1 }));
            }}
          >
            <option value="">All Event Types</option>
            <option value="refresh_token_reuse">Refresh Token Reuse</option>
            <option value="login_failed">Failed Login</option>
            <option value="session_revoked">Session Revoked</option>
            <option value="password_reset">Password Reset</option>
            <option value="account_suspended">Account Suspended</option>
            <option value="account_reactivated">Account Reactivated</option>
            <option value="suspended_login_attempt">Suspended Login Attempt</option>
            <option value="unauthorized_resume_access">Unauthorized Resume Access</option>
            <option value="csrf_failure">CSRF Failure</option>
            <option value="rate_limit_exceeded">Rate Limit Exceeded</option>
            <option value="account_lockout">Account Lockout</option>
            <option value="admin_seed_execution">Admin Seed Execution</option>
          </Select>

          <Select
            id="sec-severity"
            aria-label="Severity"
            value={filters.severity}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, severity: e.target.value, page: 1 }));
            }}
          >
            <option value="">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </Select>

          <Select
            id="sec-resolved"
            aria-label="Resolution Status"
            value={filters.resolved}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, resolved: e.target.value, page: 1 }));
            }}
          >
            <option value="">All States</option>
            <option value="false">Unresolved Only</option>
            <option value="true">Resolved Only</option>
          </Select>

          <Input
            id="sec-from"
            type="date"
            aria-label="From date"
            value={filters.from}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, from: e.target.value, page: 1 }));
            }}
          />

          <Input
            id="sec-to"
            type="date"
            aria-label="To date"
            value={filters.to}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, to: e.target.value, page: 1 }));
            }}
          />
        </CardContent>
      </Card>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : events.length === 0 ? (
        <EmptyState
          icon={ShieldAlert}
          title="No matching security events"
          description="Security telemetry events matching the active filters will appear here."
        />
      ) : (
        <div className="space-y-3">
          {events.map((ev) => (
            <Card key={ev.id}>
              <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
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
                    <Badge variant={ev.resolved ? 'success' : 'warning'}>
                      {ev.resolved ? 'Resolved' : 'Open'}
                    </Badge>
                  </div>
                  <p className="text-dark/80">
                    {ev.userEmail ? `User: ${ev.userEmail} (${ev.userRole}) • ` : ''}
                    {ev.route ? `Route: ${ev.route} • ` : ''}
                    IP: {ev.ipAddress || 'unknown'}
                  </p>
                  {Object.keys(ev.details || {}).length > 0 && (
                    <p className="text-dark/65">Details: {JSON.stringify(ev.details)}</p>
                  )}
                  <p className="text-dark/55">{new Date(ev.createdAt).toLocaleString()}</p>
                </div>

                {!ev.resolved && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setResolveNote('');
                      setResolveTarget(ev);
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Mark Resolved
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}

          <AdminPagination
            pagination={pagination}
            onPageChange={(page) => {
              setLoading(true);
              setFilters((p) => ({ ...p, page }));
            }}
          />
        </div>
      )}

      <Modal
        open={Boolean(resolveTarget)}
        onClose={() => setResolveTarget(null)}
        title={`Resolve Security Signal — ${resolveTarget?.eventType || ''}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setResolveTarget(null)}>
              Cancel
            </Button>
            <Button loading={resolving} onClick={handleResolve}>
              Confirm Resolution
            </Button>
          </>
        }
      >
        <Textarea
          id="sec-resolve-note"
          label="Resolution Note (Optional)"
          rows={3}
          placeholder="Describe investigation outcome or mitigation taken..."
          value={resolveNote}
          onChange={(e) => setResolveNote(e.target.value)}
        />
      </Modal>
    </>
  );
}
