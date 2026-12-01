import { ShieldAlert } from 'lucide-react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Button, EmptyState, LoadingSkeleton } from '../../../components/ui/index.js';
import { getDashboardPathForRole, useAuth } from '../context/authContext.js';

export function ProtectedRoute({ allowedRoles = [] }) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-16">
        <EmptyState
          icon={ShieldAlert}
          statusBadge="403 — Access Restricted"
          title="You do not have access to this portal"
          description={`Your account is signed in with the ${user.role} role and cannot access this area.`}
          actions={
            <>
              <Button to={getDashboardPathForRole(user.role)}>Go to My Dashboard</Button>
              <Button to="/" variant="outline">
                Back to Home
              </Button>
            </>
          }
        />
      </section>
    );
  }

  return <Outlet />;
}
