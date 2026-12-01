import { Eye, Search, Users } from 'lucide-react';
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
import { recruiterApplicationsApi } from '../../../services/apiClient.js';
import { APP_STATUS_BADGES } from '../../applications/constants.js';
import { useRecruiterCompany } from '../hooks/useRecruiterCompany.js';

export function RecruiterCandidateSearchPage() {
  const { companies, activeCompany, selectedId, setSelectedId, loading, error } =
    useRecruiterCompany();
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [applicants, setApplicants] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!activeCompany?.id) return undefined;
    let active = true;
    recruiterApplicationsApi
      .list(activeCompany.id, { search: searchTerm, sort: 'score_desc', limit: 25 })
      .then((res) => {
        if (active) setApplicants(res?.applications || []);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [activeCompany?.id, searchTerm]);

  if (loading) return <LoadingSkeleton rows={4} />;

  if (!activeCompany) {
    return (
      <EmptyState
        icon={Users}
        title="No company workspace found"
        description={error || 'Join or create a company to search applicants across your job pipeline.'}
        actions={<Button to="/recruiter/company">Company Profile</Button>}
      />
    );
  }

  return (
    <>
      <PageHeader
        badge="Talent Discovery"
        badgeVariant="success"
        title="Applicant &amp; Candidate Search"
        description="Search candidates who applied to your company's open roles, ranked by deterministic match score while enforcing resume privacy boundaries."
        actions={
          companies.length > 1 && (
            <Select
              id="cand-search-company"
              aria-label="Select company"
              value={selectedId}
              onChange={(e) => {
                setBusy(true);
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

      <AlertBanner variant="warning" title="Resume Privacy Boundary Enforced">
        Candidate resumes remain private and are accessible strictly for candidates who have applied
        to one of your authorized company jobs.
      </AlertBanner>

      <Card>
        <CardContent className="p-4">
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              setBusy(true);
              setSearchTerm(searchInput.trim());
            }}
          >
            <div className="flex-1">
              <Input
                id="candidate-search-input"
                icon={Search}
                placeholder="Search applicants by name, email, headline, or skill..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
            <Button type="submit" size="sm">
              Search Applicants
            </Button>
          </form>
        </CardContent>
      </Card>

      {busy ? (
        <LoadingSkeleton rows={4} />
      ) : applicants.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No matching applicants found"
          description="Try broadening your search keyword or view your full applicant pipeline."
          actions={
            <Button to="/recruiter/applications" variant="outline">
              Open Applications Pipeline
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {applicants.map((app) => {
            const statusMeta = APP_STATUS_BADGES[app.status] || APP_STATUS_BADGES.applied;
            const snap = app.candidateSnapshot || {};
            return (
              <Card key={app.id}>
                <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-bold text-dark">
                        {snap.fullName || 'Applicant'}
                      </span>
                      <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                      <Badge variant="primary">
                        Match {app.matchingSnapshot?.totalScore ?? 0}/100
                      </Badge>
                    </div>
                    <p className="text-xs text-dark/70">
                      Applied for <strong>{app.jobSnapshot?.title}</strong> •{' '}
                      {snap.totalExperienceYears ?? 0} yrs exp •{' '}
                      {snap.currentLocation || 'Location unspecified'}
                    </p>
                  </div>
                  <Button to={`/recruiter/applications/${app.id}`} size="sm" variant="outline">
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Inspect Application
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
