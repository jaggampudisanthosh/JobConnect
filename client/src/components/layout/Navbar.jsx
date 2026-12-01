import { LogOut, Menu, X } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { getDashboardPathForRole, useAuth } from '../../features/auth/context/authContext.js';
import { BrandLogo } from '../common/BrandLogo.jsx';

const navLinkClass = ({ isActive }) =>
  `rounded-lg px-3 py-2 text-sm font-medium transition ${
    isActive
      ? 'bg-primary/10 text-primary'
      : 'text-dark/75 hover:bg-dark/5 hover:text-dark'
  }`;

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const closeMenu = () => setMobileOpen(false);

  const handleLogout = async () => {
    await logout();
    closeMenu();
    navigate('/login');
  };

  const dashboardPath = user ? getDashboardPathForRole(user.role) : null;

  return (
    <header className="sticky top-0 z-40 border-b border-dark/10 bg-surface/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <BrandLogo />

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
          <NavLink to="/" end className={navLinkClass}>
            Home
          </NavLink>
          <NavLink to="/jobs" className={navLinkClass}>
            Find Jobs
          </NavLink>
          {isAuthenticated && dashboardPath && (
            <NavLink to={dashboardPath} className={navLinkClass}>
              Dashboard
            </NavLink>
          )}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {isAuthenticated ? (
            <>
              <span className="text-xs font-medium text-dark/70">
                {user.name} ({user.role})
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-dark/15 px-3.5 py-2 text-sm font-semibold text-dark transition hover:border-primary/40 hover:text-primary cursor-pointer"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign Out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-xl px-4 py-2 text-sm font-semibold text-dark/80 transition hover:bg-dark/5 hover:text-dark"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-surface shadow-sm transition hover:bg-primary-hover"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="inline-flex items-center justify-center rounded-xl border border-dark/10 p-2 text-dark md:hidden cursor-pointer"
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-dark/10 bg-surface px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            <NavLink to="/" end className={navLinkClass} onClick={closeMenu}>
              Home
            </NavLink>
            <NavLink to="/jobs" className={navLinkClass} onClick={closeMenu}>
              Find Jobs
            </NavLink>
            {isAuthenticated && dashboardPath && (
              <NavLink to={dashboardPath} className={navLinkClass} onClick={closeMenu}>
                My Dashboard
              </NavLink>
            )}
          </nav>

          <div className="mt-4 border-t border-dark/10 pt-4">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dark/15 px-4 py-2.5 text-sm font-semibold text-dark cursor-pointer"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign Out
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <Link
                  to="/login"
                  onClick={closeMenu}
                  className="rounded-xl border border-dark/15 px-4 py-2.5 text-center text-sm font-semibold text-dark"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  onClick={closeMenu}
                  className="rounded-xl bg-primary px-4 py-2.5 text-center text-sm font-semibold text-surface"
                >
                  Get Started
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
