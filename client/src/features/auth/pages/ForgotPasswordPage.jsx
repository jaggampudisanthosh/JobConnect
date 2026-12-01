import { ArrowLeft, Mail } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertBanner, Button, Input } from '../../../components/ui/index.js';
import { authApi } from '../../../services/apiClient.js';
import { AuthShell } from '../components/AuthShell.jsx';
import { validateEmail } from '../utils/validation.js';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const emailError = validateEmail(email);
    setError(emailError);

    if (emailError) {
      setStatusMessage({
        variant: 'error',
        title: 'Invalid email address',
        text: 'Please provide a valid email address to continue.',
      });
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);
    try {
      const response = await authApi.forgotPassword({ email: email.trim() });
      setStatusMessage({
        variant: 'success',
        title: 'Request submitted',
        text: response.message,
      });
    } catch (err) {
      setStatusMessage({
        variant: 'error',
        title: 'Unable to submit request',
        text: err.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      badge="Password Recovery"
      title="Reset your password"
      subtitle="Enter your registered email address to receive a single-use password reset link."
      footer={
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Sign In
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
          id="forgot-email"
          type="email"
          label="Registered Email Address"
          required
          icon={Mail}
          placeholder="you@example.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (error) setError('');
          }}
          error={error}
        />

        <Button type="submit" size="lg" loading={submitting} className="w-full">
          {submitting ? 'Sending Reset Link...' : 'Send Password Reset Link'}
        </Button>
      </form>
    </AuthShell>
  );
}
