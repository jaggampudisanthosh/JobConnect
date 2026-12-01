import { ChevronLeft, ChevronRight, Eye, FileLock2, Search, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  LoadingSkeleton,
  PageHeader,
  Select,
} from '../../../components/ui/index.js';
import { recruiterApplicationsApi, recruiterJobsApi } from '../../../services/apiClient.js';
import { APP_STATUS_BADGES } from '../../applications/constants.js';
import { useRecruiterCompany } from '../hooks/useRecruiterCompany.js';

export function RecruiterApplicationsPage() {
  const { companies, activeCompany, selectedId, setSelectedId, loading, error } =
    useRecruiterCompany();

  const [jobs, setJobs] = useState([]);
  const [filters, setFilters] = useState({
    jobId: '',
    status: '',
    isEligible: '',
    search: '',
    dateFrom: '',
    sort: 'score_desc',
    page: 1,
  });

  const [applications, setApplications] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1 });
  const [appsLoading, setAppsLoading] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!activeCompany?.id) return;
    let active = true;
    recruiterJobsApi
      .list(activeCompany.id)
      .then((res) => {
        if (active) setJobs(res.jobs || []);
      })
      .catch(() => {
        if (active) setJobs([]);
      });
    return () => {
      active = false;
    };
  }, [activeCompany?.id]);

  useEffect(() => {
    if (!activeCompany?.id) return;
    let active = true;
    recruiterApplicationsApi
      .list(activeCompany.id, filters)
      .then((res) => {
        if (!active) return;
        setApplications(res.applications || []);
        setPagination(res.pagination || { page: 1, limit: 12, total: 0, totalPages: 1 });
        setNotice(null);
      })
      .catch((err) => {
        if (active) {
          setNotice({ variant: 'error', title: 'Failed to load applications', text: err.message });
        }
      })
      .finally(() => {
        if (active) setAppsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeCompany?.id, filters]);

  const updateFilter = (field, value) => {
    setAppsLoading(true);
    setFilters((prev) => ({
      ...prev,
      [field]: value,
      page: field === 'page' ? value : 1,
    }));
  };

  return (
    <>
      <PageHeader
        badge="Applicant Tracking"
        badgeVariant="success"
        title="Applications & Applicant Review"
        description="Review candidates, inspect 100-point match breakdowns and eligibility snapshots, access authorized resumes, and advance pipeline stages."
        actions={
          companies.length > 1 && (
            <Select
              id="apps-company-switcher"
              aria-label="Select company"
              value={selectedId}
              onChange={(e) => {
                setAppsLoading(true);
                setSelectedId(e.target.value);
              }}
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )
        }
      />

      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      {activeCompany?.membershipRole === 'hiring_manager' ? (
        <AlertBanner variant="info" title="Hiring Manager Scope">
          As a Hiring Manager, you can view and review applications strictly for jobs assigned to
          you.
        </AlertBanner>
      ) : (
        <AlertBanner variant="success" title="Authorized Resume Access">
          Resume metadata and downloads are authorized exclusively on the backend per company and
          job assignment.
        </AlertBanner>
      )}

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <Input
              id="app-search"
              icon={Search}
              placeholder="Search candidate name, email, skill..."
              value={filters.search}
              onChange={(e) => updateFilter('search', e.target.value)}
            />
          </div>

          <Select
            id="app-job-filter"
            aria-label="Filter by job"
            value={filters.jobId}
            onChange={(e) => updateFilter('jobId', e.target.value)}
          >
            <option value="">All Accessible Jobs</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </Select>

          <Select
            id="app-stage-filter"
            aria-label="Filter by stage"
            value={filters.status}
            onChange={(e) => updateFilter('status', e.target.value)}
          >
            <option value="">All Pipeline Stages</option>
            <option value="applied">Applied</option>
            <option value="under_review">Under Review</option>
            <option value="shortlisted">Shortlisted</option>
            <option value="interview_scheduled">Interview Scheduled</option>
            <option value="offered">Offered</option>
            <option value="hired">Hired</option>
            <option value="rejected">Rejected</option>
            <option value="withdrawn">Withdrawn</option>
          </Select>

          <Select
            id="app-eligibility-filter"
            aria-label="Filter by eligibility"
            value={filters.isEligible}
            onChange={(e) => updateFilter('isEligible', e.target.value)}
          >
            <option value="">All Eligibility</option>
            <option value="true">Eligible Only</option>
            <option value="false">With Warnings</option>
          </Select>

          <Select
            id="app-sort"
            aria-label="Sort applicants"
            value={filters.sort}
            onChange={(e) => updateFilter('sort', e.target.value)}
          >
            <option value="score_desc">Sort: Highest Match Score</option>
            <option value="newest">Sort: Most Recent</option>
            <option value="oldest">Sort: Oldest First</option>
          </Select>
        </CardContent>
      </Card>

      {loading || appsLoading ? (
        <LoadingSkeleton rows={4} />
      ) : !activeCompany ? (
        <EmptyState
          icon={Users}
          title="No company membership found"
          description="Join or create a company to review applications."
        />
      ) : applications.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No applications match these filters"
          description="Submitted candidate applications for your accessible jobs will appear here."
          actions={
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-dark/65">
              <FileLock2 className="h-4 w-4 text-primary" aria-hidden="true" />
              Protected by backend resume authorization
            </span>
          }
        />
      ) : (
        <div className="space-y-4">
          {applications.map((app) => {
            const statusMeta = APP_STATUS_BADGES[app.status] || APP_STATUS_BADGES.applied;
            return (
              <Card key={app.id}>
                <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-dark">
                        {app.candidateProfileSnapshot?.fullName || 'Candidate'}
                      </h2>
                      <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                      <Badge variant="primary">
                        Match: {app.matchingSnapshot?.totalScore ?? 0}/100
                      </Badge>
                      <Badge variant={app.eligibilitySnapshot?.isEligible ? 'success' : 'warning'}>
                        {app.eligibilitySnapshot?.isEligible ? 'Eligible' : 'Warning'}
                      </Badge>
                    </div>
                    <p className="text-xs text-dark/70">
                      Role: <strong>{app.jobSnapshot?.title}</strong> •{' '}
                      {app.candidateProfileSnapshot?.email} • Submitted{' '}
                      {new Date(app.createdAt).toLocaleDateString()}
                    </p>
                  </div>

                  <Button to={`/recruiter/applications/${app.id}`} size="sm" variant="outline">
                    <Eye className="h-4 w-4" aria-hidden="true" />
                    Review Applicant
                  </Button>
                </CardContent>
              </Card>
            );
          })}

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={filters.page <= 1}
                onClick={() => updateFilter('page', filters.page - 1)}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </Button>
              <span className="text-xs font-semibold text-dark/70">
                Page {pagination.page} / {pagination.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={filters.page >= pagination.totalPages}
                onClick={() => updateFilter('page', filters.page + 1)}
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
