import { Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';

const VARIANTS = {
  primary: 'bg-primary text-surface shadow-sm hover:bg-primary-hover focus-visible:ring-primary/40',
  secondary: 'bg-dark text-surface shadow-sm hover:bg-dark/90 focus-visible:ring-dark/30',
  outline:
    'border border-dark/15 bg-surface text-dark hover:border-primary/40 hover:text-primary focus-visible:ring-primary/30',
  ghost: 'text-dark/80 hover:bg-dark/5 hover:text-dark focus-visible:ring-dark/20',
  success: 'bg-success text-surface shadow-sm hover:bg-success/90 focus-visible:ring-success/40',
  danger: 'bg-red-600 text-surface shadow-sm hover:bg-red-700 focus-visible:ring-red-500/40',
};

const SIZES = {
  sm: 'px-3.5 py-2 text-xs rounded-lg gap-1.5',
  md: 'px-5 py-2.5 text-sm rounded-xl gap-2',
  lg: 'px-6 py-3 text-sm rounded-xl gap-2',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  to,
  type = 'button',
  loading = false,
  disabled = false,
  className = '',
  ...props
}) {
  const classes = `inline-flex items-center justify-center font-semibold transition cursor-pointer focus:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${
    VARIANTS[variant] || VARIANTS.primary
  } ${SIZES[size] || SIZES.md} ${className}`;

  if (to) {
    return (
      <Link to={to} className={classes} {...props}>
        {children}
      </Link>
    );
  }

  return (
    <button type={type} disabled={disabled || loading} className={classes} {...props}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
