import { Compass } from 'lucide-react';
import { Button, EmptyState } from '../ui/index.js';

export function NotFoundPage() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
      <EmptyState
        icon={Compass}
        statusBadge="404 — Page Not Found"
        title="We couldn't find that page"
        description="The URL you entered does not match any active route on JobConnect. Return home or browse available roles."
        actions={
          <>
            <Button to="/">Back to Home</Button>
            <Button to="/jobs" variant="outline">
              Browse Jobs
            </Button>
          </>
        }
      />
    </section>
  );
}
