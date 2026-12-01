import { CheckCircle2, GitMerge, PlusCircle, Sparkles, XCircle } from 'lucide-react';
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
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '../../../components/ui/index.js';
import { adminPhase9Api } from '../../../services/apiClient.js';

export function AdminSkillsPage() {
  const [skills, setSkills] = useState([]);
  const [requests, setRequests] = useState([]);
  const [reqFilter, setReqFilter] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [notice, setNotice] = useState(null);

  const [newSkill, setNewSkill] = useState({ name: '', category: 'general', aliases: '' });
  const [creating, setCreating] = useState(false);

  const [reviewModal, setReviewModal] = useState(null);
  const [mappedSkillId, setMappedSkillId] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [reviewing, setReviewing] = useState(false);

  const reload = useCallback(async (status = 'pending') => {
    try {
      const [skRes, reqRes] = await Promise.all([
        adminPhase9Api.listSkills({ limit: 100 }),
        adminPhase9Api.listSkillRequests({ status, limit: 50 }),
      ]);
      setSkills(skRes.skills || []);
      setRequests(reqRes.requests || []);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Failed to load skill data', text: err.message });
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      adminPhase9Api.listSkills({ limit: 100 }),
      adminPhase9Api.listSkillRequests({ status: reqFilter, limit: 50 }),
    ])
      .then(([skRes, reqRes]) => {
        if (!active) return;
        setSkills(skRes.skills || []);
        setRequests(reqRes.requests || []);
      })
      .catch((err) => {
        if (active) {
          setNotice({ variant: 'error', title: 'Failed to load skill data', text: err.message });
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setRequestsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [reqFilter]);

  const handleCreateSkill = async (e) => {
    e.preventDefault();
    setCreating(true);
    setNotice(null);
    try {
      const created = await adminPhase9Api.createSkill(newSkill);
      setNewSkill({ name: '', category: 'general', aliases: '' });
      setNotice({
        variant: 'success',
        title: 'Standard skill added',
        text: `"${created.skill.name}" is now active in the catalog.`,
      });
      await reload(reqFilter);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Unable to create skill', text: err.message });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleSkill = async (sk) => {
    setNotice(null);
    try {
      await adminPhase9Api.updateSkill(sk.id, { isActive: !sk.isActive });
      await reload(reqFilter);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Update failed', text: err.message });
    }
  };

  const handleConfirmReview = async () => {
    if (!reviewModal) return;
    setReviewing(true);
    setNotice(null);
    try {
      await adminPhase9Api.reviewSkillRequest(reviewModal.req.id, {
        decision: reviewModal.decision,
        mappedSkillId: reviewModal.decision === 'merged' ? mappedSkillId : undefined,
        reviewNote: reviewNote.trim(),
      });
      setReviewModal(null);
      setReviewNote('');
      setMappedSkillId('');
      setNotice({
        variant: 'success',
        title: 'Custom skill request reviewed',
        text: 'Decision recorded in AuditLogs & AdminLogs without modifying existing candidate profiles.',
      });
      await reload(reqFilter);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Review failed', text: err.message });
    } finally {
      setReviewing(false);
    }
  };

  return (
    <>
      <PageHeader
        badge="Skill Taxonomy"
        badgeVariant="dark"
        title="Standard Skills & Custom Skill Review"
        description="Maintain standardized skills and review custom skill requests (approve, merge into alias, or reject)."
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
              <CardTitle>Add Standard Skill</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateSkill} className="grid gap-3 sm:grid-cols-4">
                <Input
                  id="admin-skill-name"
                  label="Skill Name"
                  required
                  placeholder="TypeScript"
                  value={newSkill.name}
                  onChange={(e) => setNewSkill((p) => ({ ...p, name: e.target.value }))}
                />
                <Input
                  id="admin-skill-cat"
                  label="Category"
                  placeholder="frontend, backend"
                  value={newSkill.category}
                  onChange={(e) => setNewSkill((p) => ({ ...p, category: e.target.value }))}
                />
                <Input
                  id="admin-skill-aliases"
                  label="Aliases (comma-separated)"
                  placeholder="ts, typescript lang"
                  value={newSkill.aliases}
                  onChange={(e) => setNewSkill((p) => ({ ...p, aliases: e.target.value }))}
                />
                <div className="flex items-end">
                  <Button type="submit" loading={creating} className="w-full">
                    <PlusCircle className="h-4 w-4" aria-hidden="true" />
                    Add Skill
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Custom Skill Requests ({requests.length})</CardTitle>
              <Select
                id="skill-req-filter"
                aria-label="Filter custom skill requests"
                value={reqFilter}
                onChange={(e) => {
                  const next = e.target.value;
                  if (next === reqFilter) return;
                  setRequestsLoading(true);
                  setReqFilter(next);
                }}
              >
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="merged">Merged</option>
                <option value="rejected">Rejected</option>
                <option value="">All</option>
              </Select>
            </CardHeader>
            <CardContent className="space-y-3">
              {requestsLoading ? (
                <LoadingSkeleton rows={3} />
              ) : requests.length === 0 ? (
                <EmptyState
                  icon={Sparkles}
                  title="No custom skill requests in this view"
                  description="Requests submitted by candidates or recruiters appear here."
                  className="py-6"
                />
              ) : (
                requests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-dark/10 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold text-dark">
                          {req.requestedName}
                        </span>
                        <Badge variant="neutral">{req.category}</Badge>
                        <Badge variant={req.status === 'pending' ? 'warning' : 'success'}>
                          {req.status}
                        </Badge>
                      </div>
                      {req.justification && <p className="text-dark/75">{req.justification}</p>}
                      {req.mappedSkillName && (
                        <p className="text-dark/65">Mapped to: {req.mappedSkillName}</p>
                      )}
                    </div>

                    {req.status === 'pending' && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => {
                            setReviewNote('');
                            setReviewModal({ req, decision: 'approved' });
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setReviewNote('');
                            setMappedSkillId(skills[0]?.id || '');
                            setReviewModal({ req, decision: 'merged' });
                          }}
                        >
                          <GitMerge className="h-3.5 w-3.5" aria-hidden="true" />
                          Merge Alias
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setReviewNote('');
                            setReviewModal({ req, decision: 'rejected' });
                          }}
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Standard Skill Catalog ({skills.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {skills.length === 0 ? (
                <EmptyState
                  icon={Sparkles}
                  title="No standard skills in catalog yet"
                  description="Add canonical skills above so candidates and recruiters can tag normalized skills."
                  className="py-6"
                />
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {skills.map((sk) => (
                    <div
                      key={sk.id}
                      className="flex items-center justify-between rounded-xl border border-dark/10 p-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-dark">{sk.name}</p>
                        <p className="text-dark/60">
                          {sk.category}
                          {sk.aliases?.length ? ` • Aliases: ${sk.aliases.join(', ')}` : ''}
                        </p>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => handleToggleSkill(sk)}>
                        {sk.isActive ? 'Disable' : 'Activate'}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Modal
        open={Boolean(reviewModal)}
        onClose={() => setReviewModal(null)}
        title={`${reviewModal?.decision?.toUpperCase() || ''}: ${reviewModal?.req?.requestedName || ''}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setReviewModal(null)}>
              Cancel
            </Button>
            <Button loading={reviewing} onClick={handleConfirmReview}>
              Confirm Decision
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {reviewModal?.decision === 'merged' && (
            <Select
              id="merge-target-skill"
              label="Target Existing Standard Skill"
              value={mappedSkillId}
              onChange={(e) => setMappedSkillId(e.target.value)}
            >
              {skills.map((sk) => (
                <option key={sk.id} value={sk.id}>
                  {sk.name} ({sk.category})
                </option>
              ))}
            </Select>
          )}
          <Textarea
            id="skill-review-note"
            label={reviewModal?.decision === 'rejected' ? 'Rejection Reason (Required)' : 'Note (Optional)'}
            required={reviewModal?.decision === 'rejected'}
            rows={2}
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
          />
        </div>
      </Modal>
    </>
  );
}
