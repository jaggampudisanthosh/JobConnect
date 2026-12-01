import { Save, User } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  LoadingSkeleton,
  PageHeader,
  Select,
  Textarea,
} from '../../../components/ui/index.js';
import { candidateMediaApi } from '../../../services/apiClient.js';
import { ProfileMediaSections } from '../components/ProfileMediaSections.jsx';
import { ProfileSkillTools } from '../components/ProfileSkillTools.jsx';

const toProfileForm = (p) => ({
  headline: p?.headline || '',
  summary: p?.summary || '',
  totalExperienceYears: String(p?.totalExperienceYears ?? 0),
  highestEducationLevel: p?.highestEducationLevel || 'none',
  currentLocation: p?.currentLocation || '',
  preferredLocations: (p?.preferredLocations || []).join(', '),
  preferredWorkModes: p?.preferredWorkModes || [],
  skillsText: (p?.skills || []).map((s) => s.name).join(', '),
});

export function CandidateProfilePage() {
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(() => toProfileForm(null));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  const reload = useCallback(async () => {
    try {
      const res = await candidateMediaApi.getProfile();
      setProfile(res.profile);
      setForm(toProfileForm(res.profile));
    } catch (err) {
      setNotice({ variant: 'error', title: 'Failed to load profile', text: err.message });
    }
  }, []);

  useEffect(() => {
    let active = true;
    candidateMediaApi
      .getProfile()
      .then((res) => {
        if (!active) return;
        setProfile(res.profile);
        setForm(toProfileForm(res.profile));
      })
      .catch((err) => {
        if (active) {
          setNotice({ variant: 'error', title: 'Failed to load profile', text: err.message });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleWorkMode = (mode) => {
    setForm((prev) => ({
      ...prev,
      preferredWorkModes: prev.preferredWorkModes.includes(mode)
        ? prev.preferredWorkModes.filter((m) => m !== mode)
        : [...prev.preferredWorkModes, mode],
    }));
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await candidateMediaApi.updateProfile({
        headline: form.headline.trim(),
        summary: form.summary.trim(),
        totalExperienceYears: Number(form.totalExperienceYears || 0),
        highestEducationLevel: form.highestEducationLevel,
        currentLocation: form.currentLocation.trim(),
        preferredLocations: form.preferredLocations
          .split(',')
          .map((l) => l.trim())
          .filter(Boolean),
        preferredWorkModes: form.preferredWorkModes,
        skills: form.skillsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((name) => ({ name })),
      });
      setProfile(res.profile);
      setNotice({
        variant: 'success',
        title: 'Profile updated',
        text: 'Your skills, experience, education, and preferences are active for job matching.',
      });
    } catch (err) {
      setNotice({ variant: 'error', title: 'Failed to update profile', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={5} />;

  return (
    <>
      <PageHeader
        badge={`Completeness: ${profile?.profileCompleteness ?? 0}%`}
        badgeVariant="primary"
        title="Professional Profile"
        description="Maintain your career details, portfolio projects (up to 5 images each), and certifications."
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      <div className="space-y-6">
        <Card>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <User className="h-5 w-5 text-primary" aria-hidden="true" />
              <CardTitle>Career Details, Skills &amp; Matching Preferences</CardTitle>
            </div>
            <Badge variant={profile?.activeResumeId ? 'success' : 'warning'}>
              {profile?.activeResumeId ? 'Active Resume Linked' : 'No Default Resume'}
            </Badge>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <Input
                id="cand-headline"
                label="Professional Headline"
                placeholder="e.g. Full Stack MERN Engineer"
                value={form.headline}
                onChange={(e) => setForm((p) => ({ ...p, headline: e.target.value }))}
              />

              <Textarea
                id="cand-summary"
                label="Professional Summary"
                rows={3}
                value={form.summary}
                onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
              />

              <div className="grid gap-4 sm:grid-cols-3">
                <Input
                  id="cand-exp"
                  type="number"
                  min="0"
                  max="60"
                  label="Total Experience (Years)"
                  value={form.totalExperienceYears}
                  onChange={(e) => setForm((p) => ({ ...p, totalExperienceYears: e.target.value }))}
                />
                <Select
                  id="cand-edu"
                  label="Highest Education"
                  value={form.highestEducationLevel}
                  onChange={(e) => setForm((p) => ({ ...p, highestEducationLevel: e.target.value }))}
                >
                  <option value="none">None / Unspecified</option>
                  <option value="high_school">High School</option>
                  <option value="diploma">Diploma</option>
                  <option value="bachelors">Bachelors</option>
                  <option value="masters">Masters</option>
                  <option value="doctorate">Doctorate</option>
                </Select>
                <Input
                  id="cand-loc"
                  label="Current Location"
                  placeholder="Bengaluru"
                  value={form.currentLocation}
                  onChange={(e) => setForm((p) => ({ ...p, currentLocation: e.target.value }))}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  id="cand-skills"
                  label="Skills (comma-separated)"
                  placeholder="React, Node.js, MongoDB, TypeScript"
                  value={form.skillsText}
                  onChange={(e) => setForm((p) => ({ ...p, skillsText: e.target.value }))}
                />
                <Input
                  id="cand-pref-loc"
                  label="Preferred Locations (comma-separated)"
                  placeholder="Bengaluru, Remote"
                  value={form.preferredLocations}
                  onChange={(e) => setForm((p) => ({ ...p, preferredLocations: e.target.value }))}
                />
              </div>

              <ProfileSkillTools
                currentSkillsText={form.skillsText}
                onAddSkill={(skillName) =>
                  setForm((p) => {
                    const existing = p.skillsText
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean);
                    if (existing.some((s) => s.toLowerCase() === skillName.toLowerCase())) {
                      return p;
                    }
                    return { ...p, skillsText: [...existing, skillName].join(', ') };
                  })
                }
                onNotice={setNotice}
              />

              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-dark uppercase">Preferred Work Modes</span>
                <div className="flex flex-wrap gap-3 text-xs">
                  {['remote', 'hybrid', 'onsite'].map((mode) => (
                    <label key={mode} className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={form.preferredWorkModes.includes(mode)}
                        onChange={() => toggleWorkMode(mode)}
                      />
                      <span className="capitalize">{mode}</span>
                    </label>
                  ))}
                </div>
              </div>

              <Button type="submit" loading={saving}>
                <Save className="h-4 w-4" aria-hidden="true" />
                Save Profile Changes
              </Button>
            </form>
          </CardContent>
        </Card>

        <ProfileMediaSections profile={profile} onReload={reload} onNotice={setNotice} />
      </div>
    </>
  );
}
