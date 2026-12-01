import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertBanner, Button, Input } from '../../../components/ui/index.js';
import { AuthShell } from '../components/AuthShell.jsx';
import { getDashboardPathForRole, useAuth } from '../context/authContext.js';
import { validateEmail, validateRequired } from '../utils/validation.js';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {
      email: validateEmail(email),
      password: validateRequired(password, 'Password'),
    };
    const hasErrors = Object.values(nextErrors).some(Boolean);
    setErrors(nextErrors);

    if (hasErrors) {
      setStatusMessage({
        variant: 'error',
        title: 'Please fix the highlighted fields',
        text: 'Both a valid email and password are required.',
      });
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);
    try {
      const signedInUser = await login({ email: email.trim(), password });
      const requestedPath = location.state?.from?.pathname || '';
      const rolePrefix = `/${signedInUser.role}`;
      const isCrossRolePortalPath =
        (requestedPath.startsWith('/candidate') ||
          requestedPath.startsWith('/recruiter') ||
          requestedPath.startsWith('/admin')) &&
        !requestedPath.startsWith(rolePrefix);
      const redirectTo =
        requestedPath && !isCrossRolePortalPath
          ? requestedPath
          : getDashboardPathForRole(signedInUser.role);
      navigate(redirectTo, { replace: true });
    } catch (error) {
      setStatusMessage({
        variant: error.code === 'EMAIL_NOT_VERIFIED' ? 'warning' : 'error',
        title: error.code === 'EMAIL_NOT_VERIFIED' ? 'Email verification required' : 'Sign in failed',
        text: error.message,
        showResendLink: error.code === 'EMAIL_NOT_VERIFIED',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      badge="Account Sign In"
      title="Welcome back to JobConnect"
      subtitle="Sign in with your verified Candidate, Recruiter, or Admin credentials."
      footer={
        <div className="space-y-2">
          <p>
            Don&apos;t have an account?{' '}
            <Link to="/register/candidate" className="font-semibold text-primary hover:underline">
              Candidate Signup
            </Link>{' '}
            or{' '}
            <Link to="/register/recruiter" className="font-semibold text-primary hover:underline">
              Recruiter Signup
            </Link>
          </p>
          <p className="text-xs text-dark/55">
            Admin accounts are provisioned securely via CLI and cannot be registered publicly.
          </p>
        </div>
      }
    >
      {statusMessage && (
        <AlertBanner variant={statusMessage.variant} title={statusMessage.title} className="mb-5">
          <p>{statusMessage.text}</p>
          {statusMessage.showResendLink && (
            <Link
              to={`/verify-email?email=${encodeURIComponent(email.trim())}`}
              className="mt-2 inline-block font-semibold text-primary hover:underline"
            >
              Resend verification email &rarr;
            </Link>
          )}
        </AlertBanner>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Input
          id="login-email"
          type="email"
          label="Email Address"
          required
          icon={Mail}
          placeholder="you@example.com"
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (errors.email) setErrors((prev) => ({ ...prev, email: '' }));
          }}
          error={errors.email}
        />

        <Input
          id="login-password"
          type={showPassword ? 'text' : 'password'}
          label="Password"
          required
          icon={Lock}
          placeholder="Enter your password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (errors.password) setErrors((prev) => ({ ...prev, password: '' }));
          }}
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

        <div className="flex items-center justify-between text-xs">
          <Link to="/verify-email" className="font-medium text-dark/65 hover:text-primary">
            Verify email / Resend link
          </Link>
          <Link to="/forgot-password" className="font-semibold text-primary hover:underline">
            Forgot password?
          </Link>
        </div>

        <Button type="submit" size="lg" loading={submitting} className="w-full">
          {submitting ? 'Signing In...' : 'Sign In'}
        </Button>
      </form>
    </AuthShell>
  );
}
