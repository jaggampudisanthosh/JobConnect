import { Archive, BookOpen, CheckCircle2, Edit3, ExternalLink, PlusCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  EmptyState,
  Input,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Select,
} from '../../../components/ui/index.js';
import { adminPhase9Api } from '../../../services/apiClient.js';

const EMPTY_FORM = {
  title: '',
  provider: '',
  url: '',
  skillNames: '',
  difficulty: 'beginner',
  resourceType: 'course',
  estimatedHours: '',
  isFree: true,
};

export function AdminLearningResourcesPage() {
  const [resources, setResources] = useState([]);
  const [activeFilter, setActiveFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async (isActive = '') => {
    try {
      const res = await adminPhase9Api.listLearningResources({ isActive, limit: 50 });
      setResources(res.resources || []);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Failed to load resources', text: err.message });
    }
  }, []);

  useEffect(() => {
    let active = true;
    adminPhase9Api
      .listLearningResources({ isActive: activeFilter, limit: 50 })
      .then((res) => {
        if (active) setResources(res.resources || []);
      })
      .catch((err) => {
        if (active) {
          setNotice({ variant: 'error', title: 'Failed to load resources', text: err.message });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeFilter]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    const payload = {
      ...form,
      skillNames: form.skillNames
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      estimatedHours: form.estimatedHours === '' ? undefined : Number(form.estimatedHours),
    };
    try {
      if (editingId) {
        await adminPhase9Api.updateLearningResource(editingId, payload);
        setNotice({ variant: 'success', title: 'Resource updated', text: 'Changes published.' });
      } else {
        await adminPhase9Api.createLearningResource(payload);
        setNotice({ variant: 'success', title: 'Resource created', text: 'Published to catalog.' });
      }
      setModalOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      await reload(activeFilter);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Save failed', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async (res) => {
    setNotice(null);
    try {
      await adminPhase9Api.updateLearningResource(res.id, { isActive: !res.isActive });
      await reload(activeFilter);
    } catch (err) {
      setNotice({ variant: 'error', title: 'Status update failed', text: err.message });
    }
  };

  return (
    <>
      <PageHeader
        badge="Learning Catalog"
        badgeVariant="dark"
        title="Manage Learning Resources"
        description="Create, edit, publish, and archive verified external learning resources mapped to normalized skills."
        actions={
          <Button
            size="sm"
            onClick={() => {
              setEditingId(null);
              setForm(EMPTY_FORM);
              setModalOpen(true);
            }}
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            Add Learning Resource
          </Button>
        }
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      <Card>
        <CardContent className="flex flex-wrap gap-2 p-4">
          {[
            { label: 'All', val: '' },
            { label: 'Published', val: 'true' },
            { label: 'Archived', val: 'false' },
          ].map((tab) => (
            <Button
              key={tab.label}
              size="sm"
              variant={activeFilter === tab.val ? 'primary' : 'outline'}
              onClick={() => {
                if (tab.val === activeFilter) return;
                setLoading(true);
                setActiveFilter(tab.val);
              }}
            >
              {tab.label}
            </Button>
          ))}
        </CardContent>
      </Card>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : resources.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No learning resources found"
          description="Add real verified documentation, courses, or tutorials associated with skills."
        />
      ) : (
        <div className="space-y-3">
          {resources.map((res) => (
            <Card key={res.id}>
              <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={res.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-display text-base font-bold text-primary hover:underline"
                    >
                      {res.title}
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                    <Badge variant={res.isActive ? 'success' : 'neutral'}>
                      {res.isActive ? 'Published' : 'Archived'}
                    </Badge>
                    <Badge variant="neutral">{res.resourceType}</Badge>
                    <Badge variant="neutral">{res.difficulty}</Badge>
                  </div>
                  <p className="text-dark/70">
                    {res.provider} • Skills: {res.skillNames.join(', ')}
                    {res.estimatedHours != null ? ` • ~${res.estimatedHours} hrs` : ''} •{' '}
                    {res.isFree ? 'Free' : 'Paid'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingId(res.id);
                      setForm({
                        title: res.title,
                        provider: res.provider,
                        url: res.url,
                        skillNames: (res.skillNames || []).join(', '),
                        difficulty: res.difficulty,
                        resourceType: res.resourceType,
                        estimatedHours: res.estimatedHours ?? '',
                        isFree: res.isFree,
                      });
                      setModalOpen(true);
                    }}
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleToggleArchive(res)}>
                    {res.isActive ? (
                      <>
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        Archive
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Publish
                      </>
                    )}
                  </Button>
                </div>
              </CardHeader>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Learning Resource' : 'Create Learning Resource'}
      >
        <form onSubmit={handleSave} className="space-y-3">
          <Input
            id="lr-title"
            label="Resource Title"
            required
            value={form.title}
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
          />
          <Input
            id="lr-provider"
            label="Provider / Publisher"
            required
            placeholder="e.g. MDN Web Docs, Official React Docs"
            value={form.provider}
            onChange={(e) => setForm((p) => ({ ...p, provider: e.target.value }))}
          />
          <Input
            id="lr-url"
            type="url"
            label="External Resource URL"
            required
            placeholder="https://..."
            value={form.url}
            onChange={(e) => setForm((p) => ({ ...p, url: e.target.value }))}
          />
          <Input
            id="lr-skills"
            label="Associated Skills (comma-separated)"
            required
            placeholder="react, typescript"
            value={form.skillNames}
            onChange={(e) => setForm((p) => ({ ...p, skillNames: e.target.value }))}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              id="lr-type"
              label="Resource Type"
              value={form.resourceType}
              onChange={(e) => setForm((p) => ({ ...p, resourceType: e.target.value }))}
            >
              <option value="course">Course</option>
              <option value="documentation">Documentation</option>
              <option value="video">Video</option>
              <option value="project">Project</option>
              <option value="article">Article</option>
            </Select>
            <Select
              id="lr-diff"
              label="Difficulty"
              value={form.difficulty}
              onChange={(e) => setForm((p) => ({ ...p, difficulty: e.target.value }))}
            >
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </Select>
            <Input
              id="lr-hrs"
              type="number"
              min="0"
              label="Est. Hours"
              value={form.estimatedHours}
              onChange={(e) => setForm((p) => ({ ...p, estimatedHours: e.target.value }))}
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-dark/80">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={form.isFree}
              onChange={(e) => setForm((p) => ({ ...p, isFree: e.target.checked }))}
            />
            Free resource
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Resource
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
