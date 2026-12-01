import { Eye, EyeOff, RefreshCw, Sparkles } from 'lucide-react';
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
  LoadingSkeleton,
  PageHeader,
  Select,
} from '../../../components/ui/index.js';
import { candidateMatchingApi } from '../../../services/apiClient.js';
import { MatchBreakdownView } from '../components/MatchBreakdownView.jsx';

export function CandidateRecommendationsPage() {
  const [minScore, setMinScore] = useState('40');
  const [recommendations, setRecommendations] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    candidateMatchingApi
      .getRecommendations({ minScore })
      .then((res) => {
        if (!active) return;
        setRecommendations(res.recommendations || []);
        setMeta(res.meta || null);
      })
      .catch((err) => {
        if (active) {
          setNotice({ variant: 'error', title: 'Failed to load recommendations', text: err.message });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [minScore]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setNotice(null);
    try {
      const res = await candidateMatchingApi.refreshRecommendations({ minScore: Number(minScore) });
      setRecommendations(res.recommendations || []);
      setMeta(res.meta || null);
      setNotice({
        variant: 'success',
        title: 'Recommendations refreshed',
        text: 'Scores recalculated cleanly from your latest profile and open verified jobs.',
      });
    } catch (err) {
      setNotice({ variant: 'error', title: 'Refresh failed', text: err.message });
    } finally {
      setRefreshing(false);
    }
  };

  const handleDismiss = async (jobId) => {
    setNotice(null);
    try {
      await candidateMatchingApi.dismissRecommendation(jobId);
      setRecommendations((prev) => prev.filter((item) => item.job.id !== jobId));
      setNotice({ variant: 'info', title: 'Dismissed', text: 'Job hidden from your recommendations feed.' });
    } catch (err) {
      setNotice({ variant: 'error', title: 'Unable to dismiss', text: err.message });
    }
  };

  return (
    <>
      <PageHeader
        badge="Rule-Based Feed (Top 10)"
        title="Job Recommendations"
        description="Deterministic job rankings computed via the 50/20/15/10/5 rule-based formula—excluding jobs you have already applied to."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              id="rec-min-score"
              aria-label="Minimum score threshold"
              value={minScore}
              onChange={(e) => {
                setLoading(true);
                setMinScore(e.target.value);
              }}
            >
              <option value="40">Min Score: 40 (Default)</option>
              <option value="60">Min Score: 60</option>
              <option value="75">Min Score: 75</option>
              <option value="0">All Scores (0+)</option>
            </Select>
            <Button size="sm" variant="outline" loading={refreshing} onClick={handleRefresh}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Recalculate
            </Button>
          </div>
        }
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      {meta?.incompleteProfile && (
        <AlertBanner variant="warning" title="Incomplete Profile Detected">
          Add skills, experience, and education on your{' '}
          <a href="/candidate/profile" className="underline font-semibold">
            Profile page
          </a>{' '}
          so job matching reflects your full background accurately.
        </AlertBanner>
      )}

      {meta && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4 text-xs text-dark/75">
            <span>
              Evaluated <strong>{meta.totalOpenUnappliedJobs}</strong> open unapplied jobs from
              verified companies • Showing top {recommendations.length} (≥ {meta.minScore} pts)
            </span>
            <Badge variant={meta.fromCache ? 'success' : 'primary'}>
              {meta.fromCache ? 'Cached Match Index' : 'Freshly Evaluated'}
            </Badge>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : recommendations.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title={`No open unapplied jobs meet the ${minScore}-point threshold`}
          description="Try updating your profile skills, exploring Skill Gap Analysis, or lowering the minimum score filter."
          actions={
            <div className="flex flex-wrap justify-center gap-2">
              <Button to="/candidate/skill-gaps" variant="outline">
                Analyze Skill Gaps
              </Button>
              <Button to="/jobs">Browse All Jobs</Button>
            </div>
          }
        />
      ) : (
        <div className="space-y-4">
          {recommendations.map((rec) => (
            <Card key={rec.job.id}>
              <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>{rec.job.title}</CardTitle>
                    <Badge variant="neutral">{rec.job.jobType}</Badge>
                    {rec.job.workMode !== 'unspecified' && (
                      <Badge variant="neutral">{rec.job.workMode}</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-dark/70">
                    {rec.job.company?.name || 'Verified Employer'} •{' '}
                    {rec.job.location || rec.job.company?.location || 'Location unspecified'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => handleDismiss(rec.job.id)}>
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    Dismiss
                  </Button>
                  <Button to={`/jobs/${rec.job.id}`} size="sm">
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Inspect &amp; Apply
                  </Button>
                </div>
              </CardHeader>

              <CardContent>
                <MatchBreakdownView
                  totalScore={rec.totalScore}
                  breakdown={rec.breakdown}
                  matchedMandatorySkills={rec.matchedMandatorySkills}
                  missingMandatorySkills={rec.missingMandatorySkills}
                  matchedPreferredSkills={rec.matchedPreferredSkills}
                  missingPreferredSkills={rec.missingPreferredSkills}
                  explanations={rec.explanations}
                  eligibility={rec.eligibility}
                />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
