import { useState } from 'react';
import { AlertBanner, Button, Input, Modal, Select, Textarea } from '../../../components/ui/index.js';
import { interviewsApi } from '../../../services/apiClient.js';
import {
  COMMON_TIMEZONES,
  getLocalTimezone,
  toDateTimeLocalInputs,
  zonedDateTimeToIso,
} from '../../../utils/timezone.js';

export function InterviewScheduleModal({
  open,
  onClose,
  companyId,
  applicationId = '',
  applications = [],
  existingInterview = null,
  teamMembers = [],
  onSaved,
}) {
  const defaultTz = existingInterview?.timezone || getLocalTimezone() || 'Asia/Kolkata';
  const tzOptions = COMMON_TIMEZONES.includes(defaultTz)
    ? COMMON_TIMEZONES
    : [defaultTz, ...COMMON_TIMEZONES];

  const initialDt = toDateTimeLocalInputs(existingInterview?.scheduledAt, defaultTz);

  const [selectedAppId, setSelectedAppId] = useState(
    applicationId || applications[0]?.id || '',
  );
  const [date, setDate] = useState(initialDt.date || '');
  const [time, setTime] = useState(initialDt.time || '10:00');
  const [timezone, setTimezone] = useState(defaultTz);
  const [durationMinutes, setDurationMinutes] = useState(
    String(existingInterview?.durationMinutes || 45),
  );
  const [mode, setMode] = useState(existingInterview?.mode || 'online');
  const [meetingLink, setMeetingLink] = useState(existingInterview?.meetingLink || '');
  const [physicalLocation, setPhysicalLocation] = useState(
    existingInterview?.physicalLocation || '',
  );
  const [instructions, setInstructions] = useState(existingInterview?.instructions || '');
  const [interviewerIds, setInterviewerIds] = useState(
    existingInterview?.interviewerIds || [],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const toggleInterviewer = (uid) => {
    setInterviewerIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const scheduledAt = zonedDateTimeToIso(date, time, timezone);
    if (!scheduledAt) {
      setError('Please pick a valid interview date and start time.');
      return;
    }

    const payload = {
      scheduledAt,
      timezone,
      durationMinutes: Number(durationMinutes),
      mode,
      meetingLink: mode === 'online' ? meetingLink.trim() : '',
      physicalLocation: mode === 'in-person' ? physicalLocation.trim() : '',
      instructions: instructions.trim(),
      interviewerIds,
    };

    setSaving(true);
    try {
      const targetAppId = applicationId || selectedAppId;
      const res = existingInterview
        ? await interviewsApi.updateInterview(companyId, existingInterview.id, payload)
        : await interviewsApi.scheduleInterview(companyId, targetAppId, payload);
      onSaved?.(res.interview);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={existingInterview ? 'Update Interview Slot' : 'Schedule Fixed Interview Slot'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="interview-slot-form" loading={saving}>
            {existingInterview ? 'Save Slot Changes' : 'Propose Fixed Slot'}
          </Button>
        </>
      }
    >
      <form id="interview-slot-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <AlertBanner variant="error" title="Could not save interview">
            {error}
          </AlertBanner>
        )}

        {!existingInterview && !applicationId && (
          <Select
            id="interview-app-select"
            label="Candidate Application"
            required
            value={selectedAppId}
            onChange={(e) => setSelectedAppId(e.target.value)}
          >
            {applications.map((app) => (
              <option key={app.id} value={app.id}>
                {app.candidateSnapshot?.fullName || app.candidateName || 'Candidate'} —{' '}
                {app.jobSnapshot?.title || app.jobTitle || 'Role'} ({app.status})
              </option>
            ))}
          </Select>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            id="interview-date"
            type="date"
            label="Date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <Input
            id="interview-time"
            type="time"
            label="Start Time"
            required
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            id="interview-timezone"
            label="Slot IANA Timezone"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
          >
            {tzOptions.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </Select>
          <Input
            id="interview-duration"
            type="number"
            min="10"
            max="480"
            label="Duration (Minutes)"
            required
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(e.target.value)}
          />
        </div>

        <Select
          id="interview-mode"
          label="Interview Mode"
          value={mode}
          onChange={(e) => setMode(e.target.value)}
        >
          <option value="online">Online (Video / Remote)</option>
          <option value="in-person">In-Person (Office Venue)</option>
        </Select>

        {mode === 'online' ? (
          <Input
            id="interview-meeting-link"
            type="url"
            label="Meeting URL"
            placeholder="https://meet.google.com/abc-defg-hij"
            required
            value={meetingLink}
            onChange={(e) => setMeetingLink(e.target.value)}
          />
        ) : (
          <Input
            id="interview-location"
            label="Physical Office Location"
            placeholder="Floor 4, Tech Park, Bengaluru"
            required
            value={physicalLocation}
            onChange={(e) => setPhysicalLocation(e.target.value)}
          />
        )}

        {teamMembers.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-semibold text-dark">
              Assigned Interviewers ({interviewerIds.length} selected)
            </p>
            <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-xl border border-dark/15 p-2.5">
              {teamMembers.map((member) => (
                <label
                  key={member.userId}
                  className="flex items-center justify-between gap-2 text-xs text-dark/80 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={interviewerIds.includes(member.userId)}
                      onChange={() => toggleInterviewer(member.userId)}
                      className="h-3.5 w-3.5 accent-primary"
                    />
                    <span className="font-medium text-dark">{member.name}</span>
                  </span>
                  <span className="text-[11px] text-dark/55">{member.role}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        <Textarea
          id="interview-instructions"
          label="Instructions for Candidate (Optional)"
          rows={2}
          placeholder="Please join 5 minutes early with a valid photo ID."
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
        />
      </form>
    </Modal>
  );
}
