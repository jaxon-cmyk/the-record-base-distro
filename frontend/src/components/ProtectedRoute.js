import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Loader2 } from 'lucide-react';
import { hasArtistRosterAccess, hasEnterprisePortalAccess, hasTeamAccess, hasVideoDistributionAccess } from '../lib/entitlements';

const ADMIN_HOST_ROLES = new Set([
  'owner',
  'coo',
  'cao',
  'aceo',
  'acoo',
  'cmo',
  'cto',
  'cfo',
  'cro',
  'cco',
  'admin',
  'qc_officer',
  'support_agent',
]);

export function getAdminLandingPath(user) {
  if (!user) return '/login';
  return '/admin/staff-menu';
}

export function getAdminHomeLabel() {
  return 'The Record Base';
}

export function hasAdminHostAccess(user) {
  return Boolean(user) && (ADMIN_HOST_ROLES.has(user.role) || Number(user.power_level || 0) >= 8);
}

export function ProtectedRoute({ children, requiredRoles, requiredAccess }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const isAdminHost = typeof window !== 'undefined' && window.location.hostname.toLowerCase().startsWith('admin.');

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-[#0070f3] animate-spin" />
      </div>
    );
  }

  if (user === false || user === null) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Check if user has completed onboarding
  if (!user.onboarding_complete && 
      !location.pathname.startsWith('/onboarding') && 
      !['owner', 'coo', 'cao', 'aceo', 'acoo', 'cmo', 'cto', 'cfo', 'cro', 'cco', 'admin', 'qc_officer', 'support_agent'].includes(user.role)) {
    return <Navigate to="/onboarding/plan" replace />;
  }

  // Check role requirements
  if (requiredRoles && requiredRoles.length > 0) {
    if (!requiredRoles.includes(user.role)) {
      return <Navigate to={isAdminHost ? (hasAdminHostAccess(user) ? getAdminLandingPath(user) : '/login') : "/dashboard"} replace />;
    }
  }

  if (requiredAccess === 'artist_roster' && !hasArtistRosterAccess(user)) {
    return <Navigate to="/dashboard" replace />;
  }

  if (requiredAccess === 'team_management' && !hasTeamAccess(user)) {
    return <Navigate to="/dashboard" replace />;
  }

  if (requiredAccess === 'video_distribution' && !hasVideoDistributionAccess(user)) {
    return <Navigate to="/dashboard" replace />;
  }

  if (requiredAccess === 'enterprise_portal' && !hasEnterprisePortalAccess(user)) {
    return <Navigate to="/enterprise/access-denied" replace />;
  }

  return children;
}

export const adminPanelRoles = {
  home: ['owner', 'coo', 'cao', 'aceo', 'acoo', 'cmo', 'cto', 'cfo', 'cro', 'cco', 'admin', 'qc_officer', 'support_agent'],
  boardroom: ['owner', 'coo', 'cao', 'aceo', 'acoo', 'cmo', 'cto', 'cfo', 'cro', 'cco', 'admin'],
  queue: ['owner', 'admin', 'qc_officer', 'cco'],
  releaseManager: ['owner', 'admin', 'qc_officer', 'cco'],
  bank: ['owner', 'admin', 'cfo'],
  billing: ['owner', 'admin', 'cfo', 'support_agent'],
  takedowns: ['owner', 'admin', 'qc_officer'],
  partners: ['owner', 'admin'],
  tickets: ['owner', 'admin', 'support_agent'],
  helpArticles: ['owner', 'admin', 'support_agent'],
  export: ['owner', 'admin', 'qc_officer'],
  specialAccess: ['owner', 'admin', 'qc_officer'],
  lyrics: ['owner', 'admin', 'qc_officer'],
  staff: ['owner'],
  siteStaff: ['owner'],
  careers: ['owner', 'admin'],
  users: ['owner', 'admin'],
  marketing: ['owner', 'admin'],
  affiliates: ['owner'],
  news: ['owner', 'admin'],
  legal: ['owner', 'admin'],
  compliance: ['owner', 'admin'],
  ownerVault: ['owner'],
  enterpriseAccess: ['owner', 'admin'],
  contentId: ['owner', 'cao', 'cco', 'admin', 'qc_officer', 'support_agent'],
};

export function AdminRoute({ children, requiredRoles }) {
  const adminRoles = requiredRoles || ['owner', 'coo', 'cao', 'aceo', 'acoo', 'cmo', 'cto', 'cfo', 'cro', 'cco', 'admin', 'qc_officer', 'support_agent'];
  return <ProtectedRoute requiredRoles={adminRoles}>{children}</ProtectedRoute>;
}
