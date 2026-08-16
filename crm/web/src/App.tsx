import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { useCRM } from './state/CRMContext';
import { AuthPage, EnterprisePage, LandingPage, OnboardingPage, PublicInfoPage } from './pages/PublicPages';
import { ContactsPage, DashboardPage, InventoryPage, PipelinesPage, TasksPage } from './pages/CorePages';
import { AutomationsPage, CalendarPage, FormsPage, InboxPage, ProjectsPage, ReportsPage, SitesPage, TicketsPage } from './pages/WorkspacePages';
import { AgencyPage, PortalPage, SettingsPage } from './pages/ManagementPages';
import { BillingPage, PlatformBillingGuard, PlatformBillingPage } from './pages/BillingPages';
import { IntegrationsPage } from './pages/IntegrationPages';
import {
  EmailVerificationPage,
  InvitationAcceptPage,
  PasswordResetPage,
  PublicBookingPage,
  PublicLeadFormPage,
} from './pages/AlphaPublicPages';

const AISalesAgentPage = lazy(() => import('./pages/AISalesAgentPage').then((module) => ({ default: module.AISalesAgentPage })));

function LoadingScreen({ inline = false }: { inline?: boolean }) {
  return (
    <div className={inline ? 'page-loading' : 'loading-screen'} role="status" aria-live="polite">
      <span className="brand-symbol" aria-hidden="true"><span /><span /><span /></span>
      <p>Preparing your workspace…</p>
    </div>
  );
}

function ProtectedShell() {
  const { mode, user } = useCRM();
  const location = useLocation();
  if (mode === 'loading') return <LoadingScreen inline />;
  if (mode === 'anonymous') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (mode === 'authenticated' && user?.password_setup_required) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <AppShell />;
}

function WorkspaceIndex() {
  const { workspace } = useCRM();
  return <Navigate to={`/app/${workspace?.slug || 'workspace'}/dashboard`} replace />;
}

export function WorkspaceBoundary() {
  const { workspaceSlug } = useParams();
  const { mode, workspace, workspaces, setWorkspace } = useCRM();
  const requestedWorkspace = workspaces.find((item) => item.slug === workspaceSlug);

  useEffect(() => {
    if (requestedWorkspace && requestedWorkspace.id !== workspace?.id) {
      setWorkspace(requestedWorkspace);
    }
  }, [requestedWorkspace?.id, workspace?.id]);

  if (mode === 'loading') return <LoadingScreen />;
  if (!requestedWorkspace) {
    const fallback = workspace || workspaces[0];
    return <Navigate to={fallback ? `/app/${fallback.slug}/dashboard` : '/onboarding'} replace />;
  }
  if (workspace?.id !== requestedWorkspace.id) return <LoadingScreen inline />;
  return <Outlet />;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}

export default function App() {
  return <><ScrollToTop /><Routes>
    <Route path="/" element={<Navigate to="/utahpickup" replace />} />
    <Route path="/utahpickup" element={<LandingPage />} />
    <Route path="/login" element={<AuthPage variant="login" />} />
    <Route path="/signup" element={<AuthPage variant="signup" />} />
    <Route path="/enterprise" element={<EnterprisePage />} />
    <Route path="/privacy" element={<PublicInfoPage kind="privacy" />} />
    <Route path="/terms" element={<PublicInfoPage kind="terms" />} />
    <Route path="/status" element={<PublicInfoPage kind="status" />} />
    <Route path="/reset-password" element={<PasswordResetPage />} />
    <Route path="/verify-email" element={<EmailVerificationPage />} />
    <Route path="/accept-invitation" element={<InvitationAcceptPage />} />
    <Route path="/forms/:workspaceSlug/:formSlug" element={<PublicLeadFormPage />} />
    <Route path="/book/:workspaceSlug/:calendarSlug" element={<PublicBookingPage />} />
    <Route path="/onboarding" element={<OnboardingPage />} />
    <Route path="/portal/:workspaceSlug/*" element={<PortalPage />} />
    <Route path="/app" element={<ProtectedShell />}>
      <Route index element={<WorkspaceIndex />} />
      <Route path=":workspaceSlug" element={<WorkspaceBoundary />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="contacts" element={<ContactsPage />} />
        <Route path="pipelines" element={<PipelinesPage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="inbox" element={<InboxPage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="automations" element={<AutomationsPage />} />
        <Route path="forms" element={<FormsPage />} />
        <Route path="sites" element={<SitesPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="tickets" element={<TicketsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="ai" element={<Suspense fallback={<LoadingScreen inline />}><AISalesAgentPage /></Suspense>} />
        <Route path="agency" element={<AgencyPage />} />
        <Route path="integrations" element={<IntegrationsPage />} />
        <Route path="billing" element={<BillingPage />} />
        <Route path="platform-billing" element={<PlatformBillingGuard><PlatformBillingPage /></PlatformBillingGuard>} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
    </Route>
    <Route path="/admin" element={<ProtectedShell />}>
      <Route index element={<PlatformBillingGuard><PlatformBillingPage /></PlatformBillingGuard>} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></>;
}
