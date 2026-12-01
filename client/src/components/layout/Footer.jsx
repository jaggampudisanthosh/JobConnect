import { Link } from 'react-router-dom';
import { useAuth } from '../../features/auth/context/authContext.js';
import { BrandLogo } from '../common/BrandLogo.jsx';

export function Footer() {
  const { user } = useAuth();

  return (
    <footer className="border-t border-dark/10 bg-surface">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-1">
            <BrandLogo />
            <p className="mt-3 text-sm leading-relaxed text-dark/70">
              Your Career. Your Opportunities. Your Future. A transparent hybrid job portal and
              recruitment management system.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold tracking-wider text-dark uppercase">Platform</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-dark/70">
              <li>
                <Link to="/" className="transition hover:text-primary">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/jobs" className="transition hover:text-primary">
                  Find Jobs
                </Link>
              </li>
              <li>
                <Link to="/login" className="transition hover:text-primary">
                  Sign In
                </Link>
              </li>
              <li>
                <Link to="/register/candidate" className="transition hover:text-primary">
                  Candidate Registration
                </Link>
              </li>
              <li>
                <Link to="/register/recruiter" className="transition hover:text-primary">
                  Recruiter Registration
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold tracking-wider text-dark uppercase">Portals</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-dark/70">
              <li>
                <Link to="/candidate/dashboard" className="transition hover:text-primary">
                  Candidate Dashboard
                </Link>
              </li>
              <li>
                <Link to="/recruiter/dashboard" className="transition hover:text-primary">
                  Recruiter Dashboard
                </Link>
              </li>
              {user?.role === 'admin' && (
                <li>
                  <Link to="/admin/dashboard" className="transition hover:text-primary">
                    Admin Dashboard
                  </Link>
                </li>
              )}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold tracking-wider text-dark uppercase">
              Matching Transparency
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-dark/70">
              Every job evaluation uses a deterministic 100-point rule-based score across skills,
              experience, education, and work arrangement—with clear skill-gap feedback.
            </p>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-dark/10 pt-6 text-xs text-dark/60 sm:flex-row">
          <p>&copy; {new Date().getFullYear()} JobConnect. All rights reserved.</p>
          <p>Hybrid Job Portal &amp; Recruitment Management System</p>
        </div>
      </div>
    </footer>
  );
}
