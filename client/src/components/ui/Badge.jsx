const BADGE_VARIANTS = {
  primary: 'bg-primary/10 text-primary border-primary/15',
  success: 'bg-success/10 text-success border-success/20',
  warning: 'bg-amber-50 text-amber-700 border-amber-200',
  danger: 'bg-red-50 text-red-700 border-red-200',
  dark: 'bg-dark text-surface border-dark',
  neutral: 'bg-background text-dark/75 border-dark/10',
};

export function Badge({ children, variant = 'primary', className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
        BADGE_VARIANTS[variant] || BADGE_VARIANTS.primary
      } ${className}`}
    >
      {children}
    </span>
  );
}
