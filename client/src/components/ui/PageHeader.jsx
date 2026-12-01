import { Badge } from './Badge.jsx';

export function PageHeader({ badge, badgeVariant = 'primary', title, description, actions }) {
  return (
    <div className="flex flex-col gap-4 border-b border-dark/10 pb-6 sm:flex-row sm:items-center sm:justify-between">
      <div>
        {badge && (
          <Badge variant={badgeVariant} className="mb-2.5">
            {badge}
          </Badge>
        )}
        <h1 className="font-display text-2xl font-bold tracking-tight text-dark sm:text-3xl">
          {title}
        </h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-dark/70">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}
