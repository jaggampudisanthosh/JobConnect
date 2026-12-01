import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react';

const ALERT_STYLES = {
  info: {
    wrapper: 'border-primary/25 bg-primary/8 text-dark',
    iconClass: 'text-primary',
    Icon: Info,
  },
  success: {
    wrapper: 'border-success/30 bg-success/10 text-dark',
    iconClass: 'text-success',
    Icon: CheckCircle2,
  },
  warning: {
    wrapper: 'border-amber-300 bg-amber-50 text-amber-950',
    iconClass: 'text-amber-600',
    Icon: TriangleAlert,
  },
  error: {
    wrapper: 'border-red-300 bg-red-50 text-red-950',
    iconClass: 'text-red-600',
    Icon: AlertCircle,
  },
};

export function AlertBanner({ variant = 'info', title, children, className = '' }) {
  const style = ALERT_STYLES[variant] || ALERT_STYLES.info;
  const Icon = style.Icon;

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 text-sm ${style.wrapper} ${className}`}
    >
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconClass}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={`${title ? 'mt-1' : ''} opacity-85`}>{children}</div>}
      </div>
    </div>
  );
}

export function LoadingSkeleton({ rows = 3, className = '' }) {
  return (
    <div className={`space-y-3 ${className}`} aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="h-20 animate-pulse rounded-2xl border border-dark/5 bg-surface p-4"
        >
          <div className="h-4 w-1/3 rounded bg-dark/10" />
          <div className="mt-3 h-3 w-2/3 rounded bg-dark/10" />
        </div>
      ))}
    </div>
  );
}
