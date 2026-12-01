import { CalendarClock, Clock, ExternalLink, MapPin, Video } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  LoadingSkeleton,
  PageHeader,
} from '../../../components/ui/index.js';
import { interviewsApi } from '../../../services/apiClient.js';
import { formatDateTimeInZone, getLocalTimezone } from '../../../utils/timezone.js';

const STATUS_META = {
  scheduled: { label: 'Scheduled', variant: 'primary' },
  completed: { label: 'Completed', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'danger' },
};

export function CandidateInterviewsPage() {
  const [interviews, setInterviews] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const localTz = getLocalTimezone();

  useEffect(() => {
    let active = true;
    interviewsApi
      .listCandidateInterviews({ status: statusFilter })
      .then((res) => {
        if (active) setInterviews(res.interviews || []);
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
  }, [statusFilter]);

  if (loading) return <LoadingSkeleton rows={4} />;

  return (
    <>
      <PageHeader
        badge="Fixed Interview Slots"
        title="My Interviews"
        description="View fixed interview slots scheduled by hiring teams. Interview confirmations and rescheduling are managed by the recruiter."
        actions={
          <div className="flex flex-wrap gap-2">
            {['', 'scheduled', 'completed', 'cancelled'].map((status) => (
              <Button
                key={status || 'all'}
                size="sm"
                variant={statusFilter === status ? 'primary' : 'outline'}
                onClick={() => {
                  setLoading(true);
                  setStatusFilter(status);
                }}
              >
                {status ? STATUS_META[status]?.label || status : 'All'}
              </Button>
            ))}
          </div>
        }
      />

      {error && (
        <AlertBanner variant="error" title="Unable to load interviews">
          {error}
        </AlertBanner>
      )}

      {interviews.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No interviews scheduled"
          description="When a recruiter proposes an interview slot for one of your active applications, it will appear here with meeting details."
          actions={
            <Button to="/candidate/applications" variant="outline">
              View My Applications
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {interviews.map((iv) => {
            const meta = STATUS_META[iv.status] || { label: iv.status, variant: 'neutral' };
            return (
              <Card key={iv.id}>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                        <Badge variant="neutral">{iv.mode === 'online' ? 'Online' : 'In-Person'}</Badge>
                        <span className="text-xs font-medium text-dark/60">Slot Rev #{iv.revision}</span>
                      </div>
                      <h2 className="mt-2 font-display text-lg font-bold text-dark">{iv.jobTitle}</h2>
                      <p className="text-sm text-dark/70">{iv.companyName}</p>
                    </div>
                    <Link
                      to={`/candidate/applications/${iv.applicationId}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-dark/15 px-3 py-1.5 text-xs font-semibold text-dark transition hover:border-primary/40 hover:text-primary"
                    >
                      Application Details
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>

                  <div className="grid gap-3 rounded-xl border border-dark/10 bg-background/60 p-3.5 text-xs sm:grid-cols-2">
                    <div>
                      <p className="font-semibold text-dark">
                        Scheduled Time ({iv.timezone})
                      </p>
                      <p className="mt-1 flex items-center gap-1.5 text-dark/80">
                        <CalendarClock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {formatDateTimeInZone(iv.scheduledAt, iv.timezone)}
                      </p>
                      {localTz && localTz !== iv.timezone && (
                        <p className="mt-1 text-dark/60">
                          Your local time ({localTz}): {formatDateTimeInZone(iv.scheduledAt, localTz)}
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="font-semibold text-dark">Duration &amp; Venue</p>
                      <p className="mt-1 flex items-center gap-1.5 text-dark/80">
                        <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {iv.durationMinutes} minutes
                      </p>
                      {iv.mode === 'online' && iv.meetingLink && (
                        <a
                          href={iv.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                        >
                          <Video className="h-3.5 w-3.5" aria-hidden="true" />
                          Join Meeting Link
                        </a>
                      )}
                      {iv.mode === 'in-person' && iv.physicalLocation && (
                        <p className="mt-1 flex items-center gap-1.5 text-dark/80">
                          <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          {iv.physicalLocation}
                        </p>
                      )}
                    </div>
                  </div>

                  {iv.instructions && (
                    <p className="text-xs leading-relaxed text-dark/75">
                      <span className="font-semibold text-dark">Instructions:</span> {iv.instructions}
                    </p>
                  )}

                  {iv.status === 'cancelled' && iv.cancelledReason && (
                    <AlertBanner variant="warning" title="Cancellation Reason">
                      {iv.cancelledReason}
                    </AlertBanner>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
