import { Bell, BellOff, BookmarkPlus, ExternalLink, Search, Trash2 } from 'lucide-react';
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
  Input,
  LoadingSkeleton,
  PageHeader,
  Select,
} from '../../../components/ui/index.js';
import { savedSearchesApi } from '../../../services/apiClient.js';

const INITIAL_FORM = {
  name: '',
  keyword: '',
  location: '',
  workMode: '',
  jobType: '',
  experienceLevel: '',
  alertEnabled: true,
};

const buildJobsQueryUrl = (filters = {}) => {
  const params = new URLSearchParams();
  if (filters.keyword) params.set('q', filters.keyword);
  if (filters.location) params.set('location', filters.location);
  if (filters.workMode) params.set('mode', filters.workMode);
  if (filters.jobType) params.set('type', filters.jobType);
  if (filters.experienceLevel) params.set('exp', filters.experienceLevel);
  const qs = params.toString();
  return qs ? `/jobs?${qs}` : '/jobs';
};

export function CandidateSavedJobsPage() {
  const [searches, setSearches] = useState([]);
  const [form, setForm] = useState(INITIAL_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    savedSearchesApi
      .list()
      .then((res) => {
        if (active) setSearches(res.savedSearches || []);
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
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await savedSearchesApi.create({
        name: form.name,
        alertEnabled: form.alertEnabled,
        filters: {
          keyword: form.keyword,
          location: form.location,
          workMode: form.workMode,
          jobType: form.jobType,
          experienceLevel: form.experienceLevel,
        },
      });
      setSearches((prev) => [res.savedSearch, ...prev]);
      setForm(INITIAL_FORM);
      setNotice({
        variant: 'success',
        title: 'Saved search created',
        text: 'Alerts will notify you when matching verified public jobs are published.',
      });
    } catch (err) {
      setNotice({ variant: 'error', title: 'Save failed', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAlert = async (item) => {
    setBusyId(item.id);
    try {
      const res = await savedSearchesApi.update(item.id, { alertEnabled: !item.alertEnabled });
      setSearches((prev) => prev.map((s) => (s.id === item.id ? res.savedSearch : s)));
    } catch (err) {
      setNotice({ variant: 'error', title: 'Update failed', text: err.message });
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = async (id) => {
    setBusyId(id);
    try {
      await savedSearchesApi.remove(id);
      setSearches((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setNotice({ variant: 'error', title: 'Delete failed', text: err.message });
    } finally {
      setBusyId('');
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;

  return (
    <>
      <PageHeader
        badge="Job Alerts"
        title="Saved Searches & Job Alerts"
        description="Save job search criteria and get real-time alerts when Admin-approved jobs from verified companies match."
        actions={
          <Button to="/jobs" variant="outline" size="sm">
            <Search className="h-4 w-4" aria-hidden="true" />
            Browse Open Jobs
          </Button>
        }
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Create Saved Search Alert</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="space-y-4">
              <Input
                id="saved-search-name"
                label="Alert Name"
                placeholder="e.g. Remote React Engineer"
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              />
              <Input
                id="saved-search-keyword"
                label="Keywords (Title or Skills)"
                placeholder="e.g. React, Node.js, Backend"
                value={form.keyword}
                onChange={(e) => setForm((p) => ({ ...p, keyword: e.target.value }))}
              />
              <Input
                id="saved-search-location"
                label="Location"
                placeholder="e.g. Bengaluru, Pune"
                value={form.location}
                onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  id="saved-search-work-mode"
                  label="Work Mode"
                  value={form.workMode}
                  onChange={(e) => setForm((p) => ({ ...p, workMode: e.target.value }))}
                >
                  <option value="">Any Arrangement</option>
                  <option value="remote">Remote</option>
                  <option value="hybrid">Hybrid</option>
                  <option value="onsite">Onsite</option>
                </Select>
                <Select
                  id="saved-search-job-type"
                  label="Job Type"
                  value={form.jobType}
                  onChange={(e) => setForm((p) => ({ ...p, jobType: e.target.value }))}
                >
                  <option value="">Any Type</option>
                  <option value="full-time">Full-time</option>
                  <option value="part-time">Part-time</option>
                  <option value="internship">Internship</option>
                  <option value="contract">Contract</option>
                  <option value="remote">Remote</option>
                </Select>
              </div>
              <Select
                id="saved-search-experience"
                label="Experience Level"
                value={form.experienceLevel}
                onChange={(e) => setForm((p) => ({ ...p, experienceLevel: e.target.value }))}
              >
                <option value="">Any Level</option>
                <option value="fresher">Fresher</option>
                <option value="junior">Junior</option>
                <option value="mid">Mid</option>
                <option value="senior">Senior</option>
              </Select>
              <label className="flex items-center gap-2.5 text-sm text-dark/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.alertEnabled}
                  onChange={(e) => setForm((p) => ({ ...p, alertEnabled: e.target.checked }))}
                  className="h-4 w-4 accent-primary"
                />
                Enable alerts for new verified public openings
              </label>
              <Button type="submit" loading={saving} className="w-full">
                <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
                Save Search Alert
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-4 lg:col-span-7">
          {searches.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="No saved searches yet"
              description="Create a saved search on the left or save filters directly from Find Jobs to receive alerts for matching open roles."
              actions={
                <Button to="/jobs" variant="outline">
                  Explore Public Jobs
                </Button>
              }
            />
          ) : (
            searches.map((search) => (
              <Card key={search.id}>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-base font-bold text-dark">{search.name}</h3>
                        <Badge variant={search.alertEnabled ? 'success' : 'neutral'}>
                          {search.alertEnabled ? 'Alerts Active' : 'Paused'}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-dark/60">
                        {search.lastAlertedAt
                          ? `Last alerted ${new Date(search.lastAlertedAt).toLocaleString()}`
                          : 'No matching job alerts sent yet'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busyId === search.id}
                        onClick={() => handleToggleAlert(search)}
                      >
                        {search.alertEnabled ? (
                          <>
                            <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                            Enable
                          </>
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        loading={busyId === search.id}
                        onClick={() => handleDelete(search.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {search.filters?.keyword && <Badge variant="primary">{search.filters.keyword}</Badge>}
                    {search.filters?.location && <Badge variant="neutral">{search.filters.location}</Badge>}
                    {search.filters?.workMode && <Badge variant="neutral">{search.filters.workMode}</Badge>}
                    {search.filters?.jobType && <Badge variant="neutral">{search.filters.jobType}</Badge>}
                    {search.filters?.experienceLevel && (
                      <Badge variant="neutral">{search.filters.experienceLevel}</Badge>
                    )}
                    {!search.filters?.keyword &&
                      !search.filters?.location &&
                      !search.filters?.workMode &&
                      !search.filters?.jobType &&
                      !search.filters?.experienceLevel && (
                        <Badge variant="neutral">All open verified roles</Badge>
                      )}
                  </div>

                  <div className="pt-1">
                    <Link
                      to={buildJobsQueryUrl(search.filters)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                    >
                      Run This Search Now
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>
    </>
  );
}
