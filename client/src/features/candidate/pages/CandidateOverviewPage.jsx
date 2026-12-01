import {
  Bookmark,
  CalendarClock,
  FileText,
  GitCompareArrows,
  Send,
  Sparkles,
  User,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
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
  PageHeader,
} from '../../../components/ui/index.js';
import {
  candidateApplicationsApi,
  candidateMatchingApi,
  candidateMediaApi,
  interviewsApi,
  savedSearchesApi,
} from '../../../services/apiClient.js';
import { APP_STATUS_BADGES } from '../../applications/constants.js';

export function CandidateOverviewPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      candidateMediaApi.getProfile().catch(() => null),
      candidateMediaApi.listResumes().catch(() => ({ resumes: [] })),
      candidateApplicationsApi.listMine({ limit: 5 }).catch(() => ({ applications: [], pagination: { total: 0 } })),
      savedSearchesApi.list().catch(() => ({ savedSearches: [] })),
      candidateMatchingApi.getRecommendations({ limit: 5 }).catch(() => ({ recommendations: [] })),
      interviewsApi.listCandidateInterviews({ status: 'scheduled' }).catch(() => ({ interviews: [] })),
    ])
      .then(([profileRes, resumesRes, appsRes, savedRes, recsRes, ivRes]) => {
        if (!active) return;
        setData({
          profile: profileRes?.profile || null,
          resumes: resumesRes?.resumes || [],
          applications: appsRes?.applications || [],
          applicationsTotal: appsRes?.pagination?.total ?? (appsRes?.applications || []).length,
          savedSearches: savedRes?.savedSearches || [],
          recommendations: recsRes?.recommendations || [],
          upcomingInterviews: ivRes?.interviews || [],
        });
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
  }, []);

  if (loading) return <LoadingSkeleton rows={4} />;

  const completeness = data?.profile?.profileCompleteness ?? 0;
  const activeApps = (data?.applications || []).filter((a) => a.isActive).length;
  const activeResumes = (data?.resumes || []).filter((r) => r.isActive);

  const cards = [
    {
      label: 'Profile Completion',
      icon: User,
      value: `${completeness}%`,
      helper: data?.profile?.headline || 'Complete profile for sharper match scoring',
      to: '/candidate/profile',
    },
    {
      label: 'Submitted Applications',
      icon: Send,
      value: String(data?.applicationsTotal ?? 0),
      helper: `${activeApps} active in recent pipeline`,
      to: '/candidate/applications',
    },
    {
      label: 'Saved Search Alerts',
      icon: Bookmark,
      value: String(data?.savedSearches?.length ?? 0),
      helper: `${(data?.savedSearches || []).filter((s) => s.alertEnabled).length} active job alerts`,
      to: '/candidate/saved-jobs',
    },
    {
      label: 'Matched Recommendations',
      icon: Sparkles,
      value: String(data?.recommendations?.length ?? 0),
      helper: 'Deterministic 100-pt skill & eligibility engine',
      to: '/candidate/recommendations',
    },
  ];

  return (
    <>
      <PageHeader
        badge="Candidate Workspace"
        title="Candidate Overview"
        description="Track profile readiness, private resume status, personalized matches, upcoming interviews, and application progress."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button to="/jobs" size="sm">
              Find Jobs
            </Button>
            <Button to="/candidate/profile" variant="outline" size="sm">
              Edit Profile
            </Button>
          </div>
        }
      />

      {error && (
        <AlertBanner variant="error" title="Overview load failed">
          {error}
        </AlertBanner>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((slot) => {
          const Icon = slot.icon;
          return (
            <Link key={slot.label} to={slot.to} className="block">
              <Card hover>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-dark/65">{slot.label}</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-3 font-display text-2xl font-bold text-dark">{slot.value}</p>
                  <p className="mt-1 truncate text-xs text-dark/60">{slot.helper}</p>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Recent Applications</CardTitle>
            <Button to="/candidate/applications" variant="ghost" size="sm">
              View All
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {(data?.applications || []).length === 0 ? (
              <EmptyState
                icon={Send}
                title="No applications submitted yet"
                description="Browse approved open roles from verified employers and apply with an active resume."
                actions={
                  <Button to="/jobs" size="sm" variant="outline">
                    Browse Jobs
                  </Button>
                }
                className="py-6"
              />
            ) : (
              data.applications.map((app) => {
                const statusMeta = APP_STATUS_BADGES[app.status] || APP_STATUS_BADGES.applied;
                return (
                  <Link
                    key={app.id}
                    to={`/candidate/applications/${app.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-dark/10 bg-background/50 p-3 text-xs transition hover:border-primary/40"
                  >
                    <div>
                      <p className="font-semibold text-dark">{app.jobSnapshot?.title}</p>
                      <p className="text-dark/65">{app.jobSnapshot?.companyName}</p>
                    </div>
                    <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Resume &amp; Interview Readiness</CardTitle>
            <Button to="/candidate/resume" variant="ghost" size="sm">
              Manage Resume
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-xl border border-dark/10 bg-background/50 p-4 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-semibold text-dark">
                  <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
                  Active Resume Versions
                </span>
                <Badge variant={activeResumes.length > 0 ? 'success' : 'warning'}>
                  {activeResumes.length > 0 ? `${activeResumes.length} ready` : 'None uploaded'}
                </Badge>
              </div>
              <p className="text-dark/70">
                Resumes are stored privately in Cloudinary and accessible solely to employers for
                roles you apply to.
              </p>
            </div>

            <div className="rounded-xl border border-dark/10 bg-background/50 p-4 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-semibold text-dark">
                  <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" />
                  Upcoming Scheduled Interviews
                </span>
                <Badge variant="primary">{data?.upcomingInterviews?.length ?? 0}</Badge>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button to="/candidate/interviews" size="sm" variant="outline">
                  View Interviews
                </Button>
                <Button to="/candidate/skill-gaps" size="sm" variant="outline">
                  <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
                  Skill Gaps
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
