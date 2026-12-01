import {
  Briefcase,
  CheckCircle2,
  ClockAlert,
  Eye,
  RotateCcw,
  Search,
  ShieldAlert,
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
  Input,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '../../../components/ui/index.js';
import { adminJobsApi } from '../../../services/apiClient.js';

export function AdminJobModerationPage() {
  const [viewMode, setViewMode] = useState('jobs');
  const [statusFilter, setStatusFilter] = useState('pending_approval');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [editStatusFilter, setEditStatusFilter] = useState('pending');

  const [jobs, setJobs] = useState([]);
  const [editRequests, setEditRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  const [inspectedJob, setInspectedJob] = useState(null);
  const [decisionModal, setDecisionModal] = useState(null);
  const [reasonText, setReasonText] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reloadCurrentView = useCallback(async () => {
    setLoading(true);
    try {
      if (viewMode === 'jobs') {
        const res = await adminJobsApi.list(statusFilter, searchQuery);
        setJobs(res.jobs || []);
      } else {
        const res = await adminJobsApi.listEditRequests(editStatusFilter);
        setEditRequests(res.editRequests || []);
      }
    } catch (err) {
      setNotice({ variant: 'error', title: 'Load failed', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [editStatusFilter, searchQuery, statusFilter, viewMode]);

  useEffect(() => {
    let active = true;
    const req =
      viewMode === 'jobs'
        ? adminJobsApi.list(statusFilter, searchQuery)
        : adminJobsApi.listEditRequests(editStatusFilter);

    req
      .then((res) => {
        if (!active) return;
        if (viewMode === 'jobs') setJobs(res.jobs || []);
        else setEditRequests(res.editRequests || []);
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
  }, [editStatusFilter, searchQuery, statusFilter, viewMode]);

  const handleCloseExpiredSweep = async () => {
    setNotice(null);
    try {
      const res = await adminJobsApi.closeExpired();
      setNotice({
        variant: 'success',
        title: 'Deadline sweep completed',
        text: `Closed ${res.closedCount} expired open job(s).`,
      });
      await reloadCurrentView();
    } catch (err) {
      setNotice({ variant: 'error', title: 'Sweep failed', text: err.message });
    }
  };

  const handleConfirmDecision = async () => {
    if (!decisionModal) return;
    const requiresReason = ['reject_job', 'suspend_job', 'remove_job', 'reject_edit'].includes(
      decisionModal.type,
    );
    if (requiresReason && !reasonText.trim()) {
      setReasonError('A mandatory reason is required for this moderation action.');
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      if (decisionModal.type === 'approve_job') {
        await adminJobsApi.review(decisionModal.id, {
          decision: 'approved',
          reason: reasonText.trim(),
        });
      } else if (decisionModal.type === 'reject_job') {
        await adminJobsApi.review(decisionModal.id, {
          decision: 'rejected',
          reason: reasonText.trim(),
        });
      } else if (decisionModal.type === 'suspend_job') {
        await adminJobsApi.moderate(decisionModal.id, {
          action: 'suspend',
          reason: reasonText.trim(),
        });
      } else if (decisionModal.type === 'remove_job') {
        await adminJobsApi.moderate(decisionModal.id, {
          action: 'remove',
          reason: reasonText.trim(),
        });
      } else if (decisionModal.type === 'restore_job') {
        await adminJobsApi.moderate(decisionModal.id, {
          action: 'restore',
          reason: reasonText.trim(),
        });
      } else if (decisionModal.type === 'approve_edit') {
        await adminJobsApi.reviewEditRequest(decisionModal.id, {
          decision: 'approved',
          reason: reasonText.trim(),
        });
      } else if (decisionModal.type === 'reject_edit') {
        await adminJobsApi.reviewEditRequest(decisionModal.id, {
          decision: 'rejected',
          reason: reasonText.trim(),
        });
      }

      setDecisionModal(null);
      setReasonText('');
      setReasonError('');
      setNotice({
        variant: 'success',
        title: 'Moderation decision recorded',
        text: 'Action logged to AdminLogs and AuditLogs.',
      });
      await reloadCurrentView();
    } catch (err) {
      setNotice({ variant: 'error', title: 'Action failed', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        badge="Content Moderation"
        badgeVariant="dark"
        title="Job Governance & Moderation"
        description="Approve first-time company postings, review selective reapproval edits, and suspend or remove policy-violating jobs."
        actions={
          <Button size="sm" variant="outline" onClick={handleCloseExpiredSweep}>
            <ClockAlert className="h-4 w-4" aria-hidden="true" />
            Run Deadline Sweep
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
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={viewMode === 'jobs' ? 'primary' : 'outline'}
              onClick={() => {
                setLoading(true);
                setViewMode('jobs');
              }}
            >
              Jobs Queue
            </Button>
            <Button
              size="sm"
              variant={viewMode === 'edits' ? 'primary' : 'outline'}
              onClick={() => {
                setLoading(true);
                setViewMode('edits');
              }}
            >
              Important Edit Requests
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {viewMode === 'jobs' ? (
              <>
                <form
                  className="flex gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setLoading(true);
                    setSearchQuery(searchInput.trim());
                  }}
                >
                  <Input
                    id="admin-job-search"
                    icon={Search}
                    placeholder="Search title, company..."
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                  />
                  <Button type="submit" size="sm" variant="outline">
                    Search
                  </Button>
                </form>
                <div className="w-full sm:w-52">
                  <Select
                    id="admin-job-filter"
                    aria-label="Filter jobs"
                    value={statusFilter}
                    onChange={(e) => {
                      setLoading(true);
                      setStatusFilter(e.target.value);
                    }}
                  >
                    <option value="">All Job States</option>
                    <option value="pending_approval">Pending Approval</option>
                    <option value="open">Open</option>
                    <option value="draft">Draft</option>
                    <option value="closed">Closed</option>
                    <option value="expired">Expired</option>
                    <option value="suspended">Suspended</option>
                    <option value="moderated_removed">Removed</option>
                  </Select>
                </div>
              </>
            ) : (
              <Select
                id="admin-edit-filter"
                aria-label="Filter edit requests"
                value={editStatusFilter}
                onChange={(e) => {
                  setLoading(true);
                  setEditStatusFilter(e.target.value);
                }}
              >
                <option value="pending">Pending Review</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </Select>
            )}
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : viewMode === 'jobs' ? (
        jobs.length === 0 ? (
          <EmptyState
            icon={Briefcase}
            title="No jobs match this filter"
            description="Jobs awaiting approval or matching the selected moderation filter will appear here."
          />
        ) : (
          <div className="space-y-4">
            {jobs.map((job) => (
              <Card key={job.id}>
                <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-dark">{job.title}</h2>
                      <Badge variant="primary">{job.status}</Badge>
                      <Badge
                        variant={job.companyVerificationStatus === 'verified' ? 'success' : 'warning'}
                      >
                        Company: {job.companyName} ({job.companyVerificationStatus})
                      </Badge>
                    </div>
                    <p className="text-xs text-dark/70">
                      {job.jobType} • {job.workMode} • {job.location || 'Unspecified location'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          const data = await adminJobsApi.getDetails(job.id);
                          setInspectedJob(data);
                        } catch (err) {
                          setNotice({ variant: 'error', title: 'Inspect failed', text: err.message });
                        }
                      }}
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      Inspect
                    </Button>

                    {job.status === 'pending_approval' && (
                      <>
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => {
                            setReasonText('');
                            setReasonError('');
                            setDecisionModal({
                              type: 'approve_job',
                              id: job.id,
                              title: `Approve "${job.title}"`,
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
                              type: 'reject_job',
                              id: job.id,
                              title: `Reject "${job.title}"`,
                            });
                          }}
                        >
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                          Reject
                        </Button>
                      </>
                    )}

                    {!['suspended', 'moderated_removed'].includes(job.status) && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setReasonText('');
                            setReasonError('');
                            setDecisionModal({
                              type: 'suspend_job',
                              id: job.id,
                              title: `Suspend "${job.title}"`,
                            });
                          }}
                        >
                          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                          Suspend
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setReasonText('');
                            setReasonError('');
                            setDecisionModal({
                              type: 'remove_job',
                              id: job.id,
                              title: `Remove "${job.title}"`,
                            });
                          }}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          Remove
                        </Button>
                      </>
                    )}

                    {job.status === 'suspended' && (
                      <Button
                        size="sm"
                        variant="success"
                        onClick={() => {
                          setReasonText('');
                          setReasonError('');
                          setDecisionModal({
                            type: 'restore_job',
                            id: job.id,
                            title: `Restore "${job.title}"`,
                          });
                        }}
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        Restore
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : editRequests.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No job edit requests found"
          description="Important edits requested on already-published jobs appear here for review."
        />
      ) : (
        <div className="space-y-4">
          {editRequests.map((req) => (
            <Card key={req.id}>
              <CardContent className="space-y-3 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-dark">
                      {req.currentJobTitle}
                    </h2>
                    <p className="text-xs text-dark/65">
                      Changed fields: {Object.keys(req.proposedChanges || {}).join(', ')}
                    </p>
                  </div>
                  <Badge variant="neutral">{req.status}</Badge>
                </div>
                {req.reason && <p className="text-xs text-dark/75">Reason: {req.reason}</p>}
                {req.status === 'pending' && (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="success"
                      onClick={() => {
                        setReasonText('');
                        setReasonError('');
                        setDecisionModal({
                          type: 'approve_edit',
                          id: req.id,
                          title: `Approve Edit Request for "${req.currentJobTitle}"`,
                        });
                      }}
                    >
                      Approve Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        setReasonText('');
                        setReasonError('');
                        setDecisionModal({
                          type: 'reject_edit',
                          id: req.id,
                          title: `Reject Edit Request for "${req.currentJobTitle}"`,
                        });
                      }}
                    >
                      Reject Edit
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {inspectedJob && (
        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>
              Inspecting: {inspectedJob.job.title} ({inspectedJob.company?.name})
            </CardTitle>
            <Button size="sm" variant="ghost" onClick={() => setInspectedJob(null)}>
              Close
            </Button>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-dark/80">
            <p className="whitespace-pre-line text-sm">{inspectedJob.job.description}</p>
            <p>
              <strong>Company Status:</strong> {inspectedJob.company?.verificationStatus} •{' '}
              <strong>Trusted:</strong>{' '}
              {inspectedJob.company?.isTrustedForAutoPublish ? 'Yes' : 'No'}
            </p>
            <p>
              <strong>Mandatory Skills:</strong>{' '}
              {inspectedJob.job.mandatorySkills.join(', ') || 'None'}
            </p>
          </CardContent>
        </Card>
      )}

      <Modal
        open={Boolean(decisionModal)}
        onClose={() => setDecisionModal(null)}
        title={decisionModal?.title || 'Moderation Decision'}
        description="Logged to AdminLogs and AuditLogs."
        footer={
          <>
            <Button variant="outline" onClick={() => setDecisionModal(null)}>
              Cancel
            </Button>
            <Button
              variant={decisionModal?.type?.startsWith('approve') ? 'success' : 'danger'}
              loading={submitting}
              onClick={handleConfirmDecision}
            >
              Confirm
            </Button>
          </>
        }
      >
        <Textarea
          id="admin-job-reason"
          label={
            ['reject_job', 'suspend_job', 'remove_job', 'reject_edit'].includes(decisionModal?.type)
              ? 'Reason (Required)'
              : 'Notes (Optional)'
          }
          required={['reject_job', 'suspend_job', 'remove_job', 'reject_edit'].includes(
            decisionModal?.type,
          )}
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
