import { Building2, ImagePlus, ShieldCheck, Trash2 } from 'lucide-react';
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
  FileUploadField,
  Input,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '../../../components/ui/index.js';
import { companyApi, resolveApiAssetUrl } from '../../../services/apiClient.js';
import { validateOptionalUrl, validateRequired } from '../../auth/utils/validation.js';
import { useRecruiterCompany, VERIFICATION_BADGE_MAP } from '../hooks/useRecruiterCompany.js';

const EMPTY_FORM = {
  name: '',
  industry: '',
  size: '',
  location: '',
  website: '',
  description: '',
  registrationNumber: '',
  foundedYear: '',
  contactEmail: '',
  contactPhone: '',
};

const toCompanyFormState = (company) => {
  if (!company) return EMPTY_FORM;
  return {
    name: company.name || '',
    industry: company.industry === 'Pending Setup' ? '' : company.industry || '',
    size: company.size || '',
    location: company.location === 'Pending Setup' ? '' : company.location || '',
    website: company.website || '',
    description: company.description?.startsWith('Company profile awaiting')
      ? ''
      : company.description || '',
    registrationNumber: company.businessDetails?.registrationNumber || '',
    foundedYear: company.businessDetails?.foundedYear
      ? String(company.businessDetails.foundedYear)
      : '',
    contactEmail: company.businessDetails?.contactEmail || '',
    contactPhone: company.businessDetails?.contactPhone || '',
  };
};

function CompanyLogoCard({ activeCompany, creatingNew, canEdit, onSaved, onNotice }) {
  const [logoSrc, setLogoSrc] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [lastFailedFile, setLastFailedFile] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);

  const logoPath = !creatingNew && activeCompany?.logoPath ? activeCompany.logoPath : '';

  useEffect(() => {
    if (!logoPath) return;
    let active = true;
    let objUrl = '';
    fetch(resolveApiAssetUrl(logoPath), { credentials: 'include' })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        objUrl = URL.createObjectURL(blob);
        setLogoSrc(objUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [logoPath, activeCompany?.updatedAt]);

  const effectiveLogoSrc = logoPath ? logoSrc : '';

  const handleUploadLogo = async (file) => {
    if (!activeCompany?.id) return;
    setUploading(true);
    setProgress(0);
    setUploadError('');
    onNotice(null);
    try {
      await companyApi.uploadLogo(activeCompany.id, file, { onProgress: setProgress });
      setLastFailedFile(null);
      await onSaved({
        created: false,
        notice: {
          variant: 'success',
          title: 'Company logo updated',
          text: 'Your logo is stored privately on Cloudinary and shown publicly only once your company is verified.',
        },
      });
    } catch (err) {
      setLastFailedFile(file);
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveLogo = async () => {
    if (!activeCompany?.id) return;
    setRemoving(true);
    onNotice(null);
    try {
      await companyApi.deleteLogo(activeCompany.id);
      setConfirmRemove(false);
      await onSaved({
        created: false,
        notice: {
          variant: 'success',
          title: 'Company logo removed',
          text: 'The logo asset was removed from your company profile and cloud storage.',
        },
      });
    } catch (err) {
      setConfirmRemove(false);
      onNotice({ variant: 'error', title: 'Unable to remove logo', text: err.message });
    } finally {
      setRemoving(false);
    }
  };

  return (
    <Card className="lg:col-span-4">
      <CardHeader>
        <CardTitle>Company Logo</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {creatingNew || !activeCompany ? (
          <p className="text-xs text-dark/70">
            Save your company profile first, then upload a company logo image here.
          </p>
        ) : (
          <>
            {effectiveLogoSrc ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-dark/10 bg-background/60 p-4">
                <img
                  src={effectiveLogoSrc}
                  alt={`${activeCompany.name} logo`}
                  className="h-24 w-24 rounded-xl border border-dark/10 object-cover"
                />
                <p className="text-xs font-medium text-dark/75">
                  {activeCompany.logo?.fileName || 'Uploaded company logo'}
                </p>
                {canEdit && (
                  <Button size="sm" variant="outline" onClick={() => setConfirmRemove(true)}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Remove Logo
                  </Button>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dark/10 bg-background/60 p-5 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <ImagePlus className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="mt-2 text-xs text-dark/65">No logo uploaded yet.</p>
              </div>
            )}

            {canEdit && (
              <FileUploadField
                id="company-logo-upload"
                label={effectiveLogoSrc ? 'Replace Company Logo' : 'Upload Company Logo'}
                hint="JPG, JPEG, PNG, or WEBP • Max 5 MB. Delivered publicly only when company is Verified."
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                allowedExtensions={['.jpg', '.jpeg', '.png', '.webp']}
                uploading={uploading}
                progress={progress}
                error={uploadError}
                lastFailedFileName={lastFailedFile?.name || ''}
                onSelectFile={handleUploadLogo}
                onRetry={() => lastFailedFile && handleUploadLogo(lastFailedFile)}
                buttonLabel={effectiveLogoSrc ? 'Replace Logo Image' : 'Upload Logo Image'}
              />
            )}
          </>
        )}
      </CardContent>

      <Modal
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title="Remove company logo?"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmRemove(false)}>
              Cancel
            </Button>
            <Button variant="danger" loading={removing} onClick={handleRemoveLogo}>
              Confirm Remove
            </Button>
          </>
        }
      >
        <p className="text-sm text-dark/75">
          This removes the company logo from your organization profile and private storage.
        </p>
      </Modal>
    </Card>
  );
}

function CompanyProfileForm({ activeCompany, creatingNew, onSaved, onNotice }) {
  const [form, setForm] = useState(() =>
    creatingNew ? EMPTY_FORM : toCompanyFormState(activeCompany),
  );
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const canEdit =
    creatingNew ||
    !activeCompany ||
    ['owner', 'company_admin'].includes(activeCompany.membershipRole);

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {
      name: validateRequired(form.name, 'Company name'),
      industry: validateRequired(form.industry, 'Industry'),
      location: validateRequired(form.location, 'Location'),
      website: validateOptionalUrl(form.website),
      description:
        validateRequired(form.description, 'Company description') ||
        (form.description.trim().length < 10 ? 'Description must be at least 10 characters.' : ''),
    };
    const hasErrors = Object.values(nextErrors).some(Boolean);
    setErrors(nextErrors);

    if (hasErrors) {
      onNotice({
        variant: 'error',
        title: 'Company profile validation failed',
        text: 'Please complete the required fields below.',
      });
      return;
    }

    const payload = {
      name: form.name.trim(),
      industry: form.industry.trim(),
      size: form.size || undefined,
      location: form.location.trim(),
      website: form.website.trim(),
      description: form.description.trim(),
      businessDetails: {
        registrationNumber: form.registrationNumber.trim(),
        foundedYear: form.foundedYear.trim(),
        contactEmail: form.contactEmail.trim(),
        contactPhone: form.contactPhone.trim(),
      },
    };

    setSaving(true);
    onNotice(null);
    try {
      if (creatingNew || !activeCompany) {
        await companyApi.create(payload);
        await onSaved({
          created: true,
          notice: {
            variant: 'success',
            title: 'Company profile created',
            text: 'Your company starts in Pending status. Submit verification when ready.',
          },
        });
      } else {
        await companyApi.update(activeCompany.id, payload);
        await onSaved({
          created: false,
          notice: {
            variant: 'success',
            title: 'Company profile updated',
            text: 'Your organization details have been saved.',
          },
        });
      }
    } catch (err) {
      onNotice({
        variant: 'error',
        title: 'Unable to save company profile',
        text: err.message,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {!canEdit && (
        <AlertBanner variant="info" title="Read-only membership access">
          Your company role ({activeCompany.membershipRole}) allows viewing company details. Only
          Owners and Company Admins can modify company profiles.
        </AlertBanner>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle>
              {creatingNew || !activeCompany ? 'Create Company Profile' : 'Organization Details'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  id="company-name"
                  label="Company Name"
                  required
                  disabled={!canEdit}
                  placeholder="Registered business name"
                  value={form.name}
                  onChange={handleChange('name')}
                  error={errors.name}
                />
                <Input
                  id="company-industry"
                  label="Industry"
                  required
                  disabled={!canEdit}
                  placeholder="e.g. FinTech, SaaS, Healthcare"
                  value={form.industry}
                  onChange={handleChange('industry')}
                  error={errors.industry}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Select
                  id="company-size"
                  label="Company Size"
                  disabled={!canEdit}
                  value={form.size}
                  onChange={handleChange('size')}
                >
                  <option value="">Select size</option>
                  <option value="1-10">1–10 employees</option>
                  <option value="11-50">11–50 employees</option>
                  <option value="51-200">51–200 employees</option>
                  <option value="201-1000">201–1,000 employees</option>
                  <option value="1000+">1,000+ employees</option>
                </Select>

                <Input
                  id="company-location"
                  label="Location"
                  required
                  disabled={!canEdit}
                  placeholder="City, Country"
                  value={form.location}
                  onChange={handleChange('location')}
                  error={errors.location}
                />
              </div>

              <Input
                id="company-website"
                type="url"
                label="Official Website"
                disabled={!canEdit}
                placeholder="https://company.com"
                value={form.website}
                onChange={handleChange('website')}
                error={errors.website}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  id="company-reg-no"
                  label="Registration / CIN Number"
                  disabled={!canEdit}
                  placeholder="Optional business registration ID"
                  value={form.registrationNumber}
                  onChange={handleChange('registrationNumber')}
                />
                <Input
                  id="company-founded"
                  type="number"
                  min="1800"
                  max="2100"
                  label="Founded Year"
                  disabled={!canEdit}
                  placeholder="e.g. 2021"
                  value={form.foundedYear}
                  onChange={handleChange('foundedYear')}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  id="company-contact-email"
                  type="email"
                  label="Business Contact Email"
                  disabled={!canEdit}
                  placeholder="hr@company.com"
                  value={form.contactEmail}
                  onChange={handleChange('contactEmail')}
                />
                <Input
                  id="company-contact-phone"
                  label="Business Contact Phone"
                  disabled={!canEdit}
                  placeholder="+91 ..."
                  value={form.contactPhone}
                  onChange={handleChange('contactPhone')}
                />
              </div>

              <Textarea
                id="company-description"
                label="About the Company"
                required
                disabled={!canEdit}
                placeholder="Describe your mission, products, and hiring culture..."
                value={form.description}
                onChange={handleChange('description')}
                error={errors.description}
              />

              {canEdit && (
                <Button type="submit" loading={saving}>
                  {saving
                    ? 'Saving...'
                    : creatingNew || !activeCompany
                      ? 'Create Company Profile'
                      : 'Save Company Changes'}
                </Button>
              )}
            </form>
          </CardContent>
        </Card>

        <CompanyLogoCard
          activeCompany={activeCompany}
          creatingNew={creatingNew}
          canEdit={canEdit}
          onSaved={onSaved}
          onNotice={onNotice}
        />
      </div>
    </>
  );
}

export function RecruiterCompanyProfilePage() {
  const { companies, activeCompany, selectedId, setSelectedId, loading, error, reload } =
    useRecruiterCompany();

  const [creatingNew, setCreatingNew] = useState(false);
  const [notice, setNotice] = useState(null);

  const statusMeta = activeCompany
    ? VERIFICATION_BADGE_MAP[activeCompany.verificationStatus] || VERIFICATION_BADGE_MAP.pending
    : null;

  return (
    <>
      <PageHeader
        badge="Employer Identity"
        badgeVariant="success"
        title="Company Profile"
        description="Manage organization details used by Admins to verify your company and shown on approved job postings."
        actions={
          <div className="flex flex-wrap gap-2">
            {companies.length > 1 && (
              <Select
                id="company-switcher"
                aria-label="Select company"
                value={selectedId}
                onChange={(e) => {
                  setCreatingNew(false);
                  setSelectedId(e.target.value);
                }}
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.membershipRole})
                  </option>
                ))}
              </Select>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setCreatingNew((prev) => !prev);
                setNotice(null);
              }}
            >
              {creatingNew ? 'Cancel New Company' : 'Create Another Company'}
            </Button>
            <Button to="/recruiter/verification" variant="outline" size="sm">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Verification Status
            </Button>
          </div>
        }
      />

      {error && (
        <AlertBanner variant="error" title="Failed to load company">
          {error}
        </AlertBanner>
      )}

      {notice && (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {notice.text}
        </AlertBanner>
      )}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          {!creatingNew && activeCompany && (
            <Card>
              <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="font-display text-lg font-bold text-dark">
                      {activeCompany.name}
                    </h2>
                    <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                    <Badge variant="neutral">Role: {activeCompany.membershipRole}</Badge>
                  </div>
                  {(activeCompany.rejectionReason || activeCompany.suspensionReason) && (
                    <p className="text-xs font-medium text-red-700">
                      Admin Reason: {activeCompany.suspensionReason || activeCompany.rejectionReason}
                    </p>
                  )}
                </div>
                <Button to="/recruiter/team" variant="outline" size="sm">
                  Manage Team
                </Button>
              </CardContent>
            </Card>
          )}

          {!creatingNew && !activeCompany && (
            <EmptyState
              icon={Building2}
              statusBadge="No Company Linked"
              title="Create your first company profile"
              description="Complete the form below to create a company profile as Owner."
            />
          )}

          <CompanyProfileForm
            key={creatingNew ? 'new' : activeCompany?.id || 'empty'}
            activeCompany={activeCompany}
            creatingNew={creatingNew}
            onNotice={setNotice}
            onSaved={async ({ created, notice: nextNotice }) => {
              if (created) setCreatingNew(false);
              setNotice(nextNotice);
              await reload();
            }}
          />
        </>
      )}
    </>
  );
}
