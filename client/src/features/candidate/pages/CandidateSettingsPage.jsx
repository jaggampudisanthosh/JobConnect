import { Shield } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  AlertBanner,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  LoadingSkeleton,
  PageHeader,
} from '../../../components/ui/index.js';
import { notificationsApi } from '../../../services/apiClient.js';

export function CandidateSettingsPage() {
  const [inAppEnabled, setInAppEnabled] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [jobAlertsEmailEnabled, setJobAlertsEmailEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    notificationsApi
      .getPreferences()
      .then((res) => {
        if (!active || !res?.preferences) return;
        setInAppEnabled(res.preferences.inAppEnabled !== false);
        setEmailEnabled(res.preferences.emailEnabled !== false);
        setJobAlertsEmailEnabled(res.preferences.jobAlertsEmailEnabled !== false);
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

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await notificationsApi.updatePreferences({
        inAppEnabled,
        emailEnabled,
        jobAlertsEmailEnabled,
      });
      setInAppEnabled(res.preferences.inAppEnabled !== false);
      setEmailEnabled(res.preferences.emailEnabled !== false);
      setJobAlertsEmailEnabled(res.preferences.jobAlertsEmailEnabled !== false);
      setNotice({
        variant: 'success',
        title: 'Preferences saved',
        text: 'Your notification preferences have been persisted to your account.',
      });
    } catch (err) {
      setNotice({ variant: 'error', title: 'Save failed', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSkeleton rows={3} />;

  return (
    <>
      <PageHeader
        badge="Preferences"
        title="Candidate Settings"
        description="Manage real-time notification channels, job alert emails, and session security."
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Notification Preferences</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-start justify-between gap-4 rounded-xl border border-dark/10 p-4 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-dark">In-App Real-Time Notifications</p>
                <p className="mt-0.5 text-xs text-dark/65">
                  Receive live Socket.IO alerts for application updates and interview schedules.
                </p>
              </div>
              <input
                type="checkbox"
                checked={inAppEnabled}
                onChange={(e) => setInAppEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 accent-primary"
              />
            </label>

            <label className="flex items-start justify-between gap-4 rounded-xl border border-dark/10 p-4 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-dark">Email Notifications (Resend)</p>
                <p className="mt-0.5 text-xs text-dark/65">
                  Receive important status changes, interview invitations, reminders, and updates.
                </p>
              </div>
              <input
                type="checkbox"
                checked={emailEnabled}
                onChange={(e) => setEmailEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 accent-primary"
              />
            </label>

            <label className="flex items-start justify-between gap-4 rounded-xl border border-dark/10 p-4 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-dark">Saved Search Job Alert Emails</p>
                <p className="mt-0.5 text-xs text-dark/65">
                  Send email alerts when newly published verified jobs match your saved searches.
                </p>
              </div>
              <input
                type="checkbox"
                checked={jobAlertsEmailEnabled}
                onChange={(e) => setJobAlertsEmailEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 accent-primary"
              />
            </label>

            <Button loading={saving} onClick={handleSave}>
              Save Preferences
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-primary" aria-hidden="true" />
            <CardTitle>Session &amp; Security</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed text-dark/70">
              Sessions use HttpOnly JWT cookies with refresh token rotation, reuse detection, and
              CSRF double-submit verification. Real-time Socket.IO connections validate your active
              HttpOnly session cookie on every handshake.
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
