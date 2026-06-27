import "./index.css";
import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/b2b/components/ui/sonner";
import { AuthProvider, useAuth, roleHome } from "@/b2b/contexts/AuthContext";
import { ProtectedRoute } from "@/b2b/components/ProtectedRoute";
import DashboardLayout from "@/b2b/components/Layout/DashboardLayout";

import Landing from "@/b2b/pages/Landing";
import Pricing from "@/b2b/pages/Pricing";
import Login from "@/b2b/pages/Login";
import OnboardingAccept from "@/b2b/pages/OnboardingAccept";
import ArtistInvite from "@/b2b/pages/ArtistInvite";

import AdminDashboard from "@/b2b/pages/admin/AdminDashboard";
import AdminTenants from "@/b2b/pages/admin/AdminTenants";
import AdminOnboarding from "@/b2b/pages/admin/AdminOnboarding";
import AdminReleases from "@/b2b/pages/admin/AdminReleases";
import AdminLeads from "@/b2b/pages/admin/AdminLeads";
import AdminPlatformReview from "@/b2b/pages/admin/AdminPlatformReview";
import AdminStaff from "@/b2b/pages/admin/AdminStaff";
import AdminChat from "@/b2b/pages/admin/AdminChat";
import ChatPage from "@/b2b/pages/ChatPage";

import TenantDashboard from "@/b2b/pages/tenant/TenantDashboard";
import TenantReleases from "@/b2b/pages/tenant/TenantReleases";
import TenantQC from "@/b2b/pages/tenant/TenantQC";
import TenantArtists from "@/b2b/pages/tenant/TenantArtists";
import TenantRoyalties from "@/b2b/pages/tenant/TenantRoyalties";
import TenantAnalytics from "@/b2b/pages/tenant/TenantAnalytics";
import TenantBranding from "@/b2b/pages/tenant/TenantBranding";
import TenantTeam from "@/b2b/pages/tenant/TenantTeam";

import ArtistDashboard from "@/b2b/pages/artist/ArtistDashboard";
import ArtistReleases from "@/b2b/pages/artist/ArtistReleases";
import ArtistSubmit from "@/b2b/pages/artist/ArtistSubmit";
import ArtistRoyalties from "@/b2b/pages/artist/ArtistRoyalties";
import ArtistAnalytics from "@/b2b/pages/artist/ArtistAnalytics";

function AppHome() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={roleHome(user.role)} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/onboarding/:token" element={<OnboardingAccept />} />
        <Route path="/invite/:token" element={<ArtistInvite />} />

        <Route path="/app" element={<AppHome />} />

        <Route
          path="/app/admin"
          element={<ProtectedRoute roles={["super_admin", "admin"]}><DashboardLayout /></ProtectedRoute>}
        >
          <Route index element={<AdminDashboard />} />
          <Route path="platform-review" element={<AdminPlatformReview />} />
          <Route path="tenants" element={<AdminTenants />} />
          <Route path="leads" element={<AdminLeads />} />
          <Route path="onboarding" element={<AdminOnboarding />} />
          <Route path="releases" element={<AdminReleases />} />
          <Route path="staff" element={<AdminStaff />} />
          <Route path="chat" element={<ChatPage />} />
          <Route path="chat-admin" element={<AdminChat />} />
        </Route>

        <Route
          path="/app/tenant"
          element={<ProtectedRoute roles={["tenant_super_admin", "tenant_admin"]}><DashboardLayout /></ProtectedRoute>}
        >
          <Route index element={<TenantDashboard />} />
          <Route path="releases" element={<TenantReleases />} />
          <Route path="qc" element={<ProtectedRoute roles={["tenant_super_admin"]}><TenantQC /></ProtectedRoute>} />
          <Route path="artists" element={<TenantArtists />} />
          <Route path="royalties" element={<TenantRoyalties />} />
          <Route path="analytics" element={<TenantAnalytics />} />
          <Route path="chat" element={<ChatPage />} />
          <Route path="branding" element={<ProtectedRoute roles={["tenant_super_admin"]}><TenantBranding /></ProtectedRoute>} />
          <Route path="team" element={<ProtectedRoute roles={["tenant_super_admin"]}><TenantTeam /></ProtectedRoute>} />
        </Route>

        <Route
          path="/app/artist"
          element={<ProtectedRoute roles={["artist"]}><DashboardLayout /></ProtectedRoute>}
        >
          <Route index element={<ArtistDashboard />} />
          <Route path="releases" element={<ArtistReleases />} />
          <Route path="submit" element={<ArtistSubmit />} />
          <Route path="royalties" element={<ArtistRoyalties />} />
          <Route path="analytics" element={<ArtistAnalytics />} />
          <Route path="chat" element={<ChatPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster theme="dark" position="bottom-right" />
    </AuthProvider>
  );
}
