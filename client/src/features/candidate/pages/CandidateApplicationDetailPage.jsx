import { ArrowLeft, CalendarClock, Clock, Download, FileText, MapPin, ShieldCheck, Video, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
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
} from '../../../components/ui/index.js';
import {
  candidateApplicationsApi,
  downloadAuthorizedAsset,
  interviewsApi,
} from '../../../services/apiClient.js';
import { formatDateTimeInZone, getLocalTimezone } from '../../../utils/timezone.js';
import { APP_STATUS_BADGES } from '../../applications/constants.js';

export function CandidateApplicationDetailPage() {
  const { applicationId } = useParams();
  const [application, setApplication] = useState(null);
  const [interviews, setInterviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const localTz = getLocalTimezone();

  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      candidateApplicationsApi.getDetails(applicationId),
      interviewsApi.listCandidateInterviews().catch(() => ({ interviews: [] })),
    ])
      .then(([appRes, intRes]) => {
        if (!active) return;
        setApplication(appRes.application);
        setInterviews(
          (intRes?.interviews || []).filter((iv) => iv.applicationId === applicationId),
        );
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
  }, [applicationId]);

  const handleWithdraw = async () => {
    if (!application) return;
    setWithdrawing(true);
    try {
      const res = await candidateApplicationsApi.withdraw(application.id, withdrawReason.trim());
      setApplication(res.application);
      setWithdrawOpen(false);
      setNotice({ variant: 'success', title: 'Application withdrawn', text: 'History updated.' });
    } catch (err) {
      setWithdrawOpen(false);
      setNotice({ variant: 'error', title: 'Withdrawal failed', text: err.message });
    } finally {
      setWithdrawing(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={5} />;

  if (error || !application) {
    return (
      <EmptyState
        title="Application not found"
        description={error || 'Unable to load this application.'}
        actions={<Button to="/candidate/applications">Back to My Applications</Button>}
      />
    );
  }

  const statusMeta = APP_STATUS_BADGES[application.status] || APP_STATUS_BADGES.applied;
  const canWithdraw =
    application.isActive && !['hired', 'rejected', 'withdrawn'].includes(application.status);

  return (
    <>
      <div className="flex items-center">
        <Button to="/candidate/applications" variant="ghost" size="sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to My Applications
        </Button>
      </div>

      <PageHeader
        badge={statusMeta.label}
        badgeVariant={statusMeta.variant}
        title={application.jobSnapshot?.title || 'Application Details'}
        description={`${application.jobSnapshot?.companyName || ''} • Submitted ${new Date(
          application.createdAt,
        ).toLocaleString()}`}
        actions={
          canWithdraw && (
            <Button variant="danger" size="sm" onClick={() => setWithdrawOpen(true)}>
              <XCircle className="h-4 w-4" aria-hidden="true" />
              Withdraw Application
            </Button>
          )
        }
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
              <CardTitle>Status History Timeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {(application.timeline || []).map((ev, idx) => (
                <div
                  key={`${ev.status}-${idx}`}
                  className="flex items-start justify-between gap-3 rounded-xl border border-dark/10 bg-background/50 p-3.5 text-sm"
                >
                  <div>
                    <p className="font-semibold text-dark">
                      {ev.previousStatus ? `${ev.previousStatus} → ${ev.status}` : ev.status}
                    </p>
                    {ev.note && <p className="mt-1 text-xs text-dark/70">{ev.note}</p>}
                  </div>
                  <span className="flex items-center gap-1 text-xs text-dark/60 shrink-0">
                    <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                    {new Date(ev.timestamp).toLocaleString()}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          {application.coverLetter && (
            <Card>
              <CardHeader>
                <CardTitle>Submitted Cover Letter</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-line text-sm text-dark/80">{application.coverLetter}</p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Interview Schedule ({interviews.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {interviews.length === 0 ? (
                <p className="text-sm text-dark/65">
                  No interview slot has been scheduled for this application yet.
                </p>
              ) : (
                interviews.map((iv) => (
                  <div
                    key={iv.id}
                    className="space-y-2 rounded-xl border border-dark/10 bg-background/50 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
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
                        <Badge variant="neutral">{iv.mode}</Badge>
                      </div>
                      <span className="text-dark/60">
                        <Clock className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                        {iv.durationMinutes} min
                      </span>
                    </div>
                    <p className="font-semibold text-dark">
                      {formatDateTimeInZone(iv.scheduledAt, iv.timezone)} ({iv.timezone})
                    </p>
                    {localTz && localTz !== iv.timezone && (
                      <p className="text-dark/60">
                        Local ({localTz}): {formatDateTimeInZone(iv.scheduledAt, localTz)}
                      </p>
                    )}
                    {iv.mode === 'online' && iv.meetingLink && (
                      <a
                        href={iv.meetingLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        <Video className="h-3.5 w-3.5" aria-hidden="true" />
                        Join Interview Meeting
                      </a>
                    )}
                    {iv.mode === 'in-person' && iv.physicalLocation && (
                      <p className="flex items-center gap-1 text-dark/75">
                        <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {iv.physicalLocation}
                      </p>
                    )}
                    {iv.instructions && (
                      <p className="text-dark/75">Instructions: {iv.instructions}</p>
                    )}
                    {iv.status === 'cancelled' && iv.cancelledReason && (
                      <p className="text-red-700">Cancellation reason: {iv.cancelledReason}</p>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-6 lg:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle>Eligibility &amp; Match Snapshot</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-dark">Match Score</span>
                <Badge variant="primary">
                  {application.matchingSnapshot?.totalScore ?? 0} / 100
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-dark">Eligibility</span>
                <Badge variant={application.eligibilitySnapshot?.isEligible ? 'success' : 'warning'}>
                  {application.eligibilitySnapshot?.isEligible ? 'Eligible' : 'With Warnings'}
                </Badge>
              </div>
              {application.eligibilitySnapshot?.warnings?.length > 0 && (
                <ul className="list-disc space-y-1 pl-4 text-amber-900">
                  {application.eligibilitySnapshot.warnings.map((w) => (
                    <li key={w.criterion}>{w.message}</li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Resume Snapshot (Immutable)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-dark/75">
              <p className="flex items-center gap-1.5 font-semibold text-dark">
                <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
                {application.resumeSnapshot?.fileName} (v{application.resumeSnapshot?.version})
              </p>
              <p className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
                Captured at submission; later resume replacements do not modify this record.
              </p>
              {application.resumeSnapshot?.downloadPath && (
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() =>
                    downloadAuthorizedAsset(application.resumeSnapshot.downloadPath, {
                      fallbackName: application.resumeSnapshot.fileName,
                    }).catch((err) =>
                      setNotice({ variant: 'error', title: 'Download failed', text: err.message }),
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download Submitted Snapshot
                </Button>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>

      <Modal
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        title="Confirm Application Withdrawal"
        footer={
          <>
            <Button variant="outline" onClick={() => setWithdrawOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" loading={withdrawing} onClick={handleWithdraw}>
              Confirm Withdrawal
            </Button>
          </>
        }
      >
        <Input
          id="detail-withdraw-reason"
          label="Reason (Optional)"
          value={withdrawReason}
          onChange={(e) => setWithdrawReason(e.target.value)}
        />
      </Modal>
    </>
  );
}
