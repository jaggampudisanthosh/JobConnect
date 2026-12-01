import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertBanner,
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
import { recruiterJobsApi } from '../../../services/apiClient.js';
import { validateRequired } from '../../auth/utils/validation.js';
import { useRecruiterCompany } from '../hooks/useRecruiterCompany.js';

const EMPTY_JOB_FORM = {
  title: '',
  mandatorySkills: '',
  preferredSkills: '',
  experienceLevel: 'fresher',
  minExperienceYears: '0',
  maxExperienceYears: '2',
  requiredEducationLevel: 'bachelors',
  qualifications: '',
  location: '',
  workMode: 'hybrid',
  jobType: 'full-time',
  salaryMin: '',
  salaryMax: '',
  salaryCurrency: 'INR',
  salaryPeriod: 'yearly',
  applicationDeadline: '',
  description: '',
  editReason: '',
};

const toJobFormState = (job) => {
  if (!job) return EMPTY_JOB_FORM;
  return {
    title: job.title || '',
    mandatorySkills: (job.mandatorySkills || []).join(', '),
    preferredSkills: (job.preferredSkills || []).join(', '),
    experienceLevel: job.experienceLevel || 'unspecified',
    minExperienceYears: job.minExperienceYears != null ? String(job.minExperienceYears) : '',
    maxExperienceYears: job.maxExperienceYears != null ? String(job.maxExperienceYears) : '',
    requiredEducationLevel: job.requiredEducationLevel || 'unspecified',
    qualifications: (job.qualifications || []).join('\n'),
    location: job.location || '',
    workMode: job.workMode || 'unspecified',
    jobType: job.jobType || 'full-time',
    salaryMin: job.salaryRange?.min != null ? String(job.salaryRange.min) : '',
    salaryMax: job.salaryRange?.max != null ? String(job.salaryRange.max) : '',
    salaryCurrency: job.salaryRange?.currency || 'INR',
    salaryPeriod: job.salaryRange?.period || 'yearly',
    applicationDeadline: job.applicationDeadline
      ? new Date(job.applicationDeadline).toISOString().slice(0, 10)
      : '',
    description: job.description || '',
    editReason: '',
  };
};

function JobEditorForm({ companyId, job, isEditing, onNotice, onComplete }) {
  const [form, setForm] = useState(() => toJobFormState(job));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const isLivePublished = isEditing && job?.status === 'open' && job?.approvalState === 'approved';

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const minExp = form.minExperienceYears !== '' ? Number(form.minExperienceYears) : null;
    const maxExp = form.maxExperienceYears !== '' ? Number(form.maxExperienceYears) : null;
    const salMin = form.salaryMin !== '' ? Number(form.salaryMin) : null;
    const salMax = form.salaryMax !== '' ? Number(form.salaryMax) : null;

    const nextErrors = {
      title: validateRequired(form.title, 'Job title'),
      description:
        validateRequired(form.description, 'Job description') ||
        (form.description.trim().length < 20
          ? 'Description must be at least 20 characters.'
          : ''),
      maxExperienceYears:
        minExp !== null && maxExp !== null && maxExp < minExp
          ? 'Max experience must be >= min experience.'
          : '',
      salaryMax:
        salMin !== null && salMax !== null && salMax < salMin
          ? 'Max salary must be >= min salary.'
          : '',
    };

    const hasErrors = Object.values(nextErrors).some(Boolean);
    setErrors(nextErrors);
    if (hasErrors) {
      onNotice({
        variant: 'error',
        title: 'Job validation failed',
        text: 'Please review the highlighted fields.',
      });
      return;
    }

    const splitCsv = (str) =>
      str
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      jobType: form.jobType,
      workMode: form.workMode,
      location: form.location.trim(),
      experienceLevel: form.experienceLevel,
      minExperienceYears: minExp,
      maxExperienceYears: maxExp,
      requiredEducationLevel: form.requiredEducationLevel,
      qualifications: form.qualifications
        .split('\n')
        .map((q) => q.trim())
        .filter(Boolean),
      mandatorySkills: splitCsv(form.mandatorySkills),
      preferredSkills: splitCsv(form.preferredSkills),
      salaryRange:
        salMin !== null || salMax !== null
          ? {
              ...(salMin !== null ? { min: salMin } : {}),
              ...(salMax !== null ? { max: salMax } : {}),
              currency: form.salaryCurrency.trim() || 'INR',
              period: form.salaryPeriod,
            }
          : null,
      applicationDeadline: form.applicationDeadline
        ? new Date(`${form.applicationDeadline}T23:59:59.000Z`).toISOString()
        : null,
      ...(isLivePublished && form.editReason.trim() ? { editReason: form.editReason.trim() } : {}),
    };

    setSaving(true);
    onNotice(null);
    try {
      if (isEditing) {
        const res = await recruiterJobsApi.update(companyId, job.id, payload);
        onComplete({
          notice: {
            variant: 'success',
            title: res.reapprovalRequired
              ? 'Edit request submitted for Admin review'
              : 'Job updated',
            text: res.reapprovalRequired
              ? 'The current approved job remains live while important field changes await Admin approval.'
              : 'Changes saved cleanly.',
          },
        });
      } else {
        await recruiterJobsApi.createDraft(companyId, payload);
        onComplete({
          notice: {
            variant: 'success',
            title: 'Job draft created',
            text: 'Saved as Draft (Hidden). Submit it from Job Management when ready.',
          },
        });
      }
    } catch (err) {
      onNotice({ variant: 'error', title: 'Save failed', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {isLivePublished
            ? 'Edit Published Job (Selective Reapproval Enabled)'
            : 'Job Requirements & Matching Fields'}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLivePublished && (
          <AlertBanner variant="info" title="Selective Reapproval Policy" className="mb-5">
            Minor edits (such as job description wording) take effect immediately. Important edits
            to title, skills, salary, eligibility, location, or deadline create a pending edit
            request while keeping the currently approved job live.
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <Input
            id="job-title"
            label="Job Title"
            required
            placeholder="e.g. Full-Stack MERN Developer"
            value={form.title}
            onChange={handleChange('title')}
            error={errors.title}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="job-mandatory-skills"
              label="Mandatory Skills (50 pts weight)"
              placeholder="Comma-separated: React, Node.js, MongoDB"
              value={form.mandatorySkills}
              onChange={handleChange('mandatorySkills')}
            />
            <Input
              id="job-preferred-skills"
              label="Preferred Skills (20 pts weight)"
              placeholder="Comma-separated: Tailwind CSS, Socket.IO"
              value={form.preferredSkills}
              onChange={handleChange('preferredSkills')}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <Select
              id="job-exp-level"
              label="Experience Level"
              value={form.experienceLevel}
              onChange={handleChange('experienceLevel')}
            >
              <option value="unspecified">Unspecified</option>
              <option value="fresher">Fresher</option>
              <option value="junior">Junior</option>
              <option value="mid">Mid</option>
              <option value="senior">Senior</option>
            </Select>
            <Input
              id="job-min-exp"
              type="number"
              min="0"
              label="Min Exp (yrs)"
              value={form.minExperienceYears}
              onChange={handleChange('minExperienceYears')}
            />
            <Input
              id="job-max-exp"
              type="number"
              min="0"
              label="Max Exp (yrs)"
              value={form.maxExperienceYears}
              onChange={handleChange('maxExperienceYears')}
              error={errors.maxExperienceYears}
            />
            <Select
              id="job-education"
              label="Education (10 pts)"
              value={form.requiredEducationLevel}
              onChange={handleChange('requiredEducationLevel')}
            >
              <option value="unspecified">Unspecified</option>
              <option value="none">No Formal Requirement</option>
              <option value="high_school">High School</option>
              <option value="diploma">Diploma</option>
              <option value="bachelors">Bachelor&apos;s Degree</option>
              <option value="masters">Master&apos;s Degree</option>
              <option value="doctorate">Doctorate</option>
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              id="job-location"
              label="Location"
              placeholder="e.g. Bengaluru, India"
              value={form.location}
              onChange={handleChange('location')}
            />
            <Select
              id="job-work-mode"
              label="Work Arrangement (5 pts)"
              value={form.workMode}
              onChange={handleChange('workMode')}
            >
              <option value="unspecified">Unspecified</option>
              <option value="remote">Remote</option>
              <option value="hybrid">Hybrid</option>
              <option value="onsite">On-site</option>
            </Select>
            <Select
              id="job-type"
              label="Job Type"
              value={form.jobType}
              onChange={handleChange('jobType')}
            >
              <option value="full-time">Full-time</option>
              <option value="part-time">Part-time</option>
              <option value="internship">Internship</option>
              <option value="contract">Contract</option>
              <option value="remote">Remote</option>
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <Input
              id="job-sal-min"
              type="number"
              min="0"
              label="Salary Min"
              placeholder="e.g. 600000"
              value={form.salaryMin}
              onChange={handleChange('salaryMin')}
            />
            <Input
              id="job-sal-max"
              type="number"
              min="0"
              label="Salary Max"
              placeholder="e.g. 1200000"
              value={form.salaryMax}
              onChange={handleChange('salaryMax')}
              error={errors.salaryMax}
            />
            <Input
              id="job-sal-currency"
              label="Currency"
              value={form.salaryCurrency}
              onChange={handleChange('salaryCurrency')}
            />
            <Input
              id="job-deadline"
              type="date"
              label="Application Deadline"
              value={form.applicationDeadline}
              onChange={handleChange('applicationDeadline')}
            />
          </div>

          <Textarea
            id="job-qualifications"
            label="Qualifications (One per line, optional)"
            rows={3}
            placeholder="B.Tech / B.E. in Computer Science or equivalent experience"
            value={form.qualifications}
            onChange={handleChange('qualifications')}
          />

          <Textarea
            id="job-description"
            label="Role Description & Responsibilities"
            required
            rows={5}
            placeholder="Describe day-to-day responsibilities, project scope, and expectations (min 20 characters)..."
            value={form.description}
            onChange={handleChange('description')}
            error={errors.description}
          />

          {isLivePublished && (
            <Input
              id="job-edit-reason"
              label="Reason for Update (for Admin audit if important fields changed)"
              placeholder="e.g. Updated salary range and added TypeScript requirement"
              value={form.editReason}
              onChange={handleChange('editReason')}
            />
          )}

          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={saving}>
              {saving ? 'Saving...' : isEditing ? 'Save Job Changes' : 'Save Job Draft'}
            </Button>
            <Button to="/recruiter/jobs" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function RecruiterJobFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEditing = Boolean(id);

  const { activeCompany, loading: companyLoading } = useRecruiterCompany();
  const [jobData, setJobData] = useState(null);
  const [jobLoading, setJobLoading] = useState(isEditing);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!isEditing || !activeCompany?.id) return;
    let active = true;
    recruiterJobsApi
      .getDetails(activeCompany.id, id)
      .then((res) => {
        if (active) setJobData(res.job);
      })
      .catch((err) => {
        if (active) setNotice({ variant: 'error', title: 'Failed to load job', text: err.message });
      })
      .finally(() => {
        if (active) setJobLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeCompany?.id, id, isEditing]);

  return (
    <>
      <div className="flex items-center">
        <Button to="/recruiter/jobs" variant="ghost" size="sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Job Management
        </Button>
      </div>

      <PageHeader
        badge={isEditing ? 'Edit Job' : 'New Job Draft'}
        badgeVariant="success"
        title={isEditing ? 'Edit Job Posting' : 'Create Job Draft'}
        description="All new jobs start as hidden drafts and follow company verification and first-job approval rules."
      />

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      {companyLoading || (isEditing && jobLoading) ? (
        <LoadingSkeleton rows={5} />
      ) : !activeCompany ? (
        <AlertBanner variant="warning" title="Company required">
          Create or join a company before creating job postings.
        </AlertBanner>
      ) : (
        <JobEditorForm
          key={isEditing ? jobData?.id || 'loading' : `new-${activeCompany.id}`}
          companyId={activeCompany.id}
          job={jobData}
          isEditing={isEditing}
          onNotice={setNotice}
          onComplete={({ notice: nextNotice }) => {
            setNotice(nextNotice);
            if (!isEditing) {
              navigate('/recruiter/jobs');
            }
          }}
        />
      )}
    </>
  );
}
