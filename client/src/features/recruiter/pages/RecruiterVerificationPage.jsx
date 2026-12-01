import {
  CheckCircle2,
  Clock,
  Download,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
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
  FileUploadField,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '../../../components/ui/index.js';
import { companyApi, downloadAuthorizedAsset } from '../../../services/apiClient.js';
import { useRecruiterCompany, VERIFICATION_BADGE_MAP } from '../hooks/useRecruiterCompany.js';

const VERIFICATION_RULES = [
  {
    status: 'Pending / Under Review',
    badge: 'warning',
    icon: Clock,
    rule: 'Recruiters can draft and save jobs, but postings stay hidden from candidates and public search.',
  },
  {
    status: 'Verified',
    badge: 'success',
    icon: CheckCircle2,
    rule: 'Company is approved by Admin; approved open jobs become visible to candidates.',
  },
  {
    status: 'Rejected / Suspended',
    badge: 'danger',
    icon: XCircle,
    rule: 'Company cannot publish or display jobs. Rejected employers may fix details and resubmit.',
  },
];

export function RecruiterVerificationPage() {
  const { companies, activeCompany, selectedId, setSelectedId, loading, error, reload } =
    useRecruiterCompany();

  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [docs, setDocs] = useState([]);
  const [docUploading, setDocUploading] = useState(false);
  const [docProgress, setDocProgress] = useState(0);
  const [docError, setDocError] = useState('');
  const [lastFailedDoc, setLastFailedDoc] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState(null);

  const [appealState, setAppealState] = useState({
    eligibility: null,
    appeals: [],
    lateAppealRequests: [],
  });
  const [appealReason, setAppealReason] = useState('');
  const [lateReason, setLateReason] = useState('');
  const [submittingAppeal, setSubmittingAppeal] = useState(false);

  const loadOverview = useCallback(async (companyId) => {
    if (!companyId) {
      setOverview(null);
      return;
    }
    setOverviewLoading(true);
    try {
      const [data, appealsRes] = await Promise.all([
        companyApi.getVerification(companyId),
        companyApi.listAppeals(companyId).catch(() => ({
          eligibility: null,
          appeals: [],
          lateAppealRequests: [],
        })),
      ]);
      setOverview(data);
      setAppealState({
        eligibility: appealsRes.eligibility || null,
        appeals: appealsRes.appeals || [],
        lateAppealRequests: appealsRes.lateAppealRequests || [],
      });
    } catch (err) {
      setNotice({ variant: 'error', title: 'Failed to load verification', text: err.message });
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeCompany?.id) return;
    let active = true;
    Promise.all([
      companyApi.getVerification(activeCompany.id),
      companyApi.listAppeals(activeCompany.id).catch(() => ({
        eligibility: null,
        appeals: [],
        lateAppealRequests: [],
      })),
    ])
      .then(([data, appealsRes]) => {
        if (!active) return;
        setOverview(data);
        setAppealState({
          eligibility: appealsRes.eligibility || null,
          appeals: appealsRes.appeals || [],
          lateAppealRequests: appealsRes.lateAppealRequests || [],
        });
      })
      .catch((err) => {
        if (active) {
          setNotice({ variant: 'error', title: 'Failed to load verification', text: err.message });
        }
      })
      .finally(() => {
        if (active) setOverviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeCompany?.id]);

  const company = overview?.company || activeCompany;
  const requests = overview?.requests || [];
  const canSubmitRole = ['owner', 'company_admin'].includes(activeCompany?.membershipRole);
  const canSubmitStatus = company && ['pending', 'rejected'].includes(company.verificationStatus);

  const handleUploadDoc = async (file) => {
    if (!company?.id) return;
    if (docs.length >= 5) {
      setDocError('Maximum 5 supporting documents allowed.');
      return;
    }
    setDocUploading(true);
    setDocProgress(0);
    setDocError('');
    try {
      const res = await companyApi.uploadVerificationDocument(company.id, file, {
        onProgress: setDocProgress,
      });
      setLastFailedDoc(null);
      setDocs((prev) => [
        ...prev,
        {
          assetId: res.document.assetId,
          fileName: res.document.fileName,
          mimeType: res.document.mimeType,
          sizeBytes: res.document.sizeBytes,
          assetToken: res.assetToken,
        },
      ]);
    } catch (err) {
      setLastFailedDoc(file);
      setDocError(err.message);
    } finally {
      setDocUploading(false);
    }
  };

  const handleSubmitVerification = async () => {
    if (!company) return;
    setSubmitting(true);
    setNotice(null);
    try {
      await companyApi.submitVerification(company.id, {
        supportingDocuments: docs.map((d) => ({ assetToken: d.assetToken })),
      });
      setConfirmOpen(false);
      setDocs([]);
      setNotice({
        variant: 'success',
        title: 'Verification request submitted',
        text: 'Your company status is now Under Review by platform Admins.',
      });
      await Promise.all([reload(), loadOverview(company.id)]);
    } catch (err) {
      setConfirmOpen(false);
      setNotice({ variant: 'error', title: 'Submission failed', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const statusMeta = company
    ? VERIFICATION_BADGE_MAP[company.verificationStatus] || VERIFICATION_BADGE_MAP.pending
    : null;

  return (
    <>
      <PageHeader
        badge="Compliance & Trust"
        badgeVariant="success"
        title="Company Verification"
        description="Submit verification evidence, track Admin decisions, and review visibility rules."
        actions={
          <div className="flex flex-wrap gap-2">
            {companies.length > 1 && (
              <Select
                id="verification-company-switcher"
                aria-label="Select company"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
            <Button to="/recruiter/company" variant="outline" size="sm">
              Edit Company Profile
            </Button>
          </div>
        }
      />

      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      {loading || overviewLoading ? (
        <LoadingSkeleton rows={3} />
      ) : !company ? (
        <EmptyState
          icon={ShieldAlert}
          title="No company profile found"
          description="Create your company profile first before submitting for Admin verification."
          actions={<Button to="/recruiter/company">Create Company Profile</Button>}
        />
      ) : (
        <>
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
                <CardTitle>{company.name} — Verification Status</CardTitle>
              </div>
              <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              {company.verificationStatus === 'rejected' && company.rejectionReason && (
                <AlertBanner variant="error" title="Previous Submission Rejected">
                  {company.rejectionReason}. Update your company profile and resubmit below.
                </AlertBanner>
              )}
              {company.verificationStatus === 'suspended' && (
                <AlertBanner variant="error" title="Company Suspended">
                  {company.suspensionReason || 'Your company is currently suspended by Admin.'}
                </AlertBanner>
              )}

              {canSubmitRole && canSubmitStatus && (
                <div className="space-y-4 rounded-2xl border border-dark/10 bg-background/60 p-5">
                  <div>
                    <h3 className="font-display text-base font-bold text-dark">
                      {company.verificationStatus === 'rejected'
                        ? 'Resubmit for Verification'
                        : 'Submit Verification Request'}
                    </h3>
                    <p className="mt-1 text-xs text-dark/70">
                      Upload private verification evidence (e.g. business registration or
                      incorporation proof). Only authorized company members and platform Admins can
                      access these documents.
                    </p>
                  </div>

                  {docs.length < 5 && (
                    <FileUploadField
                      id="verification-doc-upload"
                      label={`Upload Supporting Document (${docs.length}/5)`}
                      hint="PDF, JPG, JPEG, or PNG • Max 5 MB per file • Up to 5 documents"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      allowedExtensions={['.pdf', '.jpg', '.jpeg', '.png']}
                      uploading={docUploading}
                      progress={docProgress}
                      error={docError}
                      lastFailedFileName={lastFailedDoc?.name || ''}
                      onSelectFile={handleUploadDoc}
                      onRetry={() => lastFailedDoc && handleUploadDoc(lastFailedDoc)}
                      buttonLabel="Upload Evidence Document"
                    />
                  )}

                  {docs.length > 0 && (
                    <ul className="space-y-2">
                      {docs.map((doc, idx) => (
                        <li
                          key={`${doc.assetId}-${idx}`}
                          className="flex items-center justify-between rounded-xl border border-dark/10 bg-surface px-3.5 py-2 text-xs"
                        >
                          <span>
                            <strong>{doc.fileName}</strong> ({doc.mimeType})
                          </span>
                          <button
                            type="button"
                            onClick={() => setDocs((prev) => prev.filter((_, i) => i !== idx))}
                            aria-label="Remove document"
                            className="cursor-pointer text-red-600 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <Button onClick={() => setConfirmOpen(true)}>
                    Submit Verification Request
                  </Button>
                </div>
              )}

              <div>
                <h3 className="mb-3 font-display text-sm font-bold text-dark">
                  Verification History
                </h3>
                {requests.length === 0 ? (
                  <EmptyState
                    icon={Clock}
                    statusBadge="No Requests Yet"
                    title="No verification submissions yet"
                    description="Submit your completed company profile for Admin review."
                    className="py-6"
                  />
                ) : (
                  <div className="space-y-3">
                    {requests.map((req) => (
                      <div
                        key={req.id}
                        className="rounded-xl border border-dark/10 bg-background/50 p-4 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-dark">
                            Submitted {new Date(req.createdAt).toLocaleString()}
                          </span>
                          <Badge
                            variant={
                              req.status === 'approved'
                                ? 'success'
                                : req.status === 'rejected'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {req.status}
                          </Badge>
                        </div>
                        {req.decisionNotes && (
                          <p className="mt-2 text-xs text-dark/75">
                            Admin Notes: {req.decisionNotes}
                          </p>
                        )}
                        {req.supportingDocuments?.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {req.supportingDocuments.map((doc, idx) => (
                              <Button
                                key={`${doc.assetId || idx}`}
                                size="sm"
                                variant="outline"
                                disabled={!doc.downloadPath}
                                onClick={() =>
                                  downloadAuthorizedAsset(doc.downloadPath, {
                                    fallbackName: doc.fileName || 'evidence.pdf',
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
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Verification Appeals &amp; Late-Appeal Exceptions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {canSubmitRole && appealState.eligibility?.canSubmitAppeal && (
                <form
                  className="space-y-3 rounded-xl border border-dark/10 bg-background/60 p-4"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSubmittingAppeal(true);
                    setNotice(null);
                    try {
                      await companyApi.submitAppeal(company.id, {
                        reason: appealReason.trim(),
                        supportingDocuments: docs.map((d) => ({ assetToken: d.assetToken })),
                      });
                      setAppealReason('');
                      setDocs([]);
                      setNotice({
                        variant: 'success',
                        title: 'Appeal submitted',
                        text: 'Your company verification appeal is queued for Admin review.',
                      });
                      await loadOverview(company.id);
                    } catch (err) {
                      setNotice({ variant: 'error', title: 'Appeal failed', text: err.message });
                    } finally {
                      setSubmittingAppeal(false);
                    }
                  }}
                >
                  <Textarea
                    id="recruiter-appeal-reason"
                    label="Submit Verification Appeal"
                    required
                    rows={3}
                    placeholder="Explain corrections made or why the decision should be reconsidered (min 10 chars)..."
                    value={appealReason}
                    onChange={(e) => setAppealReason(e.target.value)}
                  />
                  <Button type="submit" size="sm" loading={submittingAppeal}>
                    Submit Appeal
                  </Button>
                </form>
              )}

              {canSubmitRole && appealState.eligibility?.canRequestLateAppeal && (
                <form
                  className="space-y-3 rounded-xl border border-amber-300/60 bg-amber-50/40 p-4"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSubmittingAppeal(true);
                    setNotice(null);
                    try {
                      await companyApi.requestLateAppeal(company.id, {
                        reasonForDelay: lateReason.trim(),
                      });
                      setLateReason('');
                      setNotice({
                        variant: 'success',
                        title: 'Late-appeal permission requested',
                        text: 'Admins will evaluate your late-appeal exception request.',
                      });
                      await loadOverview(company.id);
                    } catch (err) {
                      setNotice({ variant: 'error', title: 'Request failed', text: err.message });
                    } finally {
                      setSubmittingAppeal(false);
                    }
                  }}
                >
                  <Textarea
                    id="recruiter-late-appeal-reason"
                    label="Standard Appeal Window Closed — Request Late-Appeal Permission"
                    required
                    rows={3}
                    placeholder="Explain the reason for missing the standard appeal deadline (min 10 chars)..."
                    value={lateReason}
                    onChange={(e) => setLateReason(e.target.value)}
                  />
                  <Button type="submit" size="sm" variant="outline" loading={submittingAppeal}>
                    Request Late-Appeal Exception
                  </Button>
                </form>
              )}

              {appealState.appeals.length === 0 && appealState.lateAppealRequests.length === 0 ? (
                <p className="text-xs text-dark/65">
                  No verification appeals or late-appeal requests recorded for this company.
                </p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {appealState.appeals.map((ap) => (
                    <div
                      key={ap.id}
                      className="rounded-xl border border-dark/10 bg-background/50 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-dark">
                          {ap.appealType.replace('_', ' ')} {ap.isLateAppeal ? '(Late Appeal)' : ''}
                        </span>
                        <Badge
                          variant={
                            ap.status === 'approved'
                              ? 'success'
                              : ap.status === 'rejected'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {ap.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-dark/80">{ap.reason}</p>
                      {ap.decisionNotes && (
                        <p className="mt-1 text-dark/65">Admin Notes: {ap.decisionNotes}</p>
                      )}
                    </div>
                  ))}
                  {appealState.lateAppealRequests.map((lr) => (
                    <div
                      key={lr.id}
                      className="rounded-xl border border-dark/10 bg-background/50 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-dark">Late-Appeal Permission Request</span>
                        <Badge
                          variant={
                            lr.status === 'approved'
                              ? 'success'
                              : lr.status === 'denied'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {lr.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-dark/80">{lr.reasonForDelay}</p>
                      {lr.grantedUntil && (
                        <p className="mt-1 text-success">
                          Window granted until {new Date(lr.grantedUntil).toLocaleString()}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-3">
            {VERIFICATION_RULES.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.status}>
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between">
                      <Icon className="h-5 w-5 text-dark/70" aria-hidden="true" />
                      <Badge variant={item.badge}>{item.status}</Badge>
                    </div>
                    <p className="mt-3 text-sm leading-relaxed text-dark/75">{item.rule}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm Verification Submission"
        description="Your current company details and attached private document identifiers will be queued for Admin review."
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button loading={submitting} onClick={handleSubmitVerification}>
              Confirm &amp; Submit
            </Button>
          </>
        }
      >
        <p className="text-sm text-dark/75">
          Company: <strong>{company?.name}</strong> ({docs.length} supporting document
          {docs.length === 1 ? '' : 's'}).
        </p>
      </Modal>
    </>
  );
}
