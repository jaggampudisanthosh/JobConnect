import { PlusCircle, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Button, Input, Modal, Textarea } from '../../../components/ui/index.js';
import { skillsApi } from '../../../services/apiClient.js';

export function ProfileSkillTools({ currentSkillsText, onAddSkill, onNotice }) {
  const [query, setQuery] = useState('');
  const [catalogSkills, setCatalogSkills] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [reqOpen, setReqOpen] = useState(false);
  const [reqForm, setReqForm] = useState({ requestedName: '', category: 'general', justification: '' });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    skillsApi
      .list({ q: query, limit: 12 })
      .then((res) => {
        if (active) setCatalogSkills(res.skills || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [query]);

  useEffect(() => {
    let active = true;
    skillsApi
      .listMyRequests()
      .then((res) => {
        if (active) setMyRequests(res.requests || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const currentNormSet = new Set(
    String(currentSkillsText || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    onNotice(null);
    try {
      const res = await skillsApi.submitCustomRequest(reqForm);
      setMyRequests((prev) => [res.request, ...prev]);
      setReqOpen(false);
      setReqForm({ requestedName: '', category: 'general', justification: '' });
      onNotice({
        variant: 'success',
        title: 'Custom skill request submitted',
        text: `"${res.request.requestedName}" was queued for Admin review.`,
      });
    } catch (err) {
      onNotice({ variant: 'error', title: 'Request failed', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-dark/10 bg-background/50 p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-dark uppercase">
          Standardized Skill Lookup
        </span>
        <Button type="button" size="sm" variant="outline" onClick={() => setReqOpen(true)}>
          <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Request Custom Skill
        </Button>
      </div>

      <Input
        id="skill-catalog-lookup"
        aria-label="Search standardized skills"
        placeholder="Search catalog skills to quick-add (e.g. React, Python, Docker)..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {catalogSkills.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {catalogSkills.map((sk) => {
            const added = currentNormSet.has(sk.normalizedName);
            return (
              <button
                key={sk.id}
                type="button"
                disabled={added}
                onClick={() => onAddSkill(sk.name)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  added
                    ? 'border-success/30 bg-success/10 text-success cursor-default'
                    : 'border-dark/15 bg-surface text-dark hover:border-primary hover:text-primary cursor-pointer'
                }`}
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {sk.name} {added ? '(Added)' : '+'}
              </button>
            );
          })}
        </div>
      )}

      {myRequests.length > 0 && (
        <div className="border-t border-dark/10 pt-2">
          <p className="font-semibold text-dark/75">My Custom Skill Requests ({myRequests.length})</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {myRequests.slice(0, 6).map((req) => (
              <Badge
                key={req.id}
                variant={
                  req.status === 'approved' || req.status === 'merged'
                    ? 'success'
                    : req.status === 'rejected'
                      ? 'danger'
                      : 'warning'
                }
              >
                {req.requestedName} ({req.status})
              </Badge>
            ))}
          </div>
        </div>
      )}

      <Modal
        open={reqOpen}
        onClose={() => setReqOpen(false)}
        title="Request Custom Standard Skill"
        description="Your profile keeps your entered skill text immediately; Admin reviews new catalog entries or merges aliases."
      >
        <form onSubmit={handleSubmitRequest} className="space-y-3">
          <Input
            id="custom-skill-name"
            label="Skill Name"
            required
            placeholder="e.g. FastAPI"
            value={reqForm.requestedName}
            onChange={(e) => setReqForm((p) => ({ ...p, requestedName: e.target.value }))}
          />
          <Input
            id="custom-skill-category"
            label="Category"
            placeholder="backend, frontend, cloud, data"
            value={reqForm.category}
            onChange={(e) => setReqForm((p) => ({ ...p, category: e.target.value }))}
          />
          <Textarea
            id="custom-skill-just"
            label="Justification (Optional)"
            rows={2}
            value={reqForm.justification}
            onChange={(e) => setReqForm((p) => ({ ...p, justification: e.target.value }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setReqOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Submit Request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
