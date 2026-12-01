import { CheckCircle2, Eye, Search, ShieldAlert, Users } from 'lucide-react';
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

export function AdminUsersPage() {
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({ q: '', role: '', accountStatus: '', page: 1 });
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  const [detailsModal, setDetailsModal] = useState(null);
  const [actionModal, setActionModal] = useState(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    adminGovernanceApi
      .listUsers(filters)
      .then((res) => {
        if (!active) return;
        setUsers(res.users || []);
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
    const res = await adminGovernanceApi.listUsers(filters);
    setUsers(res.users || []);
    setPagination(res.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
  };

  const handleInspectUser = async (userId) => {
    setNotice(null);
    try {
      const res = await adminGovernanceApi.getUserDetails(userId);
      setDetailsModal(res);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Inspect failed', text: err.message });
    }
  };

  const handleConfirmAction = async () => {
    if (!actionModal) return;
    if (!reason.trim()) {
      setReasonError('A mandatory reason is required for account suspension or reactivation.');
      return;
    }

    setSubmitting(true);
    setReasonError('');
    try {
      const res = await adminGovernanceApi.updateUserStatus(actionModal.user.id, {
        action: actionModal.action,
        reason: reason.trim(),
      });
      setActionModal(null);
      setReason('');
      setNotice({
        variant: 'success',
        title: `Account ${actionModal.action === 'suspend' ? 'suspended' : 'reactivated'}`,
        text:
          actionModal.action === 'suspend'
            ? `Revoked ${res.revokedSessionsCount} active session(s) and recorded AdminLog/AuditLog.`
            : 'Account reactivated and logged to AdminLogs.',
      });
      await reloadCurrent();
    } catch (err) {
      setNotice({ variant: 'error', title: 'Action failed', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        badge="Account Governance"
        badgeVariant="dark"
        title="User Management"
        description="Search registered users, inspect safe account activity, suspend policy-violating users (revoking active sessions), and reactivate accounts with mandatory audit reasons."
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-4">
          <form
            className="flex gap-2 sm:col-span-2"
            onSubmit={(e) => {
              e.preventDefault();
              setLoading(true);
              setFilters((p) => ({ ...p, q: searchInput.trim(), page: 1 }));
            }}
          >
            <div className="flex-1">
              <Input
                id="admin-user-search"
                icon={Search}
                placeholder="Search name or email..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
            <Button type="submit" size="sm" variant="outline">
              Search
            </Button>
          </form>

          <Select
            id="admin-user-role"
            aria-label="Filter by role"
            value={filters.role}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, role: e.target.value, page: 1 }));
            }}
          >
            <option value="">All Roles</option>
            <option value="candidate">Candidate</option>
            <option value="recruiter">Recruiter</option>
            <option value="admin">Admin</option>
          </Select>

          <Select
            id="admin-user-status"
            aria-label="Filter by status"
            value={filters.accountStatus}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, accountStatus: e.target.value, page: 1 }));
            }}
          >
            <option value="">All Account States</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </Select>
        </CardContent>
      </Card>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : users.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No matching user accounts"
          description="Try broadening your search keyword or role/status filter."
        />
      ) : (
        <div className="space-y-3">
          {users.map((u) => (
            <Card key={u.id}>
              <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-base font-bold text-dark">{u.name}</span>
                    <Badge variant={u.role === 'admin' ? 'dark' : 'primary'}>{u.role}</Badge>
                    <Badge variant={u.accountStatus === 'active' ? 'success' : 'danger'}>
                      {u.accountStatus}
                    </Badge>
                    <Badge variant={u.isEmailVerified ? 'neutral' : 'warning'}>
                      {u.isEmailVerified ? 'Email Verified' : 'Unverified'}
                    </Badge>
                  </div>
                  <p className="text-xs text-dark/70">
                    {u.email} • Joined {new Date(u.createdAt).toLocaleDateString()}
                  </p>
                  {u.accountStatus === 'suspended' && u.suspensionReason && (
                    <p className="text-xs text-red-700">Suspension reason: {u.suspensionReason}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => handleInspectUser(u.id)}>
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Inspect
                  </Button>
                  {u.role !== 'admin' && u.accountStatus === 'active' && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        setReason('');
                        setReasonError('');
                        setActionModal({ action: 'suspend', user: u });
                      }}
                    >
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      Suspend
                    </Button>
                  )}
                  {u.role !== 'admin' && u.accountStatus === 'suspended' && (
                    <Button
                      size="sm"
                      variant="success"
                      onClick={() => {
                        setReason('');
                        setReasonError('');
                        setActionModal({ action: 'reactivate', user: u });
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Reactivate
                    </Button>
                  )}
                </div>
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
        open={Boolean(detailsModal)}
        onClose={() => setDetailsModal(null)}
        title={`User Account — ${detailsModal?.user?.name || ''}`}
        footer={
          <Button variant="outline" onClick={() => setDetailsModal(null)}>
            Close
          </Button>
        }
      >
        {detailsModal && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-dark/10 bg-background/60 p-3 space-y-1">
              <p className="font-semibold text-dark">{detailsModal.user.email}</p>
              <p className="text-dark/70">
                Role: {detailsModal.user.role} • Status: {detailsModal.user.accountStatus} • Active
                Sessions: {detailsModal.activeSessionCount}
              </p>
              {detailsModal.user.lastLoginAt && (
                <p className="text-dark/65">
                  Last login: {new Date(detailsModal.user.lastLoginAt).toLocaleString()}
                </p>
              )}
            </div>

            {detailsModal.candidateSummary && (
              <div className="rounded-xl border border-dark/10 p-3 space-y-1">
                <p className="font-semibold text-dark">Candidate Profile Summary (Safe View)</p>
                <p className="text-dark/75">
                  Headline: {detailsModal.candidateSummary.headline || '—'} • Location:{' '}
                  {detailsModal.candidateSummary.location || '—'} • Completeness:{' '}
                  {detailsModal.candidateSummary.completenessScore}%
                </p>
              </div>
            )}

            {detailsModal.companyMemberships?.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-semibold text-dark">Company Memberships</p>
                {detailsModal.companyMemberships.map((m) => (
                  <div
                    key={`${m.companyId}-${m.role}`}
                    className="flex items-center justify-between rounded-lg border border-dark/10 p-2"
                  >
                    <span>
                      {m.companyName} ({m.role})
                    </span>
                    <Badge variant={m.companyVerificationStatus === 'verified' ? 'success' : 'neutral'}>
                      {m.companyVerificationStatus}
                    </Badge>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <p className="font-semibold text-dark">
                Recent Audit Activity ({detailsModal.recentActivity?.length || 0})
              </p>
              {(detailsModal.recentActivity || []).slice(0, 6).map((act) => (
                <div key={act.id} className="rounded-lg border border-dark/10 p-2">
                  <span className="font-semibold">{act.action}</span> •{' '}
                  {new Date(act.createdAt).toLocaleString()}
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(actionModal)}
        onClose={() => setActionModal(null)}
        title={
          actionModal?.action === 'suspend'
            ? `Suspend ${actionModal?.user?.name}?`
            : `Reactivate ${actionModal?.user?.name}?`
        }
        description={
          actionModal?.action === 'suspend'
            ? 'Suspending revokes all active refresh sessions immediately and blocks login.'
            : 'Reactivating allows the user to sign in again.'
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setActionModal(null)}>
              Cancel
            </Button>
            <Button
              variant={actionModal?.action === 'suspend' ? 'danger' : 'success'}
              loading={submitting}
              onClick={handleConfirmAction}
            >
              Confirm {actionModal?.action === 'suspend' ? 'Suspension' : 'Reactivation'}
            </Button>
          </>
        }
      >
        <Textarea
          id="admin-user-status-reason"
          label="Mandatory Governance Reason"
          required
          rows={3}
          error={reasonError}
          placeholder="Document the policy reason for this account action..."
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setReasonError('');
          }}
        />
      </Modal>
    </>
  );
}
