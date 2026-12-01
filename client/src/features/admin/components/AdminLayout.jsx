import {
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  ClipboardList,
  ClockAlert,
  LayoutDashboard,
  Scale,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import { DashboardLayout } from '../../../components/layout/DashboardLayout.jsx';

const ADMIN_NAV = [
  { label: 'Overview', to: '/admin/dashboard', icon: LayoutDashboard, end: true },
  { label: 'User Management', to: '/admin/users', icon: Users },
  { label: 'Company Verification', to: '/admin/verifications', icon: Building2 },
  { label: 'Job Moderation', to: '/admin/jobs', icon: Briefcase },
  { label: 'Skills & Requests', to: '/admin/skills', icon: Sparkles },
  { label: 'Learning Resources', to: '/admin/learning-resources', icon: BookOpen },
  { label: 'Company Appeals', to: '/admin/appeals', icon: Scale },
  { label: 'Late Appeals', to: '/admin/late-appeals', icon: ClockAlert },
  { label: 'Platform Analytics', to: '/admin/analytics', icon: BarChart3 },
  { label: 'Audit Logs', to: '/admin/audit-logs', icon: ClipboardList },
  { label: 'Security Monitoring', to: '/admin/security', icon: ShieldAlert },
  { label: 'Notifications', to: '/admin/notifications', icon: Bell },
];

export function AdminLayout() {
  return (
    <DashboardLayout
      roleLabel="Admin Governance"
      roleBadgeVariant="dark"
      navItems={ADMIN_NAV}
      notificationsPath="/admin/notifications"
    />
  );
}
