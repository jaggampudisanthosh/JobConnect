import { ClipboardList, Eye, Search } from 'lucide-react';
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
} from '../../../components/ui/index.js';
import { adminGovernanceApi } from '../../../services/apiClient.js';
import { AdminPagination } from '../components/AdminPagination.jsx';

export function AdminAuditLogsPage() {
  const [searchText, setSearchText] = useState('');
  const [filters, setFilters] = useState({
    source: 'all',
    resourceType: '',
    q: '',
    from: '',
    to: '',
    page: 1,
  });
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [inspectedLog, setInspectedLog] = useState(null);

  useEffect(() => {
    let active = true;
    adminGovernanceApi
      .listAuditLogs(filters)
      .then((res) => {
        if (!active) return;
        setLogs(res.logs || []);
        setPagination(res.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
        setError('');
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
  }, [filters]);

  return (
    <>
      <PageHeader
        badge="Immutable Audit Trail"
        badgeVariant="dark"
        title="Admin & Platform Audit Logs"
        description="Chronological, append-only audit history across Admin actions, company verification, moderation, interviews, and user access. Sensitive tokens and passwords are strictly redacted."
      />

      {error && (
        <AlertBanner variant="error" title="Could not load audit logs">
          {error}
        </AlertBanner>
      )}

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
          <form
            className="flex gap-2 lg:col-span-2"
            onSubmit={(e) => {
              e.preventDefault();
              setLoading(true);
              setFilters((p) => ({ ...p, q: searchText.trim(), page: 1 }));
            }}
          >
            <div className="flex-1">
              <Input
                id="audit-search"
                icon={Search}
                placeholder="Search action, actor, reason..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>
            <Button type="submit" size="sm" variant="outline">
              Filter
            </Button>
          </form>

          <Select
            id="audit-source"
            aria-label="Log source"
            value={filters.source}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, source: e.target.value, page: 1 }));
            }}
          >
            <option value="all">All Logs</option>
            <option value="admin_log">Admin Logs Only</option>
            <option value="audit_log">System Audit Logs Only</option>
          </Select>

          <Select
            id="audit-resource"
            aria-label="Entity type"
            value={filters.resourceType}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, resourceType: e.target.value, page: 1 }));
            }}
          >
            <option value="">All Entities</option>
            <option value="User">User</option>
            <option value="Company">Company</option>
            <option value="CompanyAppeal">Company Appeal</option>
            <option value="LateAppealPermissionRequest">Late Appeal Request</option>
            <option value="Job">Job</option>
            <option value="Application">Application</option>
            <option value="Interview">Interview</option>
            <option value="SecurityEvent">Security Event</option>
          </Select>

          <Input
            id="audit-from"
            type="date"
            aria-label="From date"
            value={filters.from}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, from: e.target.value, page: 1 }));
            }}
          />

          <Input
            id="audit-to"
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
        <LoadingSkeleton rows={5} />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No matching audit records"
          description="Immutable audit records will appear here as users and administrators perform governed operations."
        />
      ) : (
        <div className="space-y-3">
          {logs.map((entry) => (
            <Card key={`${entry.source}-${entry.id}`}>
              <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={entry.source === 'admin_log' ? 'dark' : 'primary'}>
                      {entry.action}
                    </Badge>
                    <Badge variant="neutral">{entry.resourceType}</Badge>
                    <Badge variant={entry.outcome === 'success' ? 'success' : 'danger'}>
                      {entry.outcome}
                    </Badge>
                  </div>
                  <p className="font-medium text-dark">
                    Actor: {entry.actorName} ({entry.actorRole})
                    {entry.actorEmail ? ` • ${entry.actorEmail}` : ''}
                  </p>
                  {entry.reason && <p className="text-dark/75">Reason: {entry.reason}</p>}
                  <p className="text-dark/55">
                    {new Date(entry.createdAt).toLocaleString()}
                    {entry.ipAddress ? ` • IP: ${entry.ipAddress}` : ''}
                  </p>
                </div>

                <Button size="sm" variant="outline" onClick={() => setInspectedLog(entry)}>
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Details
                </Button>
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
        open={Boolean(inspectedLog)}
        onClose={() => setInspectedLog(null)}
        title={`Audit Entry — ${inspectedLog?.action || ''}`}
        footer={
          <Button variant="outline" onClick={() => setInspectedLog(null)}>
            Close
          </Button>
        }
      >
        {inspectedLog && (
          <div className="space-y-3 text-xs">
            <p className="text-dark/75">
              Source: <strong>{inspectedLog.source}</strong> • Entity:{' '}
              <strong>{inspectedLog.resourceType}</strong> ({inspectedLog.resourceId || '—'})
            </p>
            {inspectedLog.previousState && (
              <div>
                <p className="mb-1 font-semibold text-dark">Previous State</p>
                <pre className="overflow-x-auto rounded-lg bg-background p-2.5 text-[11px]">
                  {JSON.stringify(inspectedLog.previousState, null, 2)}
                </pre>
              </div>
            )}
            {inspectedLog.newState && (
              <div>
                <p className="mb-1 font-semibold text-dark">New State</p>
                <pre className="overflow-x-auto rounded-lg bg-background p-2.5 text-[11px]">
                  {JSON.stringify(inspectedLog.newState, null, 2)}
                </pre>
              </div>
            )}
            <div>
              <p className="mb-1 font-semibold text-dark">Sanitized Metadata</p>
              <pre className="overflow-x-auto rounded-lg bg-background p-2.5 text-[11px]">
                {JSON.stringify(inspectedLog.metadata || {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
