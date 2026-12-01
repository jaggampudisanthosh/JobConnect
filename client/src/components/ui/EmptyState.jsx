import { Inbox } from 'lucide-react';
import { Badge } from './Badge.jsx';

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  statusBadge = 'Awaiting Backend Integration',
  actions,
  className = '',
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-dark/20 bg-surface px-6 py-12 text-center ${className}`}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      {statusBadge && (
        <Badge variant="neutral" className="mt-4">
          {statusBadge}
        </Badge>
      )}
      <h3 className="mt-3 font-display text-lg font-bold text-dark">{title}</h3>
      {description && (
        <p className="mt-2 max-w-md text-sm leading-relaxed text-dark/65">{description}</p>
      )}
      {actions && <div className="mt-6 flex flex-wrap justify-center gap-3">{actions}</div>}
    </div>
  );
}
