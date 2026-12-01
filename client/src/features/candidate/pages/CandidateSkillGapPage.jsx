import { BookmarkPlus, BookOpen, ExternalLink, GitCompareArrows } from 'lucide-react';
import { useEffect, useState } from 'react';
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

const PRIORITY_BADGES = {
  high: { label: 'High Priority', variant: 'danger' },
  medium: { label: 'Medium Priority', variant: 'warning' },
  low: { label: 'Low Priority', variant: 'neutral' },
};

export function CandidateSkillGapPage() {
  const [filters, setFilters] = useState({ q: '', jobType: '', workMode: '' });
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingResId, setSavingResId] = useState('');
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    candidateMatchingApi
      .getSkillGaps(filters)
      .then((res) => {
        if (active) setAnalysis(res);
      })
      .catch((err) => {
        if (active) {
          setNotice({ variant: 'error', title: 'Skill gap analysis failed', text: err.message });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters]);

  const handleSaveResource = async (res, targetSkill) => {
    setSavingResId(res.id);
    setNotice(null);
    try {
      await candidateMatchingApi.saveLearningItem({
        resourceId: res.id,
        targetSkillName: targetSkill,
      });
      setNotice({
        variant: 'success',
        title: 'Saved to Learning Tracker',
        text: `"${res.title}" was added to your learning plan for ${targetSkill}.`,
      });
    } catch (err) {
      setNotice({ variant: 'error', title: 'Could not save resource', text: err.message });
    } finally {
      setSavingResId('');
    }
  };

  const gaps = analysis?.gaps || [];

  return (
    <>
      <PageHeader
        badge="Career Readiness"
        title="Skill Gap Analysis"
        description="Compare your current profile skills against verified open jobs to prioritize the highest-impact skills to improve."
        actions={
          <Button to="/candidate/learning" variant="outline" size="sm">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            Learning Tracker
          </Button>
        }
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      {analysis?.incompleteProfile && (
        <AlertBanner variant="info" title="No skills listed on your profile yet">
          Showing skill frequency across all open verified roles. Add your existing skills on your
          Profile to narrow this list to your remaining gaps.
        </AlertBanner>
      )}

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
          <Input
            id="gap-search"
            aria-label="Filter target jobs"
            placeholder="Filter by role title, company, or skill..."
            value={filters.q}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, q: e.target.value }));
            }}
          />
          <Select
            id="gap-job-type"
            aria-label="Filter by job type"
            value={filters.jobType}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, jobType: e.target.value }));
            }}
          >
            <option value="">All Job Types</option>
            <option value="full-time">Full-time</option>
            <option value="part-time">Part-time</option>
            <option value="internship">Internship</option>
            <option value="contract">Contract</option>
            <option value="remote">Remote</option>
          </Select>
          <Select
            id="gap-work-mode"
            aria-label="Filter by work mode"
            value={filters.workMode}
            onChange={(e) => {
              setLoading(true);
              setFilters((p) => ({ ...p, workMode: e.target.value }));
            }}
          >
            <option value="">All Work Modes</option>
            <option value="remote">Remote</option>
            <option value="hybrid">Hybrid</option>
            <option value="onsite">Onsite</option>
          </Select>
        </CardContent>
      </Card>

      {analysis && (
        <p className="text-xs text-dark/70">
          Analyzed <strong>{analysis.analyzedJobCount}</strong> verified open job(s) against your{' '}
          <strong>{analysis.candidateSkillCount}</strong> listed skill(s).
        </p>
      )}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : gaps.length === 0 ? (
        <EmptyState
          icon={GitCompareArrows}
          title="No missing skill gaps found"
          description={
            analysis?.analyzedJobCount === 0
              ? 'No published open jobs match your current filter.'
              : 'Your profile already covers every mandatory and preferred skill listed on the analyzed open jobs.'
          }
          actions={<Button to="/candidate/recommendations">View Recommendations</Button>}
        />
      ) : (
        <div className="space-y-4">
          {gaps.map((gap) => {
            const meta = PRIORITY_BADGES[gap.priorityTier] || PRIORITY_BADGES.low;
            return (
              <Card key={gap.skill}>
                <CardHeader className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>{gap.displayName}</CardTitle>
                    <Badge variant={meta.variant}>{meta.label}</Badge>
                    <Badge variant="neutral">{gap.frequencyPercent}% of roles</Badge>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {gap.mandatoryCount > 0 && (
                      <Badge variant="danger">Mandatory in {gap.mandatoryCount}</Badge>
                    )}
                    {gap.preferredCount > 0 && (
                      <Badge variant="primary">Preferred in {gap.preferredCount}</Badge>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="space-y-3 text-xs">
                  <p className="text-dark/80">{gap.explanation}</p>
                  {gap.sampleJobTitles?.length > 0 && (
                    <p className="text-dark/65">
                      Appears in: <strong>{gap.sampleJobTitles.join(', ')}</strong>
                    </p>
                  )}

                  {gap.learningResources?.length > 0 ? (
                    <div className="space-y-2 rounded-xl border border-dark/10 bg-background/50 p-3">
                      <p className="font-semibold text-dark">Published Learning Resources</p>
                      <div className="space-y-2">
                        {gap.learningResources.map((res) => (
                          <div
                            key={res.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface p-2.5 border border-dark/10"
                          >
                            <div>
                              <a
                                href={res.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                              >
                                {res.title}
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                              <p className="text-dark/65">
                                {res.provider} • {res.resourceType} • {res.difficulty}
                                {res.estimatedHours != null ? ` • ~${res.estimatedHours}h` : ''}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              loading={savingResId === res.id}
                              onClick={() => handleSaveResource(res, gap.skill)}
                            >
                              <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                              Save
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="rounded-xl bg-background/60 p-2.5 text-dark/60">
                      No published learning resources exist in the catalog for this skill yet.
                    </p>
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
