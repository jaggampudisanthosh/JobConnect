import { ShieldCheck } from 'lucide-react';
import { Badge, Card, CardContent } from '../../../components/ui/index.js';

export function AuthShell({ badge, title, subtitle, children, footer }) {
  return (
    <section className="mx-auto max-w-xl px-4 py-12 sm:px-6 lg:py-16">
      <Card>
        <CardContent className="p-6 sm:p-8">
          <div className="mb-6">
            {badge && (
              <Badge variant="primary" className="mb-3">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {badge}
              </Badge>
            )}
            <h1 className="font-display text-2xl font-bold text-dark sm:text-3xl">{title}</h1>
            {subtitle && <p className="mt-2 text-sm leading-relaxed text-dark/70">{subtitle}</p>}
          </div>

          {children}

          {footer && (
            <div className="mt-6 border-t border-dark/10 pt-5 text-center text-sm text-dark/70">
              {footer}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
