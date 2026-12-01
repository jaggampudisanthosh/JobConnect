import { MessageSquarePlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  AlertBanner,
  Badge,
  Button,
  Input,
  LoadingSkeleton,
  Modal,
  Select,
  Textarea,
} from '../../../components/ui/index.js';
import { interviewsApi } from '../../../services/apiClient.js';
import { useAuth } from '../../auth/context/authContext.js';

const INITIAL_FEEDBACK = {
  overallRecommendation: 'hire',
  technicalScore: '4',
  communicationScore: '4',
  problemSolvingScore: '4',
  cultureFitScore: '4',
  strengths: '',
  concerns: '',
  summary: '',
  privateNotes: '',
};

export function InterviewFeedbackModal({ open, onClose, companyId, interview, onSaved }) {
  const { user } = useAuth();
  const [feedbacks, setFeedbacks] = useState([]);
  const [form, setForm] = useState(INITIAL_FEEDBACK);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!open || !companyId || !interview?.id) return undefined;
    let active = true;
    interviewsApi
      .getCompanyInterview(companyId, interview.id)
      .then((res) => {
        if (!active) return;
        const list = res.feedbacks || [];
        setFeedbacks(list);
        const mine = list.find((f) => f.reviewerId === user?.id);
        if (mine) {
          setForm({
            overallRecommendation: mine.overallRecommendation || 'hire',
            technicalScore: mine.technicalScore != null ? String(mine.technicalScore) : '',
            communicationScore:
              mine.communicationScore != null ? String(mine.communicationScore) : '',
            problemSolvingScore:
              mine.problemSolvingScore != null ? String(mine.problemSolvingScore) : '',
            cultureFitScore: mine.cultureFitScore != null ? String(mine.cultureFitScore) : '',
            strengths: mine.strengths || '',
            concerns: mine.concerns || '',
            summary: mine.summary || '',
            privateNotes: mine.privateNotes || '',
          });
        }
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
  }, [open, companyId, interview?.id, user?.id]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await interviewsApi.submitFeedback(companyId, interview.id, {
        overallRecommendation: form.overallRecommendation,
        technicalScore: form.technicalScore ? Number(form.technicalScore) : undefined,
        communicationScore: form.communicationScore ? Number(form.communicationScore) : undefined,
        problemSolvingScore: form.problemSolvingScore
          ? Number(form.problemSolvingScore)
          : undefined,
        cultureFitScore: form.cultureFitScore ? Number(form.cultureFitScore) : undefined,
        strengths: form.strengths.trim(),
        concerns: form.concerns.trim(),
        summary: form.summary.trim(),
        privateNotes: form.privateNotes.trim(),
      });
      setFeedbacks((prev) => {
        const rest = prev.filter((f) => f.reviewerId !== res.feedback.reviewerId);
        return [res.feedback, ...rest];
      });
      setNotice({
        variant: 'success',
        title: 'Feedback saved',
        text: 'Private interview evaluation recorded. Never visible to candidates.',
      });
      onSaved?.(res.feedback);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Save failed', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Interview Feedback — ${interview?.candidateName || 'Candidate'}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          {interview?.status !== 'cancelled' && (
            <Button type="submit" form="interview-feedback-form" loading={saving}>
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
              Save My Feedback
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {notice && (
          <AlertBanner variant={notice.variant} title={notice.title}>
            {notice.text}
          </AlertBanner>
        )}

        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <>
            {interview?.status !== 'cancelled' && (
              <form id="interview-feedback-form" onSubmit={handleSubmit} className="space-y-3">
                <Select
                  id="fb-recommendation"
                  label="Overall Recommendation"
                  value={form.overallRecommendation}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, overallRecommendation: e.target.value }))
                  }
                >
                  <option value="hire">Hire</option>
                  <option value="hold">Hold</option>
                  <option value="no_hire">No Hire</option>
                </Select>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <Input
                    id="fb-tech"
                    type="number"
                    min="1"
                    max="5"
                    label="Technical (1–5)"
                    value={form.technicalScore}
                    onChange={(e) => setForm((p) => ({ ...p, technicalScore: e.target.value }))}
                  />
                  <Input
                    id="fb-comm"
                    type="number"
                    min="1"
                    max="5"
                    label="Communication (1–5)"
                    value={form.communicationScore}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, communicationScore: e.target.value }))
                    }
                  />
                  <Input
                    id="fb-ps"
                    type="number"
                    min="1"
                    max="5"
                    label="Problem Solving (1–5)"
                    value={form.problemSolvingScore}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, problemSolvingScore: e.target.value }))
                    }
                  />
                  <Input
                    id="fb-cf"
                    type="number"
                    min="1"
                    max="5"
                    label="Culture Fit (1–5)"
                    value={form.cultureFitScore}
                    onChange={(e) => setForm((p) => ({ ...p, cultureFitScore: e.target.value }))}
                  />
                </div>
                <Input
                  id="fb-strengths"
                  label="Strengths"
                  value={form.strengths}
                  onChange={(e) => setForm((p) => ({ ...p, strengths: e.target.value }))}
                />
                <Input
                  id="fb-concerns"
                  label="Concerns"
                  value={form.concerns}
                  onChange={(e) => setForm((p) => ({ ...p, concerns: e.target.value }))}
                />
                <Textarea
                  id="fb-summary"
                  label="Summary"
                  rows={2}
                  value={form.summary}
                  onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
                />
                <Textarea
                  id="fb-private-notes"
                  label="Internal Private Notes (Confidential to Hiring Team)"
                  rows={2}
                  value={form.privateNotes}
                  onChange={(e) => setForm((p) => ({ ...p, privateNotes: e.target.value }))}
                />
              </form>
            )}

            <div className="space-y-2 border-t border-dark/10 pt-3">
              <p className="text-xs font-bold uppercase tracking-wide text-dark/70">
                Team Evaluations ({feedbacks.length})
              </p>
              {feedbacks.length === 0 ? (
                <p className="text-xs text-dark/60">No interviewer feedback recorded yet.</p>
              ) : (
                feedbacks.map((fb) => (
                  <div
                    key={fb.id}
                    className="space-y-1 rounded-xl border border-dark/10 bg-background/60 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-dark">{fb.reviewerName}</span>
                      <Badge
                        variant={
                          fb.overallRecommendation === 'hire'
                            ? 'success'
                            : fb.overallRecommendation === 'hold'
                              ? 'warning'
                              : 'danger'
                        }
                      >
                        {fb.overallRecommendation.replace('_', ' ')}
                      </Badge>
                    </div>
                    <p className="text-dark/70">
                      Tech: {fb.technicalScore ?? '—'} • Comm: {fb.communicationScore ?? '—'} •
                      Problem Solving: {fb.problemSolvingScore ?? '—'} • Culture:{' '}
                      {fb.cultureFitScore ?? '—'}
                    </p>
                    {fb.strengths && <p className="text-dark/80">Strengths: {fb.strengths}</p>}
                    {fb.concerns && <p className="text-dark/80">Concerns: {fb.concerns}</p>}
                    {fb.summary && <p className="text-dark/80">{fb.summary}</p>}
                    {fb.privateNotes && (
                      <p className="rounded bg-dark/5 px-2 py-1 text-dark/75">
                        Private Notes: {fb.privateNotes}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
