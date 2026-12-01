import { ArrowLeft, CalendarClock, CalendarPlus, Download, Edit3, FileLock2, MessageSquare, Star, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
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
import {
  companyApi,
  downloadAuthorizedAsset,
  interviewsApi,
  recruiterApplicationsApi,
} from '../../../services/apiClient.js';
import { formatDateTimeInZone } from '../../../utils/timezone.js';
import { APP_STATUS_BADGES } from '../../applications/constants.js';
import { InterviewFeedbackModal } from '../components/InterviewFeedbackModal.jsx';
import { InterviewScheduleModal } from '../components/InterviewScheduleModal.jsx';
import { useRecruiterCompany } from '../hooks/useRecruiterCompany.js';

const NEXT_STAGE_MAP = {
  applied: ['under_review', 'shortlisted', 'rejected'],
  under_review: ['shortlisted', 'interview_scheduled', 'rejected'],
  shortlisted: ['interview_scheduled', 'offered', 'rejected'],
  interview_scheduled: ['offered', 'rejected'],
  offered: ['hired', 'rejected'],
  hired: [],
  rejected: [],
  withdrawn: [],
};

export function RecruiterApplicationDetailPage() {
  const { applicationId } = useParams();
  const { activeCompany, loading: companyLoading } = useRecruiterCompany();

  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);

  const [resumeAccess, setResumeAccess] = useState(null);
  const [resumeLoading, setResumeLoading] = useState(false);

  const [targetStatus, setTargetStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [confirmModal, setConfirmModal] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [reviewForm, setReviewForm] = useState({
    rating: '4',
    recommendation: 'yes',
    privateNotes: '',
    isSharedWithTeam: true,
  });
  const [savingReview, setSavingReview] = useState(false);

  const [interviews, setInterviews] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [editingInterview, setEditingInterview] = useState(null);
  const [feedbackInterview, setFeedbackInterview] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancellingInterview, setCancellingInterview] = useState(false);

  const reloadDetails = useCallback(async (companyId) => {
    if (!companyId) return;
    try {
      const [res, intRes] = await Promise.all([
        recruiterApplicationsApi.getDetails(companyId, applicationId),
        interviewsApi
          .listCompanyInterviews(companyId, { applicationId })
          .catch(() => ({ interviews: [] })),
      ]);
      setDetails(res);
      setInterviews(
        (intRes?.interviews || []).filter((iv) => iv.applicationId === applicationId),
      );
      const nextOptions = NEXT_STAGE_MAP[res.application?.status] || [];
      setTargetStatus(nextOptions[0] || '');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [applicationId]);

  useEffect(() => {
    if (!activeCompany?.id) return;
    let active = true;
    Promise.all([
      recruiterApplicationsApi.getDetails(activeCompany.id, applicationId),
      interviewsApi
        .listCompanyInterviews(activeCompany.id, { applicationId })
        .catch(() => ({ interviews: [] })),
      companyApi.getTeam(activeCompany.id).catch(() => ({ members: [] })),
    ])
      .then(([res, intRes, teamRes]) => {
        if (!active) return;
        setDetails(res);
        setInterviews(
          (intRes?.interviews || []).filter((iv) => iv.applicationId === applicationId),
        );
        setTeamMembers(teamRes?.members || []);
        const nextOptions = NEXT_STAGE_MAP[res.application?.status] || [];
        setTargetStatus(nextOptions[0] || '');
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
  }, [activeCompany?.id, applicationId]);

  const handleAccessResume = async () => {
    if (!activeCompany) return;
    setResumeLoading(true);
    setNotice(null);
    try {
      const res = await recruiterApplicationsApi.getAuthorizedResume(
        activeCompany.id,
        applicationId,
      );
      setResumeAccess(res.resume);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Resume access denied', text: err.message });
    } finally {
      setResumeLoading(false);
    }
  };

  const handleStatusUpdate = async () => {
    if (!activeCompany || !targetStatus) return;
    setUpdatingStatus(true);
    setNotice(null);
    try {
      await recruiterApplicationsApi.updateStatus(activeCompany.id, applicationId, {
        status: targetStatus,
        note: statusNote.trim(),
      });
      setConfirmModal(false);
      setStatusNote('');
      setNotice({
        variant: 'success',
        title: 'Status updated',
        text: `Application moved to ${targetStatus}.`,
      });
      await reloadDetails(activeCompany.id);
    } catch (err) {
      setConfirmModal(false);
      setNotice({ variant: 'error', title: 'Status update failed', text: err.message });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSaveReview = async (event) => {
    event.preventDefault();
    if (!activeCompany) return;
    setSavingReview(true);
    setNotice(null);
    try {
      await recruiterApplicationsApi.saveReview(activeCompany.id, applicationId, {
        rating: Number(reviewForm.rating),
        recommendation: reviewForm.recommendation,
        privateNotes: reviewForm.privateNotes.trim(),
        isSharedWithTeam: reviewForm.isSharedWithTeam,
      });
      setNotice({ variant: 'success', title: 'Evaluation saved', text: 'Review recorded.' });
      await reloadDetails(activeCompany.id);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Review failed', text: err.message });
    } finally {
      setSavingReview(false);
    }
  };

  if (companyLoading || loading) return <LoadingSkeleton rows={5} />;

  if (error || !details?.application) {
    return (
      <EmptyState
        title="Application unavailable"
        description={error || 'You may not have access to this application.'}
        actions={<Button to="/recruiter/applications">Back to Applications</Button>}
      />
    );
  }

  const app = details.application;
  const reviews = details.reviews || [];
  const snap = app.candidateProfileSnapshot || {};
  const statusMeta = APP_STATUS_BADGES[app.status] || APP_STATUS_BADGES.applied;
  const availableNextStatuses = NEXT_STAGE_MAP[app.status] || [];

  return (
    <>
      <div className="flex items-center">
        <Button to="/recruiter/applications" variant="ghost" size="sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Applications
        </Button>
      </div>

      <PageHeader
        badge={statusMeta.label}
        badgeVariant={statusMeta.variant}
        title={`${snap.fullName || 'Applicant'} — ${app.jobSnapshot?.title || ''}`}
        description={`${snap.email || ''} • Submitted ${new Date(app.createdAt).toLocaleString()}`}
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <Card>
            <CardHeader>
              <CardTitle>Candidate Profile Snapshot (Immutable)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-dark/80">
              {snap.headline && <p className="font-semibold text-dark">{snap.headline}</p>}
              <p className="text-xs text-dark/70">
                Experience: {snap.totalExperienceYears ?? 0} yrs • Education:{' '}
                {snap.highestEducationLevel || 'none'} • Location:{' '}
                {snap.currentLocation || 'Unspecified'}
              </p>
              {snap.skills?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {snap.skills.map((s) => (
                    <Badge key={s.name} variant="neutral">
                      {s.name}
                    </Badge>
                  ))}
                </div>
              )}
              {app.coverLetter && (
                <div className="border-t border-dark/10 pt-3">
                  <p className="text-xs font-semibold text-dark uppercase">Cover Letter</p>
                  <p className="mt-1 whitespace-pre-line text-sm">{app.coverLetter}</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Pipeline Timeline &amp; Transition</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {availableNextStatuses.length > 0 && (
                <div className="space-y-3 rounded-xl border border-dark/10 bg-background/60 p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Select
                      id="next-app-status"
                      label="Next Pipeline Stage"
                      value={targetStatus}
                      onChange={(e) => setTargetStatus(e.target.value)}
                    >
                      {availableNextStatuses.map((s) => (
                        <option key={s} value={s}>
                          {APP_STATUS_BADGES[s]?.label || s}
                        </option>
                      ))}
                    </Select>
                    <Textarea
                      id="status-note"
                      label="Transition Note (Required for Rejected)"
                      rows={2}
                      value={statusNote}
                      onChange={(e) => setStatusNote(e.target.value)}
                    />
                  </div>
                  <Button
                    size="sm"
                    variant={['rejected', 'hired'].includes(targetStatus) ? 'danger' : 'primary'}
                    onClick={() => setConfirmModal(true)}
                  >
                    Move to {APP_STATUS_BADGES[targetStatus]?.label || targetStatus}
                  </Button>
                </div>
              )}

              <div className="space-y-2.5">
                {(app.timeline || []).map((ev, idx) => (
                  <div
                    key={`${ev.status}-${idx}`}
                    className="flex items-start justify-between gap-2 rounded-xl border border-dark/10 p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-dark">
                        {ev.previousStatus ? `${ev.previousStatus} → ${ev.status}` : ev.status}
                      </p>
                      {ev.note && <p className="mt-0.5 text-dark/70">{ev.note}</p>}
                    </div>
                    <span className="text-dark/60">{new Date(ev.timestamp).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Team Evaluations ({reviews.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <form onSubmit={handleSaveReview} className="space-y-3 rounded-xl border border-dark/10 bg-background/50 p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select
                    id="review-rating"
                    label="Rating (1–5)"
                    value={reviewForm.rating}
                    onChange={(e) => setReviewForm((p) => ({ ...p, rating: e.target.value }))}
                  >
                    <option value="5">5 — Exceptional</option>
                    <option value="4">4 — Strong</option>
                    <option value="3">3 — Meets Bar</option>
                    <option value="2">2 — Below Bar</option>
                    <option value="1">1 — Not a Fit</option>
                  </Select>
                  <Select
                    id="review-rec"
                    label="Recommendation"
                    value={reviewForm.recommendation}
                    onChange={(e) =>
                      setReviewForm((p) => ({ ...p, recommendation: e.target.value }))
                    }
                  >
                    <option value="strong_yes">Strong Yes</option>
                    <option value="yes">Yes</option>
                    <option value="neutral">Neutral</option>
                    <option value="no">No</option>
                    <option value="strong_no">Strong No</option>
                  </Select>
                </div>
                <Textarea
                  id="review-notes"
                  label="Evaluation Notes"
                  rows={3}
                  value={reviewForm.privateNotes}
                  onChange={(e) => setReviewForm((p) => ({ ...p, privateNotes: e.target.value }))}
                />
                <label className="flex items-center gap-2 text-xs text-dark/80 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reviewForm.isSharedWithTeam}
                    onChange={(e) =>
                      setReviewForm((p) => ({ ...p, isSharedWithTeam: e.target.checked }))
                    }
                    className="h-4 w-4 accent-primary"
                  />
                  Share evaluation notes with hiring team
                </label>
                <Button type="submit" size="sm" loading={savingReview}>
                  <Star className="h-4 w-4" aria-hidden="true" />
                  Save Evaluation
                </Button>
              </form>

              {reviews.map((rev) => (
                <div key={rev.id} className="rounded-xl border border-dark/10 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-dark">{rev.reviewerName}</span>
                    <Badge variant="primary">
                      {rev.rating}/5 • {rev.recommendation}
                    </Badge>
                  </div>
                  {rev.privateNotes && <p className="mt-1.5 text-dark/75">{rev.privateNotes}</p>}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-6 lg:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle>Match &amp; Eligibility Snapshot</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="font-semibold">Total Score</span>
                <Badge variant="primary">{app.matchingSnapshot?.totalScore ?? 0}/100</Badge>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold">Eligibility</span>
                <Badge variant={app.eligibilitySnapshot?.isEligible ? 'success' : 'warning'}>
                  {app.eligibilitySnapshot?.isEligible ? 'Eligible' : 'With Warnings'}
                </Badge>
              </div>
              {app.eligibilitySnapshot?.warnings?.length > 0 && (
                <ul className="list-disc space-y-1 pl-4 text-amber-900">
                  {app.eligibilitySnapshot.warnings.map((w) => (
                    <li key={w.criterion}>{w.message}</li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center justify-between gap-2">
              <CardTitle>Interviews ({interviews.length})</CardTitle>
              {app.isActive &&
                !['rejected', 'hired', 'withdrawn'].includes(app.status) &&
                !interviews.some((iv) => iv.status === 'scheduled') && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setEditingInterview(null);
                      setScheduleModalOpen(true);
                    }}
                  >
                    <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    Schedule
                  </Button>
                )}
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {interviews.length === 0 ? (
                <p className="text-dark/65">No interviews scheduled for this candidate yet.</p>
              ) : (
                interviews.map((iv) => (
                  <div key={iv.id} className="space-y-2 rounded-xl border border-dark/10 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        variant={
                          iv.status === 'scheduled'
                            ? 'primary'
                            : iv.status === 'completed'
                              ? 'success'
                              : 'danger'
                        }
                      >
                        {iv.status}
                      </Badge>
                      <span className="text-dark/60">{iv.mode} • {iv.durationMinutes}m</span>
                    </div>
                    <p className="flex items-center gap-1 font-semibold text-dark">
                      <CalendarClock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      {formatDateTimeInZone(iv.scheduledAt, iv.timezone)}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {iv.status === 'scheduled' && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingInterview(iv);
                              setScheduleModalOpen(true);
                            }}
                          >
                            <Edit3 className="h-3 w-3" aria-hidden="true" />
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setCancelTarget(iv);
                              setCancelReason('');
                            }}
                          >
                            <XCircle className="h-3 w-3" aria-hidden="true" />
                            Cancel
                          </Button>
                        </>
                      )}
                      {iv.status !== 'cancelled' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setFeedbackInterview(iv)}
                        >
                          <MessageSquare className="h-3 w-3" aria-hidden="true" />
                          Feedback ({iv.feedbackCount || 0})
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Authorized Private Resume</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <Button
                variant="outline"
                className="w-full"
                loading={resumeLoading}
                onClick={handleAccessResume}
              >
                <FileLock2 className="h-4 w-4" aria-hidden="true" />
                Request Authorized Resume Access
              </Button>
              {resumeAccess && (
                <div className="space-y-2.5 rounded-xl border border-success/30 bg-success/10 p-3 text-dark">
                  <p className="font-semibold">
                    {resumeAccess.fileName} (v{resumeAccess.version})
                  </p>
                  <p className="opacity-80">{resumeAccess.deliveryNotice}</p>
                  {resumeAccess.downloadPath && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() =>
                        downloadAuthorizedAsset(resumeAccess.downloadPath, {
                          fallbackName: resumeAccess.fileName || 'resume.pdf',
                        }).catch((err) =>
                          setNotice({ variant: 'error', title: 'Download failed', text: err.message }),
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download / Open Resume
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>

      <Modal
        open={confirmModal}
        onClose={() => setConfirmModal(false)}
        title={`Confirm status change to "${APP_STATUS_BADGES[targetStatus]?.label || targetStatus}"?`}
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmModal(false)}>
              Cancel
            </Button>
            <Button loading={updatingStatus} onClick={handleStatusUpdate}>
              Confirm Status Update
            </Button>
          </>
        }
      >
        <p className="text-sm text-dark/75">
          This transition will be permanently recorded in the application&apos;s timeline and audit
          logs.
        </p>
      </Modal>

      {scheduleModalOpen && (
        <InterviewScheduleModal
          open={scheduleModalOpen}
          onClose={() => setScheduleModalOpen(false)}
          companyId={activeCompany.id}
          applicationId={applicationId}
          existingInterview={editingInterview}
          teamMembers={teamMembers}
          onSaved={async () => {
            setNotice({
              variant: 'success',
              title: editingInterview ? 'Interview updated' : 'Interview scheduled',
              text: 'Candidate notification has been queued.',
            });
            await reloadDetails(activeCompany.id);
          }}
        />
      )}

      {feedbackInterview && (
        <InterviewFeedbackModal
          open={Boolean(feedbackInterview)}
          onClose={() => setFeedbackInterview(null)}
          companyId={activeCompany.id}
          interview={feedbackInterview}
          onSaved={() => reloadDetails(activeCompany.id)}
        />
      )}

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Cancel Interview Slot?"
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelTarget(null)}>
              Keep Slot
            </Button>
            <Button
              variant="danger"
              loading={cancellingInterview}
              disabled={!cancelReason.trim()}
              onClick={async () => {
                setCancellingInterview(true);
                try {
                  await interviewsApi.cancelInterview(
                    activeCompany.id,
                    cancelTarget.id,
                    cancelReason.trim(),
                  );
                  setCancelTarget(null);
                  setNotice({
                    variant: 'success',
                    title: 'Interview cancelled',
                    text: 'Cancellation recorded and candidate notified.',
                  });
                  await reloadDetails(activeCompany.id);
                } catch (err) {
                  setNotice({ variant: 'error', title: 'Cancel failed', text: err.message });
                } finally {
                  setCancellingInterview(false);
                }
              }}
            >
              Confirm Cancellation
            </Button>
          </>
        }
      >
        <Input
          id="app-cancel-interview-reason"
          label="Cancellation Reason (Required)"
          required
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
        />
      </Modal>
    </>
  );
}
