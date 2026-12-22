import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { LandingPage } from '@/pages/LandingPage';
import { LoginPage, RegisterPage, ForgotPasswordPage } from '@/pages/AuthPages';
import { CitizenDashboardPage } from '@/pages/CitizenDashboardPage';
import { OnboardingWizardPage } from '@/pages/OnboardingWizardPage';
import { FixBeforeSubmitPage } from '@/pages/FixBeforeSubmitPage';
import { TrackingPage } from '@/pages/TrackingPage';
import { PreferencesPage } from '@/pages/PreferencesPage';
import { DemoCentrePage } from '@/pages/DemoCentrePage';
import { EvaluationPage } from '@/pages/EvaluationPage';
import { OfficerPortalPage } from '@/pages/OfficerPortalPage';
import { AdminPortalPage } from '@/pages/AdminPortalPage';
import type { UserRole } from '@/types';

function ProtectedRoute({
  children,
  roles,
}: {
  children: React.ReactNode;
  roles?: UserRole[];
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-ivory text-teal-deep font-semibold">
        Loading PensionSetu...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) {
    const fallback = user.role === 'admin' ? '/admin' : user.role === 'officer' ? '/officer' : '/dashboard';
    return <Navigate to={fallback} replace />;
  }
  return <>{children}</>;
}

export function App() {
  const { settings } = useAccessibility();

  return (
    <MotionConfig reducedMotion={settings.reducedMotion ? 'always' : 'user'}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/demo" element={<DemoCentrePage />} />
        <Route path="/evaluation" element={<EvaluationPage />} />

        <Route path="/dashboard" element={<ProtectedRoute><CitizenDashboardPage /></ProtectedRoute>} />
        <Route path="/onboarding" element={<ProtectedRoute><OnboardingWizardPage /></ProtectedRoute>} />
        <Route path="/onboarding/:uuid" element={<ProtectedRoute><OnboardingWizardPage /></ProtectedRoute>} />
        <Route path="/fix-before-submit" element={<ProtectedRoute><FixBeforeSubmitPage /></ProtectedRoute>} />
        <Route path="/fix-before-submit/:uuid" element={<ProtectedRoute><FixBeforeSubmitPage /></ProtectedRoute>} />
        <Route path="/tracking" element={<ProtectedRoute><TrackingPage /></ProtectedRoute>} />
        <Route path="/tracking/:uuid" element={<ProtectedRoute><TrackingPage /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><PreferencesPage /></ProtectedRoute>} />

        <Route path="/officer" element={<ProtectedRoute roles={['officer', 'admin']}><OfficerPortalPage /></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute roles={['admin']}><AdminPortalPage /></ProtectedRoute>} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </MotionConfig>
  );
}
