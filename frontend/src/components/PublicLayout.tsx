import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Sun, Moon } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { DemoBanner } from '@/components/DemoBanner';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { SetuAssistantWidget } from '@/components/SetuAssistantWidget';
import { Button } from '@/components/ui/primitives';
import { useAuth } from '@/contexts/AuthContext';
import { useAccessibility } from '@/contexts/AccessibilityContext';

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { settings, update } = useAccessibility();

  const homeTarget = user
    ? user.role === 'admin'
      ? '/admin'
      : user.role === 'officer'
        ? '/officer'
        : '/dashboard'
    : '/login';

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <a href="#main-content" className="skip-link">
        {t('app.skipToContent')}
      </a>
      <DemoBanner />

      <header className="sticky top-0 z-30 border-b border-border/80 bg-ivory/95 backdrop-blur dark:bg-[#061D1E]/95">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
          <Link to="/" className="shrink-0">
            <BrandMark />
          </Link>

          <nav aria-label="Public navigation" className="hidden lg:flex items-center gap-6 text-sm font-semibold text-ink/85 dark:text-mint/90">
            <Link to="/demo" className="hover:text-teal-primary dark:hover:text-white transition-colors">
              {t('nav.demo')}
            </Link>
            <Link to="/evaluation" className="hover:text-teal-primary dark:hover:text-white transition-colors">
              {t('nav.evaluation')}
            </Link>
            <a href="/#accessibility" className="hover:text-teal-primary dark:hover:text-white transition-colors">
              {t('a11y.title')}
            </a>
            <a href="/#faq" className="hover:text-teal-primary dark:hover:text-white transition-colors">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <LanguageSwitcher compact className="sm:hidden" />
            <LanguageSwitcher className="hidden sm:inline-flex" />
            <button
              type="button"
              aria-label={t('a11y.darkMode')}
              onClick={() => update({ darkMode: !settings.darkMode })}
              className="inline-flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-white text-teal-deep hover:bg-teal-soft dark:bg-[#0B2A2B] dark:text-mint"
            >
              {settings.darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Button asChild size="sm" variant="primary" className="hidden sm:inline-flex h-10">
              <Link to={homeTarget}>{user ? t('nav.dashboard') : t('nav.login')}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {children}
      </main>

      <footer className="border-t border-border bg-teal-deep text-white mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2 space-y-3">
            <BrandMark inverted />
            <p className="text-sm text-mint/90 max-w-md leading-relaxed">
              {t('app.tagline')} Independent demonstration prototype inspired by PFRDA Innovate4NPS Hackathon 2026 Problem Statement 1. Not affiliated with or certified by any government agency.
            </p>
            <p className="text-xs text-mint/70">
              {t('app.developer')} · Proposed domain: pensionsetu.qyverix.in
            </p>
          </div>
          <div className="space-y-2.5 text-sm">
            <p className="font-bold text-accent-orange uppercase tracking-wider text-xs">Explore</p>
            <div className="flex flex-col gap-2 text-mint/90">
              <Link to="/demo" className="hover:text-white">{t('nav.demo')}</Link>
              <Link to="/evaluation" className="hover:text-white">{t('nav.evaluation')}</Link>
              <Link to="/login" className="hover:text-white">{t('nav.login')}</Link>
              <Link to="/register" className="hover:text-white">{t('nav.register')}</Link>
            </div>
          </div>
          <div className="space-y-2.5 text-sm">
            <p className="font-bold text-accent-orange uppercase tracking-wider text-xs">Safeguards</p>
            <ul className="space-y-2 text-mint/85 text-xs leading-relaxed">
              <li>On-device Tesseract.js OCR — zero external AI uploads</li>
              <li>No sensitive KYC stored in browser caches</li>
              <li>Simulated government & bank provider interfaces</li>
              <li>WCAG 2.2 AA-oriented multilingual experience</li>
            </ul>
          </div>
        </div>
      </footer>

      <SetuAssistantWidget />
    </div>
  );
}
