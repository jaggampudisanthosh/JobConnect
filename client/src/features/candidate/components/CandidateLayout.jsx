import {
  Bell,
  Bookmark,
  BookOpen,
  CalendarClock,
  FileText,
  GitCompareArrows,
  LayoutDashboard,
  Send,
  Settings,
  Sparkles,
  User,
} from 'lucide-react';
import { DashboardLayout } from '../../../components/layout/DashboardLayout.jsx';

const CANDIDATE_NAV = [
  { label: 'Overview', to: '/candidate/dashboard', icon: LayoutDashboard, end: true },
  { label: 'Profile', to: '/candidate/profile', icon: User },
  { label: 'Resume', to: '/candidate/resume', icon: FileText },
  { label: 'My Applications', to: '/candidate/applications', icon: Send },
  { label: 'Interviews', to: '/candidate/interviews', icon: CalendarClock },
  { label: 'Saved Jobs', to: '/candidate/saved-jobs', icon: Bookmark },
  { label: 'Recommendations', to: '/candidate/recommendations', icon: Sparkles },
  { label: 'Skill Gap Analysis', to: '/candidate/skill-gaps', icon: GitCompareArrows },
  { label: 'Learning Resources', to: '/candidate/learning', icon: BookOpen },
  { label: 'Notifications', to: '/candidate/notifications', icon: Bell },
  { label: 'Settings', to: '/candidate/settings', icon: Settings },
];

export function CandidateLayout() {
  return (
    <DashboardLayout
      roleLabel="Candidate Portal"
      roleBadgeVariant="primary"
      navItems={CANDIDATE_NAV}
      notificationsPath="/candidate/notifications"
    />
  );
}
