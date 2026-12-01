import { ChevronLeft, ChevronRight, Eye, Send, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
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
import { candidateApplicationsApi } from '../../../services/apiClient.js';
import { APP_STATUS_BADGES } from '../../applications/constants.js';

export function CandidateApplicationsPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [applications, setApplications] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  const [withdrawModal, setWithdrawModal] = useState(null);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  const reload = useCallback(async (targetStatus, targetPage) => {
    setLoading(true);
    try {
      const res = await candidateApplicationsApi.listMine({
        status: targetStatus,
        page: targetPage,
      });
      setApplications(res.applications || []);
      setPagination(res.pagination || { page: 1, limit: 12, total: 0, totalPages: 1 });
    } catch (err) {
      setNotice({ variant: 'error', title: 'Failed to load applications', text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    candidateApplicationsApi
      .listMine({ status: statusFilter, page })
      .then((res) => {
        if (!active) return;
        setApplications(res.applications || []);
        setPagination(res.pagination || { page: 1, limit: 12, total: 0, totalPages: 1 });
      })
      .catch((err) => {
        if (active) {
          setNotice({ variant: 'error', title: 'Failed to load applications', text: err.message });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, statusFilter]);

  const handleConfirmWithdraw = async () => {
    if (!withdrawModal) return;
    setWithdrawing(true);
    setNotice(null);
    try {
      await candidateApplicationsApi.withdraw(withdrawModal.id, withdrawReason.trim());
      setWithdrawModal(null);
      setWithdrawReason('');
      setNotice({
        variant: 'success',
        title: 'Application withdrawn',
        text: 'Your historical record is preserved. You may reapply if the job remains open.',
      });
      await reload(statusFilter, page);
    } catch (err) {
      setWithdrawModal(null);
      setNotice({ variant: 'error', title: 'Withdrawal failed', text: err.message });
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <>
      <PageHeader
        badge="Application Tracking"
        title="My Applications"
        description="Track submitted applications, eligibility results, match snapshots, and chronological status timelines."
        actions={
          <Button to="/jobs" size="sm">
            Find Jobs
          </Button>
        }
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="w-full sm:w-64">
            <Select
              id="cand-app-status-filter"
              aria-label="Filter applications by status"
              value={statusFilter}
              onChange={(e) => {
                setLoading(true);
                setPage(1);
                setStatusFilter(e.target.value);
              }}
            >
              <option value="">All Application Statuses</option>
              <option value="applied">Applied</option>
              <option value="under_review">Under Review</option>
              <option value="shortlisted">Shortlisted</option>
              <option value="interview_scheduled">Interview Scheduled</option>
              <option value="offered">Offered</option>
              <option value="hired">Hired</option>
              <option value="rejected">Rejected</option>
              <option value="withdrawn">Withdrawn</option>
            </Select>
          </div>
          <span className="text-xs text-dark/65">Total: {pagination.total}</span>
        </CardContent>
      </Card>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : applications.length === 0 ? (
        <EmptyState
          icon={Send}
          title="No applications found"
          description="Apply to open roles from verified companies to track status timelines and eligibility breakdowns here."
          actions={<Button to="/jobs">Explore Verified Jobs</Button>}
        />
      ) : (
        <div className="space-y-4">
          {applications.map((app) => {
            const statusMeta = APP_STATUS_BADGES[app.status] || APP_STATUS_BADGES.applied;
            const canWithdraw =
              app.isActive && !['hired', 'rejected', 'withdrawn'].includes(app.status);

            return (
              <Card key={app.id}>
                <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-dark">
                        {app.jobSnapshot?.title || 'Job Application'}
                      </h2>
                      <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                      <Badge variant={app.eligibilitySnapshot?.isEligible ? 'success' : 'warning'}>
                        {app.eligibilitySnapshot?.isEligible ? 'Eligible' : 'Eligibility Warning'}
                      </Badge>
                    </div>
                    <p className="text-xs text-dark/70">
                      {app.jobSnapshot?.companyName} • Applied{' '}
                      {new Date(app.createdAt).toLocaleDateString()} • Match Score:{' '}
                      <strong>{app.matchingSnapshot?.totalScore ?? 0}/100</strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button to={`/candidate/applications/${app.id}`} size="sm" variant="outline">
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      Details
                    </Button>
                    {canWithdraw && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          setWithdrawReason('');
                          setWithdrawModal(app);
                        }}
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        Withdraw
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => p - 1);
                }}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </Button>
              <span className="text-xs font-semibold text-dark/70">
                Page {pagination.page} / {pagination.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pagination.totalPages}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => p + 1);
                }}
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      )}

      <Modal
        open={Boolean(withdrawModal)}
        onClose={() => setWithdrawModal(null)}
        title={`Withdraw application for "${withdrawModal?.jobSnapshot?.title}"?`}
        description="Withdrawing marks this application inactive while preserving your history. You can reapply only if the job stays open."
        footer={
          <>
            <Button variant="outline" onClick={() => setWithdrawModal(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={withdrawing} onClick={handleConfirmWithdraw}>
              Confirm Withdrawal
            </Button>
          </>
        }
      >
        <Input
          id="withdraw-reason"
          label="Reason (Optional)"
          placeholder="e.g. Accepted another offer"
          value={withdrawReason}
          onChange={(e) => setWithdrawReason(e.target.value)}
        />
      </Modal>
    </>
  );
}
