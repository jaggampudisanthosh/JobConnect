import { ArrowLeft, Bell, LogOut, Menu, X } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/context/authContext.js';
import { useRealtimeNotifications } from '../../features/notifications/useRealtimeNotifications.js';
import { BrandLogo } from '../common/BrandLogo.jsx';
import { Badge } from '../ui/Badge.jsx';

const sidebarLinkClass = ({ isActive }) =>
  `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
    isActive
      ? 'bg-primary text-surface shadow-sm'
      : 'text-dark/75 hover:bg-background hover:text-dark'
  }`;

export function DashboardLayout({
  roleLabel,
  roleBadgeVariant = 'primary',
  navItems = [],
  notificationsPath,
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { unreadCount } = useRealtimeNotifications({
    enabled: Boolean(notificationsPath && user),
  });

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const renderSidebarLinks = (onNavigate) => (
    <nav className="space-y-1" aria-label={`${roleLabel} navigation`}>
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={sidebarLinkClass}
            onClick={onNavigate}
          >
            {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-background text-dark">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-surface focus:shadow-lg"
      >
        Skip to main content
      </a>
      {/* Desktop Sidebar */}
      <aside className="hidden w-68 shrink-0 flex-col border-r border-dark/10 bg-surface lg:flex">
        <div className="flex h-16 items-center justify-between border-b border-dark/10 px-5">
          <BrandLogo />
        </div>

        <div className="flex flex-1 flex-col justify-between overflow-y-auto px-4 py-5">
          <div>
            <div className="mb-4 px-2">
              <Badge variant={roleBadgeVariant}>{roleLabel}</Badge>
            </div>
            {renderSidebarLinks()}
          </div>

          <div className="mt-8 space-y-2 border-t border-dark/10 pt-4">
            <Link
              to="/jobs"
              className="flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-dark/70 transition hover:bg-background hover:text-primary"
            >
              Browse Public Jobs
            </Link>
            <Link
              to="/"
              className="flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-dark/70 transition hover:bg-background hover:text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Home
            </Link>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`${roleLabel} navigation drawer`}
        >
          <div
            className="fixed inset-0 bg-dark/50 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-surface shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-dark/10 px-5">
              <BrandLogo />
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-dark/70 hover:bg-dark/5 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-5">
              <div className="mb-4 px-2">
                <Badge variant={roleBadgeVariant}>{roleLabel}</Badge>
              </div>
              {renderSidebarLinks(() => setSidebarOpen(false))}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-dark/10 bg-surface/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="inline-flex items-center justify-center rounded-xl border border-dark/10 p-2 text-dark lg:hidden cursor-pointer"
              aria-label="Open sidebar navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2.5">
              <span className="font-display text-sm font-bold text-dark sm:text-base">
                {roleLabel}
              </span>
              {user && (
                <span className="hidden rounded-full bg-background px-2.5 py-0.5 text-xs font-medium text-dark/70 sm:inline-block">
                  {user.email}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {notificationsPath && (
              <Link
                to={notificationsPath}
                aria-label={`Notifications (${unreadCount} unread)`}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-dark/10 bg-surface text-dark/70 transition hover:border-primary/40 hover:text-primary"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-4 text-surface">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </Link>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-dark/15 px-3.5 py-1.5 text-xs font-semibold text-dark transition hover:border-primary/40 hover:text-primary cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 px-4 py-8 sm:px-6 lg:px-8 focus:outline-none">
          <div className="mx-auto max-w-6xl space-y-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
