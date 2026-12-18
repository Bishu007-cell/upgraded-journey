import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AuthProvider } from "@/contexts/AuthContext";
import { useAuth } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/components/theme-provider";
import ProtectedRoute from "@/components/ProtectedRoute";
import RoleGuard from "@/components/RoleGuard";
import DashboardLayout from "@/components/DashboardLayout";
import AppLoadingScreen from "@/components/AppLoadingScreen";
import Statistics from "./pages/Statistics";
import Register from "./pages/Register";
import Registered from "./pages/Registered";
import RegisteredDetail from "./pages/RegisteredDetail";
import Settings from "./pages/Settings";
import Templates from "./pages/Templates";
import Auth from "./pages/Auth";
import ResetPassword from "./pages/ResetPassword";
import NotFound from "./pages/NotFound";
import UserManagement from "./pages/admin/UserManagement";
import SystemActivity from "./pages/admin/SystemActivity";
import Analytics from "./pages/admin/Analytics";
import ZoneAudit from "./pages/ZoneAudit";
import WoredaSubmissions from "./pages/WoredaSubmissions";
import Budgeting from "./pages/Budgeting";

const queryClient = new QueryClient();

const AuthGate = ({ children }: { children: ReactNode }) => {
  const { t } = useTranslation();
  const { isLoading } = useAuth();
  if (isLoading) return <AppLoadingScreen label={t("loadingScreens.preparingLogin")} />;
  return <>{children}</>;
};

const AuthRouteWithStartupLoader = () => {
  const { t } = useTranslation();
  const { isLoading, user } = useAuth();
  const [showStartupLoader, setShowStartupLoader] = useState(true);

  useEffect(() => {
    if (isLoading) {
      setShowStartupLoader(true);
      return;
    }

    if (user) {
      setShowStartupLoader(false);
      return;
    }

    const timeoutId = window.setTimeout(() => setShowStartupLoader(false), 2000);
    return () => window.clearTimeout(timeoutId);
  }, [isLoading, user]);

  if (showStartupLoader) return <AppLoadingScreen label={t("loadingScreens.loadingLogin")} />;
  return <Auth />;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <TooltipProvider>
        <AuthProvider>
          <Toaster />
          <Sonner />
          <AuthGate>
            <BrowserRouter>
              <Routes>
                <Route path="/auth" element={<AuthRouteWithStartupLoader />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route
                  path="/"
                  element={
                    <ProtectedRoute>
                      <DashboardLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<Navigate to="/statistics" replace />} />
                  <Route path="statistics" element={<Statistics />} />
                  <Route
                    path="register"
                    element={<RoleGuard roles={['superadmin', 'zone_admin', 'woreda_admin', 'user']}><Register /></RoleGuard>}
                  />
                  <Route path="registered" element={<Registered />} />
                  <Route path="registered/:id" element={<RegisteredDetail />} />
                  <Route path="settings" element={<Settings />} />
                  <Route path="templates" element={<Templates />} />
                  <Route
                    path="budgeting"
                    element={<RoleGuard roles={['superadmin', 'admin', 'zone_admin', 'woreda_admin']}><Budgeting /></RoleGuard>}
                  />
                  <Route
                    path="admin/users"
                    element={<RoleGuard roles={['superadmin', 'admin']}><UserManagement /></RoleGuard>}
                  />
                  <Route
                    path="admin/activity"
                    element={<RoleGuard roles={['superadmin', 'admin', 'zone_admin', 'woreda_admin']}><SystemActivity /></RoleGuard>}
                  />
                  <Route
                    path="admin/analytics"
                    element={<RoleGuard roles={['superadmin', 'admin', 'zone_admin', 'woreda_admin']}><Analytics /></RoleGuard>}
                  />
                  <Route
                    path="zone/audit"
                    element={<RoleGuard roles={['zone_admin', 'superadmin']}><ZoneAudit /></RoleGuard>}
                  />
                  <Route
                    path="woreda/submissions"
                    element={<RoleGuard roles={['woreda_admin', 'superadmin']}><WoredaSubmissions /></RoleGuard>}
                  />
                </Route>
                <Route path="*" element={<NotFound />} />
              </Routes>
            </BrowserRouter>
          </AuthGate>
        </AuthProvider>
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
