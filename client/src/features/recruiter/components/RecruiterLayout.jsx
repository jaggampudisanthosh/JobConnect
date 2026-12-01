import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CalendarClock,
  FilePlus2,
  LayoutDashboard,
  Search,
  ShieldCheck,
  Users,
  UsersRound,
} from 'lucide-react';
import { DashboardLayout } from '../../../components/layout/DashboardLayout.jsx';

const RECRUITER_NAV = [
  { label: 'Overview', to: '/recruiter/dashboard', icon: LayoutDashboard, end: true },
  { label: 'Company Profile', to: '/recruiter/company', icon: Building2 },
  { label: 'Verification', to: '/recruiter/verification', icon: ShieldCheck },
  { label: 'Team Management', to: '/recruiter/team', icon: UsersRound },
  { label: 'Job Management', to: '/recruiter/jobs', icon: Briefcase, end: true },
  { label: 'Create Job', to: '/recruiter/jobs/new', icon: FilePlus2 },
  { label: 'Applications', to: '/recruiter/applications', icon: Users },
  { label: 'Interviews', to: '/recruiter/interviews', icon: CalendarClock },
  { label: 'Candidate Search', to: '/recruiter/candidates', icon: Search },
  { label: 'Notifications', to: '/recruiter/notifications', icon: Bell },
  { label: 'Analytics', to: '/recruiter/analytics', icon: BarChart3 },
];

export function RecruiterLayout() {
  return (
    <DashboardLayout
      roleLabel="Recruiter Portal"
      roleBadgeVariant="success"
      navItems={RECRUITER_NAV}
      notificationsPath="/recruiter/notifications"
    />
  );
}
