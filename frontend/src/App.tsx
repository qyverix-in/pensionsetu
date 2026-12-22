import React from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MotionConfig } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { LandingPage } from '@/pages/LandingPage';
import { LoginPage, RegisterPage, ForgotPasswordPage, ResetPasswordPage } from '@/pages/AuthPages';
import { CitizenDashboardPage } from '@/pages/CitizenDashboardPage';
import { OnboardingWizardPage } from '@/pages/OnboardingWizardPage';
import { FixBeforeSubmitPage } from '@/pages/FixBeforeSubmitPage';
import { TrackingPage } from '@/pages/TrackingPage';
import { PreferencesPage } from '@/pages/PreferencesPage';
import { EvaluationPage } from '@/pages/EvaluationPage';
import { OfficerPortalPage } from '@/pages/OfficerPortalPage';
import { AdminPortalPage } from '@/pages/AdminPortalPage';
import { LearnPage } from '@/pages/LearnPage';
import { HelpPage } from '@/pages/HelpPage';
import { StartJourneyPage } from '@/pages/StartJourneyPage';
import { TatkalPage } from '@/pages/TatkalPage';
import { ProfileCompletenessPage } from '@/pages/ProfileCompletenessPage';
import { ResolveActivePage } from '@/pages/ResolveActivePage';
import type { UserRole } from '@/types';
import { OfflineSyncEngine } from '@/components/OfflineSync';
import { RouteAnnouncer, VoiceAssist } from '@/components/AccessibilityAgents';

function ProtectedRoute({
  children,
  roles,
}: {
  children: React.ReactNode;
  roles?: UserRole[];
}) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const { t } = useTranslation();
  if (loading) {
    return (
      <div role="status" className="min-h-screen flex items-center justify-center bg-ivory text-teal-deep font-semibold">
        {t('app.loading')}
      </div>
    );
  }
  if (!user) {
    // Come back to the same place after signing in.
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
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
      <OfflineSyncEngine />
      <RouteAnnouncer />
      <VoiceAssist />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/learn" element={<LearnPage />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/start" element={<StartJourneyPage />} />
        <Route path="/continue" element={<ProtectedRoute roles={['citizen']}><ResolveActivePage target="continue" /></ProtectedRoute>} />
        <Route path="/status" element={<ProtectedRoute roles={['citizen']}><ResolveActivePage target="status" /></ProtectedRoute>} />
        <Route path="/profile-check" element={<ProtectedRoute roles={['citizen']}><ResolveActivePage target="profile" /></ProtectedRoute>} />
        <Route path="/tatkal/:uuid" element={<ProtectedRoute><TatkalPage /></ProtectedRoute>} />
        <Route path="/profile-completeness/:uuid" element={<ProtectedRoute><ProfileCompletenessPage /></ProtectedRoute>} />
        <Route path="/evaluation" element={<ProtectedRoute roles={['admin']}><EvaluationPage /></ProtectedRoute>} />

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
