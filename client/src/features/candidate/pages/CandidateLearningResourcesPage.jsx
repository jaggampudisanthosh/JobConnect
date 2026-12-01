import { BookmarkPlus, BookOpen, ExternalLink, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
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
import { candidateMatchingApi } from '../../../services/apiClient.js';

const ITEM_STATUS_BADGE = {
  saved: { label: 'Saved', variant: 'neutral' },
  in_progress: { label: 'In Progress', variant: 'primary' },
  completed: { label: 'Completed', variant: 'success' },
};

export function CandidateLearningResourcesPage() {
  const [items, setItems] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [skillFilter, setSkillFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState('');
  const [notice, setNotice] = useState(null);

  const reloadAll = useCallback(async (skill = '', resourceType = '') => {
    try {
      const [itemsRes, catalogRes] = await Promise.all([
        candidateMatchingApi.listLearningItems(),
        candidateMatchingApi.listLearningCatalog({ skill, resourceType }),
      ]);
      setItems(itemsRes.items || []);
      setCatalog(catalogRes.resources || []);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Failed to load learning data', text: err.message });
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      candidateMatchingApi.listLearningItems(),
      candidateMatchingApi.listLearningCatalog({ skill: skillFilter, resourceType: typeFilter }),
    ])
      .then(([itemsRes, catalogRes]) => {
        if (!active) return;
        setItems(itemsRes.items || []);
        setCatalog(catalogRes.resources || []);
      })
      .catch((err) => {
        if (active) {
          setNotice({ variant: 'error', title: 'Failed to load learning data', text: err.message });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [skillFilter, typeFilter]);

  const handleSave = async (res) => {
    setActingId(res.id);
    setNotice(null);
    try {
      await candidateMatchingApi.saveLearningItem({
        resourceId: res.id,
        targetSkillName: res.matchingGapSkills?.[0] || res.skillNames?.[0] || '',
      });
      setNotice({
        variant: 'success',
        title: 'Resource saved',
        text: `"${res.title}" added to your Learning Tracker.`,
      });
      await reloadAll(skillFilter, typeFilter);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Unable to save', text: err.message });
    } finally {
      setActingId('');
    }
  };

  const handleProgressChange = async (item, nextStatus, nextPercent) => {
    setActingId(item.id);
    setNotice(null);
    try {
      await candidateMatchingApi.updateLearningItem(item.id, {
        status: nextStatus,
        progressPercent: nextPercent,
      });
      await reloadAll(skillFilter, typeFilter);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Failed to update progress', text: err.message });
    } finally {
      setActingId('');
    }
  };

  const handleRemove = async (itemId) => {
    setActingId(itemId);
    setNotice(null);
    try {
      await candidateMatchingApi.removeLearningItem(itemId);
      await reloadAll(skillFilter, typeFilter);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Remove failed', text: err.message });
    } finally {
      setActingId('');
    }
  };

  return (
    <>
      <PageHeader
        badge="Upskilling"
        title="Learning Resources & Progress"
        description="Track Admin-curated learning resources aligned to your skill gaps—without duplicate saves or fabricated courses."
        actions={
          <Button to="/candidate/skill-gaps" variant="outline" size="sm">
            Back to Skill Gaps
          </Button>
        }
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>My Learning Tracker ({items.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {items.length === 0 ? (
                <EmptyState
                  icon={BookOpen}
                  title="No saved learning resources yet"
                  description="Save published resources below or directly from Skill Gap Analysis to track completion."
                  className="py-6"
                />
              ) : (
                items.map((item) => {
                  const badge = ITEM_STATUS_BADGE[item.status] || ITEM_STATUS_BADGE.saved;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-dark/10 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          {item.resource ? (
                            <a
                              href={item.resource.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-display text-sm font-bold text-primary hover:underline"
                            >
                              {item.resource.title}
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>
                          ) : (
                            <span className="font-semibold text-dark">Archived Resource</span>
                          )}
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                          {item.targetSkillName && (
                            <Badge variant="neutral">Skill: {item.targetSkillName}</Badge>
                          )}
                        </div>
                        <p className="text-dark/65">
                          {item.resource?.provider || 'Provider'} • Progress: {item.progressPercent}%
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Select
                          id={`item-status-${item.id}`}
                          aria-label="Learning status"
                          value={item.status}
                          disabled={actingId === item.id}
                          onChange={(e) => {
                            const val = e.target.value;
                            const pct =
                              val === 'completed' ? 100 : val === 'saved' ? 0 : Math.max(25, item.progressPercent || 25);
                            handleProgressChange(item, val, pct);
                          }}
                        >
                          <option value="saved">Saved (0%)</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed (100%)</option>
                        </Select>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={actingId === item.id}
                          onClick={() => handleRemove(item.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <CardTitle>Published Resource Catalog ({catalog.length})</CardTitle>
              <div className="flex flex-wrap gap-2">
                <Input
                  id="cat-skill-filter"
                  aria-label="Filter by skill"
                  placeholder="Filter by skill..."
                  value={skillFilter}
                  onChange={(e) => setSkillFilter(e.target.value)}
                />
                <Select
                  id="cat-type-filter"
                  aria-label="Filter by type"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                >
                  <option value="">All Types</option>
                  <option value="course">Course</option>
                  <option value="documentation">Documentation</option>
                  <option value="video">Video</option>
                  <option value="project">Project</option>
                  <option value="article">Article</option>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {catalog.length === 0 ? (
                <EmptyState
                  icon={BookOpen}
                  title="No published learning resources match"
                  description="Only real Admin-published learning resources appear here. Check back later or broaden your filter."
                  className="py-6"
                />
              ) : (
                catalog.map((res) => (
                  <div
                    key={res.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-dark/10 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={res.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-display text-sm font-bold text-primary hover:underline"
                        >
                          {res.title}
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                        {res.isRecommendedForGap && (
                          <Badge variant="success">
                            Closes Gap: {res.matchingGapSkills.join(', ')}
                          </Badge>
                        )}
                        <Badge variant="neutral">{res.resourceType}</Badge>
                        <Badge variant="neutral">{res.difficulty}</Badge>
                      </div>
                      <p className="text-dark/70">
                        {res.provider} • Skills: {res.skillNames.join(', ')}
                        {res.estimatedHours != null ? ` • ~${res.estimatedHours} hrs` : ''} •{' '}
                        {res.isFree ? 'Free' : 'Paid'}
                      </p>
                    </div>

                    {res.savedItemId ? (
                      <Badge variant="primary">Saved ({res.savedStatus})</Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={actingId === res.id}
                        onClick={() => handleSave(res)}
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        Save Resource
                      </Button>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
