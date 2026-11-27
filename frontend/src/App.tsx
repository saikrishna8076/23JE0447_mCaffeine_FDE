import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './layouts/AppLayout';
import { ApproverDashboardPage } from './pages/ApproverDashboardPage';
import { CreatorDashboardPage } from './pages/CreatorDashboardPage';
import { LoginPage } from './pages/LoginPage';
import { PODetailPage } from './pages/PODetailPage';
import { POFormPage } from './pages/POFormPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Verifying session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function HomeRouter() {
  const { hasRole } = useAuth();
  if (hasRole('creator')) {
    return <CreatorDashboardPage />;
  }
  if (hasRole('approver')) {
    return <ApproverDashboardPage />;
  }
  return <Navigate to="/login" replace />;
}

function RoleGuard({ role, children }: { role: 'creator' | 'approver'; children: React.ReactNode }) {
  const { hasRole } = useAuth();
  if (!hasRole(role)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<HomeRouter />} />
            <Route
              path="pos/new"
              element={
                <RoleGuard role="creator">
                  <POFormPage />
                </RoleGuard>
              }
            />
            <Route
              path="pos/:id/edit"
              element={
                <RoleGuard role="creator">
                  <POFormPage />
                </RoleGuard>
              }
            />
            <Route path="pos/:id" element={<PODetailPage />} />
            <Route
              path="approvals"
              element={
                <RoleGuard role="approver">
                  <ApproverDashboardPage />
                </RoleGuard>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
