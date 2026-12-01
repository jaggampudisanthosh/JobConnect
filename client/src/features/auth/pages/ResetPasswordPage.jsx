import { Eye, EyeOff, Lock } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertBanner, Button, Input } from '../../../components/ui/index.js';
import { authApi } from '../../../services/apiClient.js';
import { AuthShell } from '../components/AuthShell.jsx';
import { validatePassword } from '../utils/validation.js';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {
      password: validatePassword(password),
      confirmPassword: confirmPassword !== password ? 'Passwords do not match.' : '',
    };
    const hasErrors = Object.values(nextErrors).some(Boolean);
    setErrors(nextErrors);

    if (!token) {
      setStatusMessage({
        variant: 'error',
        title: 'Reset token missing',
        text: 'Open the password reset link from your email or request a new reset link.',
      });
      return;
    }

    if (hasErrors) return;

    setSubmitting(true);
    setStatusMessage(null);
    try {
      const response = await authApi.resetPassword({ token, newPassword: password });
      setStatusMessage({
        variant: 'success',
        title: 'Password updated',
        text: response.message,
      });
      setPassword('');
      setConfirmPassword('');
    } catch (error) {
      setStatusMessage({
        variant: 'error',
        title: 'Password reset failed',
        text: error.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      badge="Set New Password"
      title="Choose a new password"
      subtitle="Completing a password reset invalidates all existing active sessions."
      footer={
        <Link to="/login" className="font-semibold text-primary hover:underline">
          Return to Sign In
        </Link>
      }
    >
      {statusMessage && (
        <AlertBanner variant={statusMessage.variant} title={statusMessage.title} className="mb-5">
          {statusMessage.text}
        </AlertBanner>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Input
          id="reset-password"
          type={showPassword ? 'text' : 'password'}
          label="New Password"
          required
          icon={Lock}
          placeholder="Minimum 8 characters"
          helperText="Use at least 8 characters with uppercase, lowercase, and a number."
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

        <Input
          id="reset-confirm-password"
          type={showPassword ? 'text' : 'password'}
          label="Confirm New Password"
          required
          icon={Lock}
          placeholder="Re-enter new password"
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            if (errors.confirmPassword) setErrors((prev) => ({ ...prev, confirmPassword: '' }));
          }}
          error={errors.confirmPassword}
        />

        <Button type="submit" size="lg" loading={submitting} className="w-full">
          {submitting ? 'Updating Password...' : 'Reset Password'}
        </Button>
      </form>
    </AuthShell>
  );
}
