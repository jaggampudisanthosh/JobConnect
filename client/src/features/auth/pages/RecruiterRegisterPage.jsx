import { Building2, Eye, EyeOff, Globe, Lock, Mail, User } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertBanner, Button, Input } from '../../../components/ui/index.js';
import { AuthShell } from '../components/AuthShell.jsx';
import { useAuth } from '../context/authContext.js';
import {
  validateEmail,
  validateOptionalUrl,
  validatePassword,
  validateRequired,
} from '../utils/validation.js';

export function RecruiterRegisterPage() {
  const { registerRecruiter } = useAuth();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    companyName: '',
    companyWebsite: '',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  const updateField = (field) => (event) => {
    const value = event.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {
      fullName: validateRequired(form.fullName, 'Recruiter name'),
      email: validateEmail(form.email),
      companyName: validateRequired(form.companyName, 'Company name'),
      companyWebsite: validateOptionalUrl(form.companyWebsite),
      password: validatePassword(form.password),
      confirmPassword:
        form.confirmPassword !== form.password ? 'Passwords do not match.' : '',
    };
    const hasErrors = Object.values(nextErrors).some(Boolean);
    setErrors(nextErrors);

    if (hasErrors) {
      setStatusMessage({
        variant: 'error',
        title: 'Registration validation failed',
        text: 'Please correct the highlighted fields below.',
      });
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);
    try {
      const response = await registerRecruiter({
        name: form.fullName.trim(),
        email: form.email.trim(),
        companyName: form.companyName.trim(),
        companyWebsite: form.companyWebsite.trim(),
        password: form.password,
      });
      setStatusMessage({
        variant: 'success',
        title: 'Recruiter account created',
        text: response.message,
        registeredEmail: form.email.trim(),
      });
      setForm({
        fullName: '',
        email: '',
        companyName: '',
        companyWebsite: '',
        password: '',
        confirmPassword: '',
      });
    } catch (error) {
      setStatusMessage({
        variant: 'error',
        title: 'Registration failed',
        text: error.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      badge="Recruiter Registration"
      title="Create a Recruiter account"
      subtitle="Register to manage your company profile and draft openings. Jobs become visible to candidates once Admin approves your company."
      footer={
        <div className="space-y-1.5">
          <p>
            Looking for jobs?{' '}
            <Link to="/register/candidate" className="font-semibold text-primary hover:underline">
              Register as Candidate
            </Link>
          </p>
          <p>
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-primary hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      }
    >
      {statusMessage && (
        <AlertBanner variant={statusMessage.variant} title={statusMessage.title} className="mb-5">
          <p>{statusMessage.text}</p>
          {statusMessage.registeredEmail && (
            <Link
              to={`/verify-email?email=${encodeURIComponent(statusMessage.registeredEmail)}`}
              className="mt-2 inline-block font-semibold text-primary hover:underline"
            >
              Go to Email Verification &rarr;
            </Link>
          )}
        </AlertBanner>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Input
          id="rec-name"
          label="Full Name"
          required
          icon={User}
          placeholder="Jordan Lee"
          value={form.fullName}
          onChange={updateField('fullName')}
          error={errors.fullName}
        />

        <Input
          id="rec-email"
          type="email"
          label="Work Email"
          required
          icon={Mail}
          placeholder="jordan@company.com"
          value={form.email}
          onChange={updateField('email')}
          error={errors.email}
        />

        <Input
          id="rec-company"
          label="Company Name"
          required
          icon={Building2}
          placeholder="Your company legal or brand name"
          value={form.companyName}
          onChange={updateField('companyName')}
          error={errors.companyName}
        />

        <Input
          id="rec-website"
          type="url"
          label="Company Website"
          icon={Globe}
          placeholder="https://company.com"
          helperText="Optional, helps Admin verify your company faster."
          value={form.companyWebsite}
          onChange={updateField('companyWebsite')}
          error={errors.companyWebsite}
        />

        <Input
          id="rec-password"
          type={showPassword ? 'text' : 'password'}
          label="Password"
          required
          icon={Lock}
          placeholder="Minimum 8 characters"
          helperText="Use at least 8 characters with uppercase, lowercase, and a number."
          value={form.password}
          onChange={updateField('password')}
          error={errors.password}
          rightElement={
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="text-dark/55 hover:text-dark cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
        />

        <Input
          id="rec-confirm-password"
          type={showPassword ? 'text' : 'password'}
          label="Confirm Password"
          required
          icon={Lock}
          placeholder="Re-enter password"
          value={form.confirmPassword}
          onChange={updateField('confirmPassword')}
          error={errors.confirmPassword}
        />

        <Button type="submit" variant="secondary" size="lg" loading={submitting} className="w-full">
          {submitting ? 'Creating Recruiter Account...' : 'Create Recruiter Account'}
        </Button>
      </form>
    </AuthShell>
  );
}
