import { CheckCircle2, Clock, Loader2, Mail, MailWarning } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertBanner, Badge, Button, Input } from '../../../components/ui/index.js';
import { authApi } from '../../../services/apiClient.js';
import { AuthShell } from '../components/AuthShell.jsx';
import { validateEmail } from '../utils/validation.js';

const STATUS_UI = {
  verifying: {
    badge: 'Verifying Token',
    badgeVariant: 'primary',
    icon: Loader2,
    iconColor: 'text-primary bg-primary/10 animate-spin',
    title: 'Verifying your email address...',
    description: 'Validating your single-use verification token with JobConnect.',
  },
  pending: {
    badge: 'Verification Pending',
    badgeVariant: 'warning',
    icon: Clock,
    iconColor: 'text-amber-600 bg-amber-50',
    title: 'Verify your email address',
    description:
      'Open the verification link sent to your inbox, or enter your email below to request a new verification email.',
  },
  success: {
    badge: 'Email Verified',
    badgeVariant: 'success',
    icon: CheckCircle2,
    iconColor: 'text-success bg-success/10',
    title: 'Your email address is verified',
    description: 'Your account is active and ready. You can now sign in to JobConnect.',
  },
  expired: {
    badge: 'Link Expired or Invalid',
    badgeVariant: 'danger',
    icon: MailWarning,
    iconColor: 'text-red-600 bg-red-50',
    title: 'Verification link is invalid or expired',
    description:
      'Verification tokens expire and can only be used once. Request a fresh verification link below.',
  },
};

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const initialStatus = searchParams.get('status');

  const [statusKey, setStatusKey] = useState(
    token ? 'verifying' : STATUS_UI[initialStatus] ? initialStatus : 'pending',
  );
  const [apiMessage, setApiMessage] = useState(null);
  const [resendEmail, setResendEmail] = useState(searchParams.get('email') || '');
  const [resendError, setResendError] = useState('');
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    authApi
      .verifyEmail({ token })
      .then((res) => {
        if (!active) return;
        setStatusKey('success');
        setApiMessage({ variant: 'success', text: res.message });
      })
      .catch((err) => {
        if (!active) return;
        setStatusKey('expired');
        setApiMessage({ variant: 'error', text: err.message });
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleResend = async (event) => {
    event.preventDefault();
    const emailErr = validateEmail(resendEmail);
    setResendError(emailErr);
    if (emailErr) return;

    setResending(true);
    setApiMessage(null);
    try {
      const res = await authApi.resendVerification({ email: resendEmail.trim() });
      setApiMessage({ variant: 'success', text: res.message });
    } catch (err) {
      setApiMessage({ variant: 'error', text: err.message });
    } finally {
      setResending(false);
    }
  };

  const current = STATUS_UI[statusKey] || STATUS_UI.pending;
  const Icon = current.icon;

  return (
    <AuthShell
      badge="Email Verification"
      title={current.title}
      subtitle={current.description}
    >
      <div className="mb-5 flex items-center gap-3">
        <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${current.iconColor}`}>
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <Badge variant={current.badgeVariant}>{current.badge}</Badge>
      </div>

      {apiMessage && (
        <AlertBanner variant={apiMessage.variant} className="mb-5">
          {apiMessage.text}
        </AlertBanner>
      )}

      {statusKey !== 'success' && statusKey !== 'verifying' && (
        <form onSubmit={handleResend} noValidate className="mb-6 space-y-3 rounded-xl border border-dark/10 bg-background/50 p-4">
          <Input
            id="resend-email"
            type="email"
            label="Resend Verification Link"
            icon={Mail}
            placeholder="you@example.com"
            value={resendEmail}
            onChange={(e) => {
              setResendEmail(e.target.value);
              if (resendError) setResendError('');
            }}
            error={resendError}
          />
          <Button type="submit" size="sm" loading={resending}>
            {resending ? 'Sending...' : 'Resend Verification Email'}
          </Button>
        </form>
      )}

      <div className="flex flex-wrap gap-3">
        <Button to="/login">Go to Sign In</Button>
        <Button to="/" variant="outline">
          Back to Home
        </Button>
      </div>
    </AuthShell>
  );
}
