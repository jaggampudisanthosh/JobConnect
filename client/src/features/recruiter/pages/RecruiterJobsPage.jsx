import { Briefcase, History, Lock, PlusCircle, Send, UserCheck, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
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
  Select,
} from '../../../components/ui/index.js';
import {
  companyApi,
  recruiterApplicationsApi,
  recruiterJobsApi,
} from '../../../services/apiClient.js';
import { useRecruiterCompany } from '../hooks/useRecruiterCompany.js';

const JOB_BADGE_MAP = {
  draft: { label: 'Draft', variant: 'neutral' },
  pending_approval: { label: 'Pending Approval', variant: 'warning' },
  open: { label: 'Open (Public)', variant: 'success' },
  closed: { label: 'Closed', variant: 'neutral' },
  expired: { label: 'Expired', variant: 'warning' },
  suspended: { label: 'Suspended', variant: 'danger' },
  moderated_removed: { label: 'Removed', variant: 'danger' },
};

export function RecruiterJobsPage() {
  const { companies, activeCompany, selectedId, setSelectedId, loading, error } =
    useRecruiterCompany();

  const [statusFilter, setStatusFilter] = useState('');
  const [jobs, setJobs] = useState([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [notice, setNotice] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);
  const [historyModal, setHistoryModal] = useState(null);
  const [hmModal, setHmModal] = useState(null);
  const [hmMembers, setHmMembers] = useState([]);
  const [hmLoading, setHmLoading] = useState(false);
  const [selectedHmIds, setSelectedHmIds] = useState([]);
  const [submittingAction, setSubmittingAction] = useState(false);

  const reloadJobs = useCallback(async (companyId, status) => {
    if (!companyId) return;
    setJobsLoading(true);
    try {
      const res = await recruiterJobsApi.list(companyId, status);
      setJobs(res.jobs || []);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Failed to load jobs', text: err.message });
    } finally {
      setJobsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeCompany?.id) return;
    let active = true;
    recruiterJobsApi
      .list(activeCompany.id, statusFilter)
      .then((res) => {
        if (active) setJobs(res.jobs || []);
      })
      .catch((err) => {
        if (active) {
          setNotice({ variant: 'error', title: 'Failed to load jobs', text: err.message });
        }
      })
      .finally(() => {
        if (active) setJobsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeCompany?.id, statusFilter]);

  const canMutate =
    activeCompany && ['owner', 'company_admin', 'recruiter'].includes(activeCompany.membershipRole);

  const handleConfirmAction = async () => {
    if (!confirmModal || !activeCompany) return;
    setSubmittingAction(true);
    setNotice(null);
    try {
      if (confirmModal.type === 'submit') {
        const res = await recruiterJobsApi.submit(activeCompany.id, confirmModal.job.id);
        setNotice({
          variant: 'success',
          title: res.requiresAdminApproval ? 'Submitted for Admin approval' : 'Job published',
          text: res.requiresAdminApproval
            ? 'Your company’s first job requires Admin approval before appearing publicly.'
            : 'Job is now open and publicly visible.',
        });
      } else if (confirmModal.type === 'close') {
        await recruiterJobsApi.close(activeCompany.id, confirmModal.job.id);
        setNotice({
          variant: 'success',
          title: 'Job closed',
          text: 'The job has been closed and hidden from public search.',
        });
      }
      setConfirmModal(null);
      await reloadJobs(activeCompany.id, statusFilter);
    } catch (err) {
      setConfirmModal(null);
      setNotice({ variant: 'error', title: 'Action failed', text: err.message });
    } finally {
      setSubmittingAction(false);
    }
  };

  const openHistory = async (jobId) => {
    if (!activeCompany) return;
    try {
      const data = await recruiterJobsApi.getDetails(activeCompany.id, jobId);
      setHistoryModal(data);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Failed to load history', text: err.message });
    }
  };

  const openAssignHm = async (job) => {
    if (!activeCompany) return;
    setHmModal({ job });
    setSelectedHmIds((job.assignedHiringManagers || []).map((id) => String(id)));
    setHmLoading(true);
    try {
      const res = await companyApi.getTeam(activeCompany.id);
      const hms = (res.members || []).filter((m) => m.role === 'hiring_manager');
      setHmMembers(hms);
    } catch (err) {
      setHmModal(null);
      setNotice({
        variant: 'error',
        title: 'Failed to load company team',
        text: err.message,
      });
    } finally {
      setHmLoading(false);
    }
  };

  const toggleHmSelection = (userId) => {
    setSelectedHmIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const saveHmAssignments = async () => {
    if (!activeCompany || !hmModal?.job) return;
    setSubmittingAction(true);
    setNotice(null);
    try {
      await recruiterApplicationsApi.assignHiringManagers(
        activeCompany.id,
        hmModal.job.id,
        selectedHmIds,
      );
      setNotice({
        variant: 'success',
        title: 'Hiring Managers updated',
        text: `Updated Hiring Manager access for "${hmModal.job.title}".`,
      });
      setHmModal(null);
      await reloadJobs(activeCompany.id, statusFilter);
    } catch (err) {
      setNotice({
        variant: 'error',
        title: 'Failed to update Hiring Managers',
        text: err.message,
      });
    } finally {
      setSubmittingAction(false);
    }
  };

  return (
    <>
      <PageHeader
        badge="Job Postings"
        badgeVariant="success"
        title="Job Management"
        description="Create drafts, submit roles for publication, close openings, and review approval/edit history."
        actions={
          <div className="flex flex-wrap gap-2">
            {companies.length > 1 && (
              <Select
                id="jobs-company-switcher"
                aria-label="Select company"
                value={selectedId}
                onChange={(e) => {
                  setJobsLoading(true);
                  setSelectedId(e.target.value);
                }}
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
            {canMutate && (
              <Button to="/recruiter/jobs/new" size="sm">
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                Create New Job
              </Button>
            )}
          </div>
        }
      />

      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      {activeCompany && activeCompany.verificationStatus !== 'verified' && (
        <AlertBanner variant="warning" title={`Company status: ${activeCompany.verificationStatus}`}>
          You can create and save job drafts while company verification is{' '}
          <strong>{activeCompany.verificationStatus}</strong>, but jobs cannot be submitted or
          displayed publicly until an Admin verifies your company.
        </AlertBanner>
      )}

      {activeCompany &&
        activeCompany.verificationStatus === 'verified' &&
        !activeCompany.isTrustedForAutoPublish && (
          <AlertBanner variant="info" title="First-Job Approval Policy">
            Your company is verified. Your first job posting requires Admin approval; once approved,
            subsequent eligible postings publish immediately.
          </AlertBanner>
        )}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="w-full sm:w-64">
            <Select
              id="recruiter-jobs-filter"
              aria-label="Filter by job status"
              value={statusFilter}
              onChange={(e) => {
                setJobsLoading(true);
                setStatusFilter(e.target.value);
              }}
            >
              <option value="">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="pending_approval">Pending Approval</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
              <option value="expired">Expired</option>
              <option value="suspended">Suspended</option>
              <option value="moderated_removed">Removed</option>
            </Select>
          </div>
          {activeCompany && (
            <Badge variant="neutral">Role: {activeCompany.membershipRole}</Badge>
          )}
        </CardContent>
      </Card>

      {loading || jobsLoading ? (
        <LoadingSkeleton rows={4} />
      ) : !activeCompany ? (
        <EmptyState
          icon={Briefcase}
          title="No company membership found"
          description="Create or join a company before managing job postings."
          actions={<Button to="/recruiter/company">Go to Company Profile</Button>}
        />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No job postings match this filter"
          description="Create a job draft to define mandatory/preferred skills, experience, and deadlines."
          actions={
            canMutate ? (
              <Button to="/recruiter/jobs/new">
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                Create Job Draft
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => {
            const meta = JOB_BADGE_MAP[job.status] || JOB_BADGE_MAP.draft;
            const canSubmit =
              canMutate &&
              activeCompany.verificationStatus === 'verified' &&
              ['draft', 'closed'].includes(job.status);
            const canClose = canMutate && ['open', 'pending_approval'].includes(job.status);
            const canEdit =
              canMutate &&
              !['pending_approval', 'suspended', 'moderated_removed'].includes(job.status);

            return (
              <Card key={job.id}>
                <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-dark">{job.title}</h2>
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                      {job.approvalState === 'rejected' && (
                        <Badge variant="danger">Approval Rejected</Badge>
                      )}
                    </div>
                    <p className="text-xs text-dark/70">
                      {job.jobType} • {job.workMode} • {job.location || 'Location unspecified'}
                      {job.applicationDeadline
                        ? ` • Deadline: ${new Date(job.applicationDeadline).toLocaleDateString()}`
                        : ''}
                      {Array.isArray(job.assignedHiringManagers) && job.assignedHiringManagers.length > 0
                        ? ` • ${job.assignedHiringManagers.length} Hiring Manager${job.assignedHiringManagers.length === 1 ? '' : 's'} assigned`
                        : ''}
                    </p>
                    {job.moderationNote && (
                      <p className="text-xs font-medium text-red-700">Note: {job.moderationNote}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => openHistory(job.id)}>
                      <History className="h-4 w-4" aria-hidden="true" />
                      History
                    </Button>
                    {canMutate && (
                      <Button size="sm" variant="outline" onClick={() => openAssignHm(job)}>
                        <UserCheck className="h-4 w-4" aria-hidden="true" />
                        Assign HM
                      </Button>
                    )}
                    {canEdit && (
                      <Button to={`/recruiter/jobs/${job.id}/edit`} size="sm" variant="outline">
                        Edit
                      </Button>
                    )}
                    {canSubmit && (
                      <Button
                        size="sm"
                        variant="success"
                        onClick={() => setConfirmModal({ type: 'submit', job })}
                      >
                        <Send className="h-4 w-4" aria-hidden="true" />
                        {activeCompany.isTrustedForAutoPublish ? 'Publish' : 'Submit for Approval'}
                      </Button>
                    )}
                    {canClose && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => setConfirmModal({ type: 'close', job })}
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        Close
                      </Button>
                    )}
                    {!canMutate && (
                      <Badge variant="neutral">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        Read-only
                      </Badge>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(confirmModal)}
        onClose={() => setConfirmModal(null)}
        title={
          confirmModal?.type === 'close'
            ? `Close "${confirmModal?.job?.title}"?`
            : `Submit "${confirmModal?.job?.title}"?`
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmModal(null)}>
              Cancel
            </Button>
            <Button
              variant={confirmModal?.type === 'close' ? 'danger' : 'success'}
              loading={submittingAction}
              onClick={handleConfirmAction}
            >
              Confirm
            </Button>
          </>
        }
      >
        <p className="text-sm text-dark/75">
          {confirmModal?.type === 'close'
            ? 'Closing this job immediately removes it from public search.'
            : activeCompany?.isTrustedForAutoPublish
              ? 'Your company is trusted—this job will publish publicly right away.'
              : 'Your first company job will enter Admin approval before becoming visible.'}
        </p>
      </Modal>

      <Modal
        open={Boolean(historyModal)}
        onClose={() => setHistoryModal(null)}
        title={`Approval & Edit History: ${historyModal?.job?.title || ''}`}
      >
        {historyModal && (
          <div className="max-h-96 space-y-4 overflow-y-auto text-xs">
            <div>
              <h3 className="mb-1.5 font-semibold text-dark uppercase">Approvals</h3>
              {historyModal.approvals.length === 0 ? (
                <p className="text-dark/60">No approval submissions yet.</p>
              ) : (
                <div className="space-y-2">
                  {historyModal.approvals.map((a) => (
                    <div key={a.id} className="rounded-lg border border-dark/10 p-2.5">
                      <div className="flex justify-between font-semibold">
                        <span>{a.isFirstCompanyJob ? 'First-Job Review' : 'Trusted Auto-Publish'}</span>
                        <span>{a.status}</span>
                      </div>
                      {a.reviewNote && <p className="mt-1 text-dark/75">{a.reviewNote}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-1.5 font-semibold text-dark uppercase">Important Edit Requests</h3>
              {historyModal.editRequests.length === 0 ? (
                <p className="text-dark/60">No selective reapproval edit requests yet.</p>
              ) : (
                <div className="space-y-2">
                  {historyModal.editRequests.map((er) => (
                    <div key={er.id} className="rounded-lg border border-dark/10 p-2.5">
                      <div className="flex justify-between font-semibold">
                        <span>Fields: {Object.keys(er.proposedChanges || {}).join(', ')}</span>
                        <span>{er.status}</span>
                      </div>
                      {er.reviewNote && <p className="mt-1 text-dark/75">Note: {er.reviewNote}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(hmModal)}
        onClose={() => setHmModal(null)}
        title={`Assign Hiring Managers: ${hmModal?.job?.title || ''}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setHmModal(null)}>
              Cancel
            </Button>
            <Button
              loading={submittingAction}
              disabled={hmLoading}
              onClick={saveHmAssignments}
            >
              Save Assignments
            </Button>
          </>
        }
      >
        {hmLoading ? (
          <LoadingSkeleton rows={2} />
        ) : hmMembers.length === 0 ? (
          <p className="text-sm text-dark/70">
            No active Hiring Managers in this company yet. Invite a team member with the{' '}
            <strong>hiring_manager</strong> role from the Team page first.
          </p>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-dark/70">
              Selected Hiring Managers can view and manage applications strictly for this job.
            </p>
            <div className="max-h-64 space-y-2 overflow-y-auto pt-1">
              {hmMembers.map((member) => {
                const checked = selectedHmIds.includes(member.userId);
                return (
                  <label
                    key={member.userId}
                    className="flex cursor-pointer items-center justify-between rounded-lg border border-dark/10 p-2.5 text-sm hover:bg-background/60"
                  >
                    <div>
                      <p className="font-semibold text-dark">{member.name}</p>
                      <p className="text-xs text-dark/65">{member.email}</p>
                    </div>
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-primary"
                      checked={checked}
                      onChange={() => toggleHmSelection(member.userId)}
                    />
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
