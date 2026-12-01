import { Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertBanner, Button, Input, Select } from '../../../components/ui/index.js';
import { AuthShell } from '../components/AuthShell.jsx';
import { useAuth } from '../context/authContext.js';
import { validateEmail, validatePassword, validateRequired } from '../utils/validation.js';

export function CandidateRegisterPage() {
  const { registerCandidate } = useAuth();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    experienceLevel: 'fresher',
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
      fullName: validateRequired(form.fullName, 'Full name'),
      email: validateEmail(form.email),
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
        text: 'Please resolve the highlighted fields below.',
      });
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);
    try {
      const response = await registerCandidate({
        name: form.fullName.trim(),
        email: form.email.trim(),
        experienceLevel: form.experienceLevel,
        password: form.password,
      });
      setStatusMessage({
        variant: 'success',
        title: 'Candidate account created',
        text: response.message,
        registeredEmail: form.email.trim(),
      });
      setForm({
        fullName: '',
        email: '',
        experienceLevel: 'fresher',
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
      badge="Candidate Registration"
      title="Create your Candidate account"
      subtitle="Build your professional profile, verify eligibility, and track applications transparently."
      footer={
        <div className="space-y-1.5">
          <p>
            Hiring for a company?{' '}
            <Link to="/register/recruiter" className="font-semibold text-primary hover:underline">
              Register as Recruiter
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
          id="cand-name"
          label="Full Name"
          required
          icon={User}
          placeholder="Alex Rivera"
          value={form.fullName}
          onChange={updateField('fullName')}
          error={errors.fullName}
        />

        <Input
          id="cand-email"
          type="email"
          label="Email Address"
          required
          icon={Mail}
          placeholder="alex@example.com"
          value={form.email}
          onChange={updateField('email')}
          error={errors.email}
        />

        <Select
          id="cand-exp"
          label="Career Stage"
          value={form.experienceLevel}
          onChange={updateField('experienceLevel')}
        >
          <option value="fresher">Fresher / Entry Level</option>
          <option value="experienced">Experienced Professional</option>
        </Select>

        <Input
          id="cand-password"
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
          id="cand-confirm-password"
          type={showPassword ? 'text' : 'password'}
          label="Confirm Password"
          required
          icon={Lock}
          placeholder="Re-enter password"
          value={form.confirmPassword}
          onChange={updateField('confirmPassword')}
          error={errors.confirmPassword}
        />

        <Button type="submit" size="lg" loading={submitting} className="w-full">
          {submitting ? 'Creating Account...' : 'Create Candidate Account'}
        </Button>
      </form>
    </AuthShell>
  );
}
