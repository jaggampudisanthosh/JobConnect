import { Building2, CheckCircle2, Download, Eye, ShieldAlert, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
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
  Modal,
  PageHeader,
  Textarea,
} from '../../../components/ui/index.js';
import { adminCompanyApi, downloadAuthorizedAsset } from '../../../services/apiClient.js';
import { VERIFICATION_BADGE_MAP } from '../../recruiter/hooks/useRecruiterCompany.js';

const FILTER_TABS = [
  { label: 'All', value: '' },
  { label: 'Pending', value: 'pending' },
  { label: 'Under Review', value: 'under_review' },
  { label: 'Verified', value: 'verified' },
  { label: 'Rejected', value: 'rejected' },
  { label: 'Suspended', value: 'suspended' },
];

export function AdminCompanyVerificationPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  const [selectedDetails, setSelectedDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const [decisionModal, setDecisionModal] = useState(null);
  const [reasonText, setReasonText] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadCompanies = useCallback(async (status) => {
    setLoading(true);
    try {
      const res = await adminCompanyApi.listCompanies(status);
      setCompanies(res.companies || []);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Failed to load companies', text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    adminCompanyApi
      .listCompanies(statusFilter)
      .then((res) => {
        if (active) setCompanies(res.companies || []);
      })
      .catch((err) => {
        if (active) {
          setNotice({ variant: 'error', title: 'Failed to load companies', text: err.message });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter]);

  const handleInspect = async (companyId) => {
    setDetailsLoading(true);
    setNotice(null);
    try {
      const data = await adminCompanyApi.getCompanyDetails(companyId);
      setSelectedDetails(data);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Inspection failed', text: err.message });
    } finally {
      setDetailsLoading(false);
    }
  };

  const handleConfirmDecision = async () => {
    if (!decisionModal) return;
    const requiresReason = ['rejected', 'suspend'].includes(decisionModal.action);
    if (requiresReason && !reasonText.trim()) {
      setReasonError('A mandatory reason must be recorded for rejection or suspension.');
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      if (decisionModal.action === 'suspend') {
        await adminCompanyApi.suspendCompany(decisionModal.companyId, {
          reason: reasonText.trim(),
        });
      } else {
        await adminCompanyApi.reviewVerificationRequest(decisionModal.requestId, {
          decision: decisionModal.action,
          reason: reasonText.trim(),
        });
      }

      setDecisionModal(null);
      setReasonText('');
      setReasonError('');
      setNotice({
        variant: 'success',
        title: 'Admin decision recorded',
        text: 'Company status updated and logged to AdminLogs & AuditLogs.',
      });
      await loadCompanies(statusFilter);
      if (selectedDetails?.company?.id === decisionModal.companyId) {
        await handleInspect(decisionModal.companyId);
      }
    } catch (err) {
      setNotice({ variant: 'error', title: 'Action failed', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        badge="Employer Vetting"
        badgeVariant="dark"
        title="Company Verification"
        description="Inspect company details and supporting evidence, approve or reject verification requests, and suspend companies with mandatory audit reasons."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button to="/admin/appeals" variant="outline" size="sm">
              Company Appeals
            </Button>
            <Button to="/admin/late-appeals" variant="outline" size="sm">
              Late Appeals
            </Button>
          </div>
        }
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      <Card>
        <CardContent className="flex flex-wrap gap-2 p-4">
          {FILTER_TABS.map((tab) => (
            <Button
              key={tab.label}
              size="sm"
              variant={statusFilter === tab.value ? 'primary' : 'outline'}
              onClick={() => {
                if (tab.value === statusFilter) return;
                setLoading(true);
                setStatusFilter(tab.value);
              }}
            >
              {tab.label}
            </Button>
          ))}
        </CardContent>
      </Card>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : companies.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No companies match this filter"
          description="Companies submitted by recruiters appear here for Admin verification review."
        />
      ) : (
        <div className="space-y-4">
          {companies.map((company) => {
            const statusMeta =
              VERIFICATION_BADGE_MAP[company.verificationStatus] || VERIFICATION_BADGE_MAP.pending;
            const latestReq = company.latestVerificationRequest;
            const canReviewReq =
              latestReq && ['pending', 'under_review'].includes(latestReq.status);

            return (
              <Card key={company.id}>
                <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="font-display text-lg font-bold text-dark">{company.name}</h2>
                      <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                    </div>
                    <p className="text-xs text-dark/70">
                      {company.industry} • {company.location}
                      {company.website ? ` • ${company.website}` : ''}
                    </p>
                    {(company.rejectionReason || company.suspensionReason) && (
                      <p className="text-xs font-medium text-red-700">
                        Reason: {company.suspensionReason || company.rejectionReason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      loading={detailsLoading}
                      onClick={() => handleInspect(company.id)}
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      Inspect
                    </Button>

                    {canReviewReq && (
                      <>
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => {
                            setReasonText('');
                            setReasonError('');
                            setDecisionModal({
                              companyId: company.id,
                              companyName: company.name,
                              requestId: latestReq.id,
                              action: 'approved',
                              title: `Approve ${company.name}`,
                            });
                          }}
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setReasonText('');
                            setReasonError('');
                            setDecisionModal({
                              companyId: company.id,
                              companyName: company.name,
                              requestId: latestReq.id,
                              action: 'rejected',
                              title: `Reject ${company.name}`,
                            });
                          }}
                        >
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                          Reject
                        </Button>
                      </>
                    )}

                    {company.verificationStatus !== 'suspended' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setReasonText('');
                          setReasonError('');
                          setDecisionModal({
                            companyId: company.id,
                            companyName: company.name,
                            action: 'suspend',
                            title: `Suspend ${company.name}`,
                          });
                        }}
                      >
                        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                        Suspend
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {selectedDetails && (
        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>
              Inspection: {selectedDetails.company.name} ({selectedDetails.activeMemberCount}{' '}
              members)
            </CardTitle>
            <Button size="sm" variant="ghost" onClick={() => setSelectedDetails(null)}>
              Close
            </Button>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <p className="text-dark/80">{selectedDetails.company.description}</p>

            <div>
              <h3 className="mb-2 font-display text-sm font-bold text-dark">
                Verification Request History ({selectedDetails.verificationHistory.length})
              </h3>
              {selectedDetails.verificationHistory.length === 0 ? (
                <p className="text-xs text-dark/65">No formal verification submissions yet.</p>
              ) : (
                <div className="space-y-3">
                  {selectedDetails.verificationHistory.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-dark/10 bg-background/60 p-4 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-dark">
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                        <Badge variant="neutral">{item.status}</Badge>
                      </div>
                      {item.supportingDocuments?.length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          <p className="font-semibold text-dark">Supporting Evidence:</p>
                          <div className="flex flex-wrap gap-2">
                            {item.supportingDocuments.map((d, idx) => (
                              <Button
                                key={`${d.assetId || idx}`}
                                size="sm"
                                variant="outline"
                                disabled={!d.adminDownloadPath}
                                onClick={() =>
                                  downloadAuthorizedAsset(d.adminDownloadPath, {
                                    fallbackName: d.fileName || 'evidence.pdf',
                                    openInNewTab: true,
                                  }).catch((err) =>
                                    setNotice({
                                      variant: 'error',
                                      title: 'Document access failed',
                                      text: err.message,
                                    }),
                                  )
                                }
                              >
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                {d.fileName || `Document #${idx + 1}`}
                              </Button>
                            ))}
                          </div>
                        </div>
                      )}
                      {item.decisionNotes && (
                        <p className="mt-1 text-dark/75">Notes: {item.decisionNotes}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Modal
        open={Boolean(decisionModal)}
        onClose={() => setDecisionModal(null)}
        title={decisionModal?.title || 'Review Decision'}
        description="All Admin decisions are permanently logged in AdminLogs and AuditLogs."
        footer={
          <>
            <Button variant="outline" onClick={() => setDecisionModal(null)}>
              Cancel
            </Button>
            <Button
              variant={decisionModal?.action === 'approved' ? 'success' : 'danger'}
              loading={submitting}
              onClick={handleConfirmDecision}
            >
              Confirm Decision
            </Button>
          </>
        }
      >
        <Textarea
          id="admin-decision-reason"
          label={
            ['rejected', 'suspend'].includes(decisionModal?.action)
              ? 'Reason (Required)'
              : 'Decision Notes (Optional)'
          }
          required={['rejected', 'suspend'].includes(decisionModal?.action)}
          placeholder="Document the verification or moderation rationale..."
          value={reasonText}
          onChange={(e) => {
            setReasonText(e.target.value);
            setReasonError('');
          }}
          error={reasonError}
        />
      </Modal>
    </>
  );
}
