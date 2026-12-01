import { CheckCircle2, ClockAlert, XCircle } from 'lucide-react';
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
  Textarea,
} from '../../../components/ui/index.js';
import { adminGovernanceApi } from '../../../services/apiClient.js';
import { AdminPagination } from '../components/AdminPagination.jsx';

const TABS = [
  { label: 'All', value: '' },
  { label: 'Pending', value: 'pending' },
  { label: 'Approved', value: 'approved' },
  { label: 'Denied', value: 'denied' },
];

export function AdminLateAppealsPage() {
  const [statusFilter, setStatusFilter] = useState('pending');
  const [page, setPage] = useState(1);
  const [requests, setRequests] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  const [decisionModal, setDecisionModal] = useState(null);
  const [grantDays, setGrantDays] = useState('7');
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    adminGovernanceApi
      .listLateAppeals({ status: statusFilter, page })
      .then((res) => {
        if (!active) return;
        setRequests(res.requests || []);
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
  }, [statusFilter, page]);

  const reloadCurrent = async () => {
    const res = await adminGovernanceApi.listLateAppeals({ status: statusFilter, page });
    setRequests(res.requests || []);
    setPagination(res.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
  };

  const handleConfirm = async () => {
    if (!decisionModal) return;
    if (decisionModal.decision === 'denied' && !reason.trim()) {
      setReasonError('A mandatory reason is required when denying a late-appeal request.');
      return;
    }

    setSubmitting(true);
    setReasonError('');
    try {
      await adminGovernanceApi.reviewLateAppeal(decisionModal.req.id, {
        decision: decisionModal.decision,
        reason: reason.trim(),
        grantWindowDays: Number(grantDays) || 7,
      });
      setDecisionModal(null);
      setReason('');
      setNotice({
        variant: 'success',
        title: `Late-appeal permission ${decisionModal.decision}`,
        text: 'Decision persisted and logged to AdminLogs & AuditLogs.',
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
        badge="Exception Review"
        badgeVariant="dark"
        title="Late Appeal Permission Requests"
        description="Evaluate employer requests to submit a verification appeal after the standard appeal deadline expired."
        actions={
          <Button to="/admin/appeals" variant="outline" size="sm">
            Back to Company Appeals
          </Button>
        }
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      <Card>
        <CardContent className="flex flex-wrap gap-2 p-4">
          {TABS.map((tab) => (
            <Button
              key={tab.label}
              size="sm"
              variant={statusFilter === tab.value ? 'primary' : 'outline'}
              onClick={() => {
                setLoading(true);
                setStatusFilter(tab.value);
                setPage(1);
              }}
            >
              {tab.label}
            </Button>
          ))}
        </CardContent>
      </Card>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : requests.length === 0 ? (
        <EmptyState
          icon={ClockAlert}
          title="No late-appeal permission requests"
          description="Requests from employers seeking late-appeal exceptions will appear here."
        />
      ) : (
        <div className="space-y-4">
          {requests.map((req) => (
            <Card key={req.id}>
              <CardContent className="space-y-2.5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-dark">
                        {req.companyName || 'Employer'}
                      </h2>
                      <Badge
                        variant={
                          req.status === 'approved'
                            ? 'success'
                            : req.status === 'denied'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {req.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-dark/65">
                      Requested {new Date(req.createdAt).toLocaleString()} • Original decision{' '}
                      {new Date(req.originalDecisionAt).toLocaleDateString()}
                    </p>
                  </div>

                  {req.status === 'pending' && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="success"
                        onClick={() => {
                          setGrantDays('7');
                          setReason('');
                          setReasonError('');
                          setDecisionModal({ req, decision: 'approved' });
                        }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Grant Permission
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          setReason('');
                          setReasonError('');
                          setDecisionModal({ req, decision: 'denied' });
                        }}
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Deny
                      </Button>
                    </div>
                  )}
                </div>

                <p className="text-sm text-dark/80">
                  <strong>Reason for delay:</strong> {req.reasonForDelay}
                </p>

                {req.grantedUntil && (
                  <p className="text-xs font-semibold text-success">
                    Late appeal window open until {new Date(req.grantedUntil).toLocaleString()}
                  </p>
                )}
                {req.reviewNote && (
                  <p className="text-xs text-dark/70">Admin Note: {req.reviewNote}</p>
                )}
              </CardContent>
            </Card>
          ))}

          <AdminPagination
            pagination={pagination}
            onPageChange={(nextPage) => {
              setLoading(true);
              setPage(nextPage);
            }}
          />
        </div>
      )}

      <Modal
        open={Boolean(decisionModal)}
        onClose={() => setDecisionModal(null)}
        title={
          decisionModal?.decision === 'approved'
            ? `Grant Late-Appeal Window — ${decisionModal?.req?.companyName || ''}`
            : `Deny Late-Appeal Request — ${decisionModal?.req?.companyName || ''}`
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setDecisionModal(null)}>
              Cancel
            </Button>
            <Button
              variant={decisionModal?.decision === 'denied' ? 'danger' : 'success'}
              loading={submitting}
              onClick={handleConfirm}
            >
              Confirm Decision
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {decisionModal?.decision === 'approved' && (
            <Input
              id="late-appeal-days"
              type="number"
              min="1"
              max="30"
              label="Grant Window Duration (Days, 1–30)"
              value={grantDays}
              onChange={(e) => setGrantDays(e.target.value)}
            />
          )}
          <Textarea
            id="late-appeal-note"
            label={
              decisionModal?.decision === 'denied'
                ? 'Mandatory Denial Reason'
                : 'Approval Note (Optional)'
            }
            required={decisionModal?.decision === 'denied'}
            rows={3}
            error={reasonError}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setReasonError('');
            }}
          />
        </div>
      </Modal>
    </>
  );
}
