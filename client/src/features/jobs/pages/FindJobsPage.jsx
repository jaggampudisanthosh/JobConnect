import {
  BellPlus,
  Briefcase,
  Building2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Filter,
  MapPin,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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
import { publicJobsApi, savedSearchesApi } from '../../../services/apiClient.js';
import { useAuth } from '../../auth/context/authContext.js';

const formatSalary = (salaryRange) => {
  if (!salaryRange || (salaryRange.min == null && salaryRange.max == null)) return null;
  const currency = salaryRange.currency || 'INR';
  const minStr = salaryRange.min != null ? salaryRange.min.toLocaleString() : '';
  const maxStr = salaryRange.max != null ? salaryRange.max.toLocaleString() : '';
  const range = minStr && maxStr ? `${minStr} – ${maxStr}` : minStr || maxStr;
  return `${currency} ${range} / ${salaryRange.period || 'yearly'}`;
};

export function FindJobsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const [savingAlert, setSavingAlert] = useState(false);
  const [alertNotice, setAlertNotice] = useState(null);

  const [keyword, setKeyword] = useState(searchParams.get('q') || '');
  const [location, setLocation] = useState(searchParams.get('location') || '');
  const [workMode, setWorkMode] = useState(searchParams.get('mode') || '');
  const [jobType, setJobType] = useState(searchParams.get('type') || '');
  const [experience, setExperience] = useState(searchParams.get('exp') || '');
  const [skills, setSkills] = useState(searchParams.get('skills') || '');
  const [minSalary, setMinSalary] = useState(searchParams.get('minSalary') || '');
  const [sortBy, setSortBy] = useState(searchParams.get('sort') || 'newest');

  const currentPage = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);

  const [jobs, setJobs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const queryKey = searchParams.toString();

  useEffect(() => {
    let active = true;
    publicJobsApi
      .search({
        q: searchParams.get('q') || '',
        location: searchParams.get('location') || '',
        workMode: searchParams.get('mode') || '',
        jobType: searchParams.get('type') || '',
        experienceLevel: searchParams.get('exp') || '',
        skills: searchParams.get('skills') || '',
        minSalary: searchParams.get('minSalary') || '',
        sort: searchParams.get('sort') || 'newest',
        page: searchParams.get('page') || '1',
      })
      .then((res) => {
        if (!active) return;
        setJobs(res.jobs || []);
        setPagination(res.pagination || { page: 1, limit: 12, total: 0, totalPages: 1 });
        setError('');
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
  }, [queryKey, searchParams]);

  const applyFilters = (event) => {
    event?.preventDefault();
    setLoading(true);
    const next = new URLSearchParams();
    if (keyword.trim()) next.set('q', keyword.trim());
    if (location.trim()) next.set('location', location.trim());
    if (workMode) next.set('mode', workMode);
    if (jobType) next.set('type', jobType);
    if (experience) next.set('exp', experience);
    if (skills.trim()) next.set('skills', skills.trim());
    if (minSalary.trim()) next.set('minSalary', minSalary.trim());
    if (sortBy && sortBy !== 'newest') next.set('sort', sortBy);
    setSearchParams(next);
  };

  const resetFilters = () => {
    setLoading(true);
    setKeyword('');
    setLocation('');
    setWorkMode('');
    setJobType('');
    setExperience('');
    setSkills('');
    setMinSalary('');
    setSortBy('newest');
    setSearchParams({});
  };

  const goToPage = (pageNum) => {
    setLoading(true);
    const next = new URLSearchParams(searchParams);
    next.set('page', String(pageNum));
    setSearchParams(next);
  };

  const activeFilters = [
    searchParams.get('q') && `Keyword: ${searchParams.get('q')}`,
    searchParams.get('location') && `Location: ${searchParams.get('location')}`,
    searchParams.get('mode') && `Arrangement: ${searchParams.get('mode')}`,
    searchParams.get('type') && `Type: ${searchParams.get('type')}`,
    searchParams.get('exp') && `Experience: ${searchParams.get('exp')}`,
    searchParams.get('skills') && `Skills: ${searchParams.get('skills')}`,
    searchParams.get('minSalary') && `Min Salary: ${searchParams.get('minSalary')}`,
  ].filter(Boolean);

  const handleSaveSearchAlert = async () => {
    setSavingAlert(true);
    setAlertNotice(null);
    const labelParts = [keyword.trim(), location.trim(), workMode, jobType, experience].filter(Boolean);
    const name = labelParts.length ? labelParts.join(' • ').slice(0, 95) : 'All Open Verified Jobs';
    try {
      await savedSearchesApi.create({
        name,
        alertEnabled: true,
        filters: {
          keyword: keyword.trim(),
          location: location.trim(),
          workMode,
          jobType,
          experienceLevel: experience,
        },
      });
      setAlertNotice({
        variant: 'success',
        title: 'Search alert saved',
        text: `Saved "${name}". Manage alerts in Candidate -> Saved Jobs.`,
      });
    } catch (err) {
      setAlertNotice({ variant: 'error', title: 'Could not save search', text: err.message });
    } finally {
      setSavingAlert(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <PageHeader
        badge="Public Job Discovery"
        title="Find Jobs"
        description="Search open, approved opportunities exclusively from Admin-verified employers."
        actions={
          user?.role === 'candidate' ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" loading={savingAlert} onClick={handleSaveSearchAlert}>
                <BellPlus className="h-4 w-4" aria-hidden="true" />
                Save Search Alert
              </Button>
              <Button to="/candidate/saved-jobs" variant="outline" size="sm">
                Manage Alerts
              </Button>
            </div>
          ) : (
            <Button to="/register/candidate" variant="outline" size="sm">
              Create Candidate Profile
            </Button>
          )
        }
      />

      {alertNotice && (
        <AlertBanner variant={alertNotice.variant} title={alertNotice.title}>
          {alertNotice.text}
        </AlertBanner>
      )}

      {error && (
        <AlertBanner variant="error" title="Unable to load jobs">
          {error}
        </AlertBanner>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <aside className="lg:col-span-4 xl:col-span-3">
          <Card>
            <CardContent>
              <div className="flex items-center justify-between border-b border-dark/10 pb-3">
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-dark">
                  <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
                  Filters
                </h2>
                {activeFilters.length > 0 && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Reset
                  </button>
                )}
              </div>

              <form onSubmit={applyFilters} className="mt-4 space-y-4">
                <Input
                  id="jobs-location"
                  label="Location"
                  placeholder="e.g. Bengaluru, Remote"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />

                <Select
                  id="jobs-type"
                  label="Job Type"
                  value={jobType}
                  onChange={(e) => setJobType(e.target.value)}
                >
                  <option value="">All Job Types</option>
                  <option value="full-time">Full-time</option>
                  <option value="part-time">Part-time</option>
                  <option value="internship">Internship</option>
                  <option value="contract">Contract</option>
                  <option value="remote">Remote</option>
                </Select>

                <Select
                  id="jobs-experience"
                  label="Experience Level"
                  value={experience}
                  onChange={(e) => setExperience(e.target.value)}
                >
                  <option value="">Any Experience</option>
                  <option value="fresher">Fresher</option>
                  <option value="junior">Junior</option>
                  <option value="mid">Mid-level</option>
                  <option value="senior">Senior</option>
                </Select>

                <Select
                  id="jobs-mode"
                  label="Work Arrangement"
                  value={workMode}
                  onChange={(e) => setWorkMode(e.target.value)}
                >
                  <option value="">Any Arrangement</option>
                  <option value="remote">Remote</option>
                  <option value="hybrid">Hybrid</option>
                  <option value="onsite">On-site</option>
                </Select>

                <Input
                  id="jobs-skills"
                  label="Skills (Comma-separated)"
                  placeholder="React, Node.js, MongoDB"
                  value={skills}
                  onChange={(e) => setSkills(e.target.value)}
                />

                <Input
                  id="jobs-min-salary"
                  type="number"
                  min="0"
                  label="Min Salary (INR)"
                  placeholder="e.g. 600000"
                  value={minSalary}
                  onChange={(e) => setMinSalary(e.target.value)}
                />

                <Button type="submit" className="w-full">
                  <Filter className="h-4 w-4" aria-hidden="true" />
                  Apply Filters
                </Button>
              </form>
            </CardContent>
          </Card>
        </aside>

        <div className="space-y-5 lg:col-span-8 xl:col-span-9">
          <Card>
            <CardContent className="p-4 sm:p-5">
              <form onSubmit={applyFilters} className="flex flex-col gap-3 sm:flex-row">
                <div className="flex-1">
                  <Input
                    id="jobs-keyword"
                    icon={Search}
                    placeholder="Search by job title, skill, company, or keyword..."
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                  />
                </div>
                <div className="sm:w-52">
                  <Select
                    id="jobs-sort"
                    aria-label="Sort results"
                    value={sortBy}
                    onChange={(e) => {
                      const value = e.target.value;
                      setLoading(true);
                      setSortBy(value);
                      const next = new URLSearchParams(searchParams);
                      if (value === 'newest') next.delete('sort');
                      else next.set('sort', value);
                      next.delete('page');
                      setSearchParams(next);
                    }}
                  >
                    <option value="newest">Sort: Newest First</option>
                    <option value="salary_desc">Sort: Highest Salary</option>
                    <option value="salary_asc">Sort: Lowest Salary</option>
                    <option value="deadline_asc">Sort: Soonest Deadline</option>
                  </Select>
                </div>
                <Button type="submit">Search</Button>
              </form>

              {activeFilters.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-dark/10 pt-3">
                  <span className="text-xs font-medium text-dark/60">Active:</span>
                  {activeFilters.map((filterLabel) => (
                    <Badge key={filterLabel} variant="primary">
                      {filterLabel}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : jobs.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              statusBadge="0 Matching Jobs"
              title="No open jobs found"
              description="Only live, approved jobs from verified companies with active deadlines appear here. Adjust your filters or check back as verified employers publish openings."
              actions={
                activeFilters.length > 0 ? (
                  <Button variant="outline" onClick={resetFilters}>
                    Clear Active Filters
                  </Button>
                ) : null
              }
            />
          ) : (
            <>
              <div className="flex items-center justify-between text-xs text-dark/65">
                <span>
                  Showing {jobs.length} of {pagination.total} verified job
                  {pagination.total === 1 ? '' : 's'}
                </span>
                <span>
                  Page {pagination.page} of {pagination.totalPages}
                </span>
              </div>

              <div className="space-y-4">
                {jobs.map((job) => {
                  const salaryText = formatSalary(job.salaryRange);
                  return (
                    <Card key={job.id} hover>
                      <CardContent className="p-6">
                        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={`/jobs/${job.id}`}
                                className="font-display text-lg font-bold text-dark hover:text-primary"
                              >
                                {job.title}
                              </Link>
                              <Badge variant="primary">{job.jobType}</Badge>
                              {job.workMode !== 'unspecified' && (
                                <Badge variant="neutral">{job.workMode}</Badge>
                              )}
                              {job.experienceLevel !== 'unspecified' && (
                                <Badge variant="neutral">{job.experienceLevel}</Badge>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-dark/70">
                              {job.company && (
                                <span className="inline-flex items-center gap-1 font-semibold text-dark/85">
                                  <Building2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                  {job.company.name}
                                </span>
                              )}
                              {job.location && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                                  {job.location}
                                </span>
                              )}
                              {salaryText && <span className="font-semibold text-success">{salaryText}</span>}
                              {job.applicationDeadline && (
                                <span className="inline-flex items-center gap-1">
                                  <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                                  Apply by {new Date(job.applicationDeadline).toLocaleDateString()}
                                </span>
                              )}
                            </div>

                            {job.mandatorySkills?.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {job.mandatorySkills.slice(0, 6).map((skill) => (
                                  <Badge key={skill} variant="neutral">
                                    {skill}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>

                          <Button to={`/jobs/${job.id}`} size="sm" className="shrink-0">
                            View Details
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              {pagination.totalPages > 1 && (
                <div className="flex items-center justify-between pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage <= 1}
                    onClick={() => goToPage(currentPage - 1)}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Previous
                  </Button>
                  <span className="text-xs font-semibold text-dark/75">
                    Page {pagination.page} / {pagination.totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage >= pagination.totalPages}
                    onClick={() => goToPage(currentPage + 1)}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
