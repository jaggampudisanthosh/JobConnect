import { BriefcaseBusiness } from 'lucide-react';
import { Link } from 'react-router-dom';

export function BrandLogo({ className = '' }) {
  return (
    <Link
      to="/"
      className={`inline-flex items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${className}`}
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-surface shadow-sm">
        <BriefcaseBusiness className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="font-display text-xl font-bold tracking-tight text-dark">
        Job<span className="text-primary">Connect</span>
      </span>
    </Link>
  );
}
