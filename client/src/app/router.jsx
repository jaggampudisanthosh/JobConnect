import { createBrowserRouter, Navigate } from 'react-router-dom';
import { NotFoundPage } from '../components/common/NotFoundPage.jsx';
import { PublicLayout } from '../components/layout/PublicLayout.jsx';
import { AdminLayout } from '../features/admin/components/AdminLayout.jsx';
import { AdminAppealsPage } from '../features/admin/pages/AdminAppealsPage.jsx';
import { AdminAuditLogsPage } from '../features/admin/pages/AdminAuditLogsPage.jsx';
import { AdminCompanyVerificationPage } from '../features/admin/pages/AdminCompanyVerificationPage.jsx';
import { AdminJobModerationPage } from '../features/admin/pages/AdminJobModerationPage.jsx';
import { AdminLateAppealsPage } from '../features/admin/pages/AdminLateAppealsPage.jsx';
import { AdminLearningResourcesPage } from '../features/admin/pages/AdminLearningResourcesPage.jsx';
import { AdminNotificationsPage } from '../features/admin/pages/AdminNotificationsPage.jsx';
import { AdminOverviewPage } from '../features/admin/pages/AdminOverviewPage.jsx';
import { AdminPlatformAnalyticsPage } from '../features/admin/pages/AdminPlatformAnalyticsPage.jsx';
import { AdminSecurityMonitoringPage } from '../features/admin/pages/AdminSecurityMonitoringPage.jsx';
import { AdminSkillsPage } from '../features/admin/pages/AdminSkillsPage.jsx';
import { AdminUsersPage } from '../features/admin/pages/AdminUsersPage.jsx';
import { ProtectedRoute } from '../features/auth/components/ProtectedRoute.jsx';
import { CandidateRegisterPage } from '../features/auth/pages/CandidateRegisterPage.jsx';
import { ForgotPasswordPage } from '../features/auth/pages/ForgotPasswordPage.jsx';
import { LoginPage } from '../features/auth/pages/LoginPage.jsx';
import { RecruiterRegisterPage } from '../features/auth/pages/RecruiterRegisterPage.jsx';
import { RegisterPage } from '../features/auth/pages/RegisterPage.jsx';
import { ResetPasswordPage } from '../features/auth/pages/ResetPasswordPage.jsx';
import { VerifyEmailPage } from '../features/auth/pages/VerifyEmailPage.jsx';
import { CandidateLayout } from '../features/candidate/components/CandidateLayout.jsx';
import { CandidateApplicationsPage } from '../features/candidate/pages/CandidateApplicationsPage.jsx';
import { CandidateApplicationDetailPage } from '../features/candidate/pages/CandidateApplicationDetailPage.jsx';
import { CandidateInterviewsPage } from '../features/candidate/pages/CandidateInterviewsPage.jsx';
import { CandidateLearningResourcesPage } from '../features/candidate/pages/CandidateLearningResourcesPage.jsx';
import { CandidateNotificationsPage } from '../features/candidate/pages/CandidateNotificationsPage.jsx';
import { CandidateOverviewPage } from '../features/candidate/pages/CandidateOverviewPage.jsx';
import { CandidateProfilePage } from '../features/candidate/pages/CandidateProfilePage.jsx';
import { CandidateRecommendationsPage } from '../features/candidate/pages/CandidateRecommendationsPage.jsx';
import { CandidateResumePage } from '../features/candidate/pages/CandidateResumePage.jsx';
import { CandidateSavedJobsPage } from '../features/candidate/pages/CandidateSavedJobsPage.jsx';
import { CandidateSettingsPage } from '../features/candidate/pages/CandidateSettingsPage.jsx';
import { CandidateSkillGapPage } from '../features/candidate/pages/CandidateSkillGapPage.jsx';
import { HomePage } from '../features/home/pages/HomePage.jsx';
import { FindJobsPage } from '../features/jobs/pages/FindJobsPage.jsx';
import { JobDetailsPage } from '../features/jobs/pages/JobDetailsPage.jsx';
import { RecruiterLayout } from '../features/recruiter/components/RecruiterLayout.jsx';
import { RecruiterAnalyticsPage } from '../features/recruiter/pages/RecruiterAnalyticsPage.jsx';
import { RecruiterApplicationsPage } from '../features/recruiter/pages/RecruiterApplicationsPage.jsx';
import { RecruiterApplicationDetailPage } from '../features/recruiter/pages/RecruiterApplicationDetailPage.jsx';
import { RecruiterCandidateSearchPage } from '../features/recruiter/pages/RecruiterCandidateSearchPage.jsx';
import { RecruiterCompanyProfilePage } from '../features/recruiter/pages/RecruiterCompanyProfilePage.jsx';
import { RecruiterInterviewsPage } from '../features/recruiter/pages/RecruiterInterviewsPage.jsx';
import { RecruiterJobFormPage } from '../features/recruiter/pages/RecruiterJobFormPage.jsx';
import { RecruiterJobsPage } from '../features/recruiter/pages/RecruiterJobsPage.jsx';
import { RecruiterNotificationsPage } from '../features/recruiter/pages/RecruiterNotificationsPage.jsx';
import { RecruiterOverviewPage } from '../features/recruiter/pages/RecruiterOverviewPage.jsx';
import { RecruiterTeamPage } from '../features/recruiter/pages/RecruiterTeamPage.jsx';
import { RecruiterVerificationPage } from '../features/recruiter/pages/RecruiterVerificationPage.jsx';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <PublicLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'jobs', element: <FindJobsPage /> },
      { path: 'jobs/:id', element: <JobDetailsPage /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'register', element: <RegisterPage /> },
      { path: 'register/candidate', element: <CandidateRegisterPage /> },
      { path: 'register/recruiter', element: <RecruiterRegisterPage /> },
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
      { path: 'verify-email', element: <VerifyEmailPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    path: '/candidate',
    element: <ProtectedRoute allowedRoles={['candidate']} />,
    children: [
      {
        element: <CandidateLayout />,
        children: [
          { index: true, element: <Navigate to="/candidate/dashboard" replace /> },
          { path: 'dashboard', element: <CandidateOverviewPage /> },
          { path: 'profile', element: <CandidateProfilePage /> },
          { path: 'resume', element: <CandidateResumePage /> },
          { path: 'applications', element: <CandidateApplicationsPage /> },
          { path: 'applications/:applicationId', element: <CandidateApplicationDetailPage /> },
          { path: 'interviews', element: <CandidateInterviewsPage /> },
          { path: 'saved-jobs', element: <CandidateSavedJobsPage /> },
          { path: 'recommendations', element: <CandidateRecommendationsPage /> },
          { path: 'skill-gaps', element: <CandidateSkillGapPage /> },
          { path: 'learning', element: <CandidateLearningResourcesPage /> },
          { path: 'notifications', element: <CandidateNotificationsPage /> },
          { path: 'settings', element: <CandidateSettingsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
  {
    path: '/recruiter',
    element: <ProtectedRoute allowedRoles={['recruiter']} />,
    children: [
      {
        element: <RecruiterLayout />,
        children: [
          { index: true, element: <Navigate to="/recruiter/dashboard" replace /> },
          { path: 'dashboard', element: <RecruiterOverviewPage /> },
          { path: 'company', element: <RecruiterCompanyProfilePage /> },
          { path: 'verification', element: <RecruiterVerificationPage /> },
          { path: 'team', element: <RecruiterTeamPage /> },
          { path: 'jobs', element: <RecruiterJobsPage /> },
          { path: 'jobs/new', element: <RecruiterJobFormPage /> },
          { path: 'jobs/:id/edit', element: <RecruiterJobFormPage /> },
          { path: 'applications', element: <RecruiterApplicationsPage /> },
          { path: 'applications/:applicationId', element: <RecruiterApplicationDetailPage /> },
          { path: 'interviews', element: <RecruiterInterviewsPage /> },
          { path: 'candidates', element: <RecruiterCandidateSearchPage /> },
          { path: 'notifications', element: <RecruiterNotificationsPage /> },
          { path: 'analytics', element: <RecruiterAnalyticsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
  {
    path: '/admin',
    element: <ProtectedRoute allowedRoles={['admin']} />,
    children: [
      {
        element: <AdminLayout />,
        children: [
          { index: true, element: <Navigate to="/admin/dashboard" replace /> },
          { path: 'dashboard', element: <AdminOverviewPage /> },
          { path: 'users', element: <AdminUsersPage /> },
          { path: 'verifications', element: <AdminCompanyVerificationPage /> },
          { path: 'jobs', element: <AdminJobModerationPage /> },
          { path: 'skills', element: <AdminSkillsPage /> },
          { path: 'learning-resources', element: <AdminLearningResourcesPage /> },
          { path: 'appeals', element: <AdminAppealsPage /> },
          { path: 'late-appeals', element: <AdminLateAppealsPage /> },
          { path: 'analytics', element: <AdminPlatformAnalyticsPage /> },
          { path: 'audit-logs', element: <AdminAuditLogsPage /> },
          { path: 'security', element: <AdminSecurityMonitoringPage /> },
          { path: 'notifications', element: <AdminNotificationsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
