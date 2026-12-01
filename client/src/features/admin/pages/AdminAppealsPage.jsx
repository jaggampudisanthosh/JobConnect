import { CheckCircle2, ClockAlert, Download, Scale, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Textarea,
} from '../../../components/ui/index.js';
import { adminGovernanceApi, downloadAuthorizedAsset } from '../../../services/apiClient.js';
import { AdminPagination } from '../components/AdminPagination.jsx';

const TABS = [
  { label: 'All', value: '' },
  { label: 'Pending', value: 'pending' },
  { label: 'Under Review', value: 'under_review' },
  { label: 'Approved', value: 'approved' },
  { label: 'Rejected', value: 'rejected' },
];

export function AdminAppealsPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [appeals, setAppeals] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  const [reviewModal, setReviewModal] = useState(null);
  const [reasonText, setReasonText] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    adminGovernanceApi
      .listAppeals({ status: statusFilter, page })
      .then((res) => {
        if (!active) return;
        setAppeals(res.appeals || []);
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
    const res = await adminGovernanceApi.listAppeals({ status: statusFilter, page });
    setAppeals(res.appeals || []);
    setPagination(res.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
  };

  const handleConfirmDecision = async () => {
    if (!reviewModal) return;
    if (reviewModal.decision === 'rejected' && !reasonText.trim()) {
      setReasonError('A mandatory reason must be recorded when rejecting an appeal.');
      return;
    }

    setSubmitting(true);
    setReasonError('');
    try {
      await adminGovernanceApi.reviewAppeal(reviewModal.appeal.id, {
        decision: reviewModal.decision,
        reason: reasonText.trim(),
      });
      setReviewModal(null);
      setReasonText('');
      setNotice({
        variant: 'success',
        title: 'Appeal decision recorded',
        text: 'Decision persisted, employer notified, and logged to AdminLogs & AuditLogs.',
      });
      await reloadCurrent();
    } catch (err) {
      setNotice({ variant: 'error', title: 'Decision failed', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        badge="Dispute Review"
        badgeVariant="dark"
        title="Company Appeals"
        description="Evaluate rejection and suspension appeals with supporting evidence, approve legitimate reinstatements, or reject with mandatory audit reasons."
        actions={
          <Button to="/admin/late-appeals" variant="outline" size="sm">
            <ClockAlert className="h-4 w-4" aria-hidden="true" />
            Late Appeal Requests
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
      ) : appeals.length === 0 ? (
        <EmptyState
          icon={Scale}
          title="No company appeals found"
          description="Appeals from rejected or suspended companies will appear here for Admin review."
        />
      ) : (
        <div className="space-y-4">
          {appeals.map((appeal) => (
            <Card key={appeal.id}>
              <CardContent className="space-y-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-dark">
                        {appeal.companyName || 'Employer'}
                      </h2>
                      <Badge
                        variant={
                          appeal.status === 'approved'
                            ? 'success'
                            : appeal.status === 'rejected'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {appeal.status}
                      </Badge>
                      <Badge variant="neutral">{appeal.appealType.replace('_', ' ')}</Badge>
                      {appeal.isLateAppeal && <Badge variant="warning">Late Appeal</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-dark/60">
                      Submitted {new Date(appeal.createdAt).toLocaleString()}
                    </p>
                  </div>

                  {['pending', 'under_review'].includes(appeal.status) && (
                    <div className="flex flex-wrap gap-2">
                      {appeal.status === 'pending' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setReasonText('');
                            setReasonError('');
                            setReviewModal({ appeal, decision: 'under_review' });
                          }}
                        >
                          Mark Under Review
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="success"
                        onClick={() => {
                          setReasonText('');
                          setReasonError('');
                          setReviewModal({ appeal, decision: 'approved' });
                        }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Approve Appeal
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          setReasonText('');
                          setReasonError('');
                          setReviewModal({ appeal, decision: 'rejected' });
                        }}
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Reject Appeal
                      </Button>
                    </div>
                  )}
                </div>

                <p className="whitespace-pre-line text-sm text-dark/80">{appeal.reason}</p>

                {appeal.decisionNotes && (
                  <p className="text-xs text-dark/70">
                    <strong>Admin Decision Notes:</strong> {appeal.decisionNotes}
                  </p>
                )}

                {appeal.supportingDocuments?.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {appeal.supportingDocuments.map((doc, idx) => (
                      <Button
                        key={`${doc.assetId || idx}`}
                        size="sm"
                        variant="outline"
                        disabled={!doc.adminDownloadPath}
                        onClick={() =>
                          downloadAuthorizedAsset(doc.adminDownloadPath, {
                            fallbackName: doc.fileName || 'appeal-evidence.pdf',
                          }).catch((err) =>
                            setNotice({
                              variant: 'error',
                              title: 'Download failed',
                              text: err.message,
                            }),
                          )
                        }
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        {doc.fileName || `Document #${idx + 1}`}
                      </Button>
                    ))}
                  </div>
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
        open={Boolean(reviewModal)}
        onClose={() => setReviewModal(null)}
        title={`Confirm Appeal Decision: ${reviewModal?.decision?.replace('_', ' ') || ''}`}
        description={
          reviewModal?.decision === 'approved'
            ? 'Approving reinstates the company to verified status (existing draft jobs stay hidden until approved).'
            : 'Provide clear review notes for audit history.'
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setReviewModal(null)}>
              Cancel
            </Button>
            <Button
              variant={reviewModal?.decision === 'rejected' ? 'danger' : 'primary'}
              loading={submitting}
              onClick={handleConfirmDecision}
            >
              Confirm Decision
            </Button>
          </>
        }
      >
        <Textarea
          id="appeal-decision-notes"
          label={
            reviewModal?.decision === 'rejected'
              ? 'Mandatory Rejection Reason'
              : 'Decision Notes (Optional)'
          }
          required={reviewModal?.decision === 'rejected'}
          rows={3}
          error={reasonError}
          value={reasonText}
          onChange={(e) => {
            setReasonText(e.target.value);
            setReasonError('');
          }}
        />
      </Modal>
    </>
  );
}
