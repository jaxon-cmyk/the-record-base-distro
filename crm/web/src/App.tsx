import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { useCRM } from './state/CRMContext';
import { AuthPage, LandingPage, OnboardingPage } from './pages/PublicPages';
import { ContactsPage, DashboardPage, PipelinesPage, TasksPage } from './pages/CorePages';
import { AutomationsPage, CalendarPage, InboxPage, ProjectsPage, ReportsPage, SitesPage, TicketsPage } from './pages/WorkspacePages';
import { AgencyPage, AIControlRoomPage, BillingPage, IntegrationsPage, PortalPage, SettingsPage } from './pages/ManagementPages';

function LoadingScreen() {
  return <div className="loading-screen"><span className="brand-symbol"><span /><span /><span /></span><p>Preparing your workspace…</p></div>;
}

function ProtectedShell() {
  const { mode } = useCRM();
  const location = useLocation();
  if (mode === 'loading') return <LoadingScreen />;
  if (mode === 'anonymous') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <AppShell />;
}

function WorkspaceIndex() {
  const { workspace } = useCRM();
  return <Navigate to={`/app/${workspace?.slug || 'workspace'}/dashboard`} replace />;
}

export default function App() {
  return <Routes>
    <Route path="/" element={<LandingPage />} />
    <Route path="/login" element={<AuthPage variant="login" />} />
    <Route path="/signup" element={<AuthPage variant="signup" />} />
    <Route path="/reset-password" element={<AuthPage variant="reset" />} />
    <Route path="/onboarding" element={<OnboardingPage />} />
    <Route path="/portal/:workspaceSlug/*" element={<PortalPage />} />
    <Route path="/app" element={<ProtectedShell />}>
      <Route index element={<WorkspaceIndex />} />
      <Route path=":workspaceSlug">
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="contacts" element={<ContactsPage />} />
        <Route path="pipelines" element={<PipelinesPage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="inbox" element={<InboxPage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="automations" element={<AutomationsPage />} />
        <Route path="sites" element={<SitesPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="tickets" element={<TicketsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="ai" element={<AIControlRoomPage />} />
        <Route path="agency" element={<AgencyPage />} />
        <Route path="integrations" element={<IntegrationsPage />} />
        <Route path="billing" element={<BillingPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>;
}
