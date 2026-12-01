import {
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Edit3,
  MapPin,
  MessageSquare,
  Users,
  Video,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
import {
  companyApi,
  interviewsApi,
  recruiterApplicationsApi,
} from '../../../services/apiClient.js';
import { formatDateTimeInZone, getLocalTimezone } from '../../../utils/timezone.js';
import { InterviewFeedbackModal } from '../components/InterviewFeedbackModal.jsx';
import { InterviewScheduleModal } from '../components/InterviewScheduleModal.jsx';
import { useRecruiterCompany } from '../hooks/useRecruiterCompany.js';

const STATUS_BADGES = {
  scheduled: { label: 'Scheduled', variant: 'primary' },
  completed: { label: 'Completed', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'danger' },
};

export function RecruiterInterviewsPage() {
  const { companies, activeCompany, selectedId, setSelectedId, loading, error } =
    useRecruiterCompany();
  const [interviews, setInterviews] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [eligibleApps, setEligibleApps] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [listLoading, setListLoading] = useState(false);
  const [notice, setNotice] = useState(null);

  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [editingInterview, setEditingInterview] = useState(null);
  const [feedbackInterview, setFeedbackInterview] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const localTz = getLocalTimezone();

  const reloadInterviews = useCallback(
    async (companyId, filterVal) => {
      const res = await interviewsApi.listCompanyInterviews(companyId, { status: filterVal });
      setInterviews(res.interviews || []);
    },
    [],
  );

  useEffect(() => {
    if (!activeCompany?.id) return undefined;
    let active = true;
    Promise.all([
      interviewsApi.listCompanyInterviews(activeCompany.id, { status: statusFilter }),
      companyApi.getTeam(activeCompany.id).catch(() => ({ members: [] })),
      recruiterApplicationsApi
        .list(activeCompany.id, { limit: 50 })
        .catch(() => ({ applications: [] })),
    ])
      .then(([intRes, teamRes, appRes]) => {
        if (!active) return;
        setInterviews(intRes.interviews || []);
        setTeamMembers(teamRes?.members || []);
        setEligibleApps(
          (appRes?.applications || []).filter(
            (a) => a.isActive && !['rejected', 'hired', 'withdrawn'].includes(a.status),
          ),
        );
      })
      .catch((err) => {
        if (active) setNotice({ variant: 'error', title: 'Load failed', text: err.message });
      })
      .finally(() => {
        if (active) setListLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeCompany?.id, statusFilter]);

  const handleMarkCompleted = async (interview) => {
    if (!activeCompany?.id) return;
    try {
      await interviewsApi.updateInterview(activeCompany.id, interview.id, {
        status: 'completed',
      });
      setNotice({
        variant: 'success',
        title: 'Interview completed',
        text: `Marked interview with ${interview.candidateName} as completed.`,
      });
      await reloadInterviews(activeCompany.id, statusFilter);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Update failed', text: err.message });
    }
  };

  const handleCancelSubmit = async () => {
    if (!activeCompany?.id || !cancelTarget) return;
    setCancelling(true);
    try {
      await interviewsApi.cancelInterview(activeCompany.id, cancelTarget.id, cancelReason.trim());
      setCancelTarget(null);
      setCancelReason('');
      setNotice({
        variant: 'success',
        title: 'Interview cancelled',
        text: 'Candidate and hiring team notifications have been sent.',
      });
      await reloadInterviews(activeCompany.id, statusFilter);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Cancel failed', text: err.message });
    } finally {
      setCancelling(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;

  if (!activeCompany) {
    return (
      <EmptyState
        icon={CalendarClock}
        title="No company workspace found"
        description={error || 'Create or join a company to schedule candidate interviews.'}
        actions={<Button to="/recruiter/company">Go to Company Profile</Button>}
      />
    );
  }

  return (
    <>
      <PageHeader
        badge="Single Fixed-Slot Scheduling"
        badgeVariant="success"
        title="Interview Management"
        description="Schedule single fixed interview slots, update or cancel with reason, assign company interviewers, and record private evaluation feedback."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {companies.length > 1 && (
              <Select
                id="interviews-company-select"
                aria-label="Select company"
                value={selectedId}
                onChange={(e) => {
                  setListLoading(true);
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
            <Button
              size="sm"
              disabled={eligibleApps.length === 0}
              onClick={() => {
                setEditingInterview(null);
                setScheduleOpen(true);
              }}
            >
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              Schedule Interview
            </Button>
          </div>
        }
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      <div className="flex flex-wrap gap-2">
        {['', 'scheduled', 'completed', 'cancelled'].map((status) => (
          <Button
            key={status || 'all'}
            size="sm"
            variant={statusFilter === status ? 'primary' : 'outline'}
            onClick={() => {
              setListLoading(true);
              setStatusFilter(status);
            }}
          >
            {status ? STATUS_BADGES[status]?.label || status : 'All Interviews'}
          </Button>
        ))}
      </div>

      {listLoading ? (
        <LoadingSkeleton rows={4} />
      ) : interviews.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No interviews found"
          description={
            eligibleApps.length > 0
              ? 'Use "Schedule Interview" above or open an applicant detail page to propose a fixed slot.'
              : 'Shortlist an active application before scheduling an interview.'
          }
          actions={
            eligibleApps.length > 0 ? (
              <Button
                onClick={() => {
                  setEditingInterview(null);
                  setScheduleOpen(true);
                }}
              >
                Schedule First Interview
              </Button>
            ) : (
              <Button to="/recruiter/applications" variant="outline">
                View Applications
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          {interviews.map((iv) => {
            const meta = STATUS_BADGES[iv.status] || { label: iv.status, variant: 'neutral' };
            return (
              <Card key={iv.id}>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                        <Badge variant="neutral">{iv.mode === 'online' ? 'Online' : 'In-Person'}</Badge>
                        <span className="text-xs text-dark/60">Rev #{iv.revision}</span>
                      </div>
                      <h2 className="mt-2 font-display text-lg font-bold text-dark">
                        {iv.candidateName} — {iv.jobTitle}
                      </h2>
                      <p className="text-xs text-dark/65">{iv.candidateEmail}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        to={`/recruiter/applications/${iv.applicationId}`}
                        className="inline-flex items-center rounded-xl border border-dark/15 px-3 py-1.5 text-xs font-semibold text-dark transition hover:border-primary/40 hover:text-primary"
                      >
                        View Application
                      </Link>
                      {iv.status === 'scheduled' && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingInterview(iv);
                              setScheduleOpen(true);
                            }}
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit Slot
                          </Button>
                          <Button
                            size="sm"
                            variant="success"
                            onClick={() => handleMarkCompleted(iv)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Complete
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setCancelTarget(iv);
                              setCancelReason('');
                            }}
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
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
                          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                          Feedback ({iv.feedbackCount || 0})
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-3 rounded-xl border border-dark/10 bg-background/60 p-3.5 text-xs sm:grid-cols-3">
                    <div>
                      <p className="font-semibold text-dark">Scheduled Time ({iv.timezone})</p>
                      <p className="mt-1 flex items-center gap-1 text-dark/80">
                        <CalendarClock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {formatDateTimeInZone(iv.scheduledAt, iv.timezone)}
                      </p>
                      {localTz && localTz !== iv.timezone && (
                        <p className="mt-1 text-dark/60">
                          Local ({localTz}): {formatDateTimeInZone(iv.scheduledAt, localTz)}
                        </p>
                      )}
                    </div>

                    <div>
                      <p className="font-semibold text-dark">Duration &amp; Venue</p>
                      <p className="mt-1 flex items-center gap-1 text-dark/80">
                        <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {iv.durationMinutes} min
                      </p>
                      {iv.mode === 'online' && iv.meetingLink && (
                        <a
                          href={iv.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                        >
                          <Video className="h-3.5 w-3.5" aria-hidden="true" />
                          Meeting Link
                        </a>
                      )}
                      {iv.mode === 'in-person' && iv.physicalLocation && (
                        <p className="mt-1 flex items-center gap-1 text-dark/80">
                          <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          {iv.physicalLocation}
                        </p>
                      )}
                    </div>

                    <div>
                      <p className="font-semibold text-dark">Interviewers</p>
                      <p className="mt-1 flex items-center gap-1 text-dark/80">
                        <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {iv.interviewers?.length
                          ? iv.interviewers.map((m) => m.name).join(', ')
                          : 'Not specified'}
                      </p>
                    </div>
                  </div>

                  {iv.instructions && (
                    <p className="text-xs text-dark/75">
                      <span className="font-semibold text-dark">Instructions:</span> {iv.instructions}
                    </p>
                  )}

                  {iv.status === 'cancelled' && iv.cancelledReason && (
                    <AlertBanner variant="warning" title="Cancelled">
                      Reason: {iv.cancelledReason}
                    </AlertBanner>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {scheduleOpen && (
        <InterviewScheduleModal
          open={scheduleOpen}
          onClose={() => setScheduleOpen(false)}
          companyId={activeCompany.id}
          applications={eligibleApps}
          existingInterview={editingInterview}
          teamMembers={teamMembers}
          onSaved={async () => {
            setNotice({
              variant: 'success',
              title: editingInterview ? 'Interview slot updated' : 'Interview scheduled',
              text: 'Candidate and interviewer notifications dispatched.',
            });
            await reloadInterviews(activeCompany.id, statusFilter);
          }}
        />
      )}

      {feedbackInterview && (
        <InterviewFeedbackModal
          open={Boolean(feedbackInterview)}
          onClose={() => setFeedbackInterview(null)}
          companyId={activeCompany.id}
          interview={feedbackInterview}
          onSaved={() => reloadInterviews(activeCompany.id, statusFilter)}
        />
      )}

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={`Cancel interview with ${cancelTarget?.candidateName || 'Candidate'}?`}
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelTarget(null)}>
              Keep Slot
            </Button>
            <Button
              variant="danger"
              loading={cancelling}
              disabled={!cancelReason.trim()}
              onClick={handleCancelSubmit}
            >
              Confirm Cancellation
            </Button>
          </>
        }
      >
        <Input
          id="cancel-interview-reason"
          label="Cancellation Reason (Required)"
          required
          placeholder="e.g. Role filled or rescheduling with hiring manager"
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
        />
      </Modal>
    </>
  );
}
