import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LifeBuoy } from 'lucide-react';
import { AccessibilityMenu } from '@/components/AccessibilityMenu';
import { BrandMark } from '@/components/BrandMark';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { SetuAssistantWidget } from '@/components/SetuAssistantWidget';
import { Button } from '@/components/ui/primitives';
import { useAuth } from '@/contexts/AuthContext';

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { user } = useAuth();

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

      <header className="sticky top-0 z-30 border-b border-border/80 bg-ivory/95 backdrop-blur dark:bg-[#061D1E]/95">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
          <Link to="/" className="min-w-0 shrink">
            <BrandMark />
          </Link>

          <nav aria-label="Public navigation" className="hidden md:flex items-center gap-6 text-sm font-semibold text-ink/85 dark:text-mint/90">
            <Link to="/learn" className="hover:text-teal-primary dark:hover:text-white transition-colors">
              {t('nav.learn')}
            </Link>
            <Link to="/status" className="hover:text-teal-primary dark:hover:text-white transition-colors">
              {t('nav.tracking')}
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <LanguageSwitcher className="hidden sm:inline-flex" />
            <AccessibilityMenu />
            <Link
              to="/help"
              aria-label={t('nav.help')}
              className="inline-flex h-11 min-w-11 justify-center items-center gap-1.5 rounded-xl border border-border bg-white px-2.5 text-sm font-bold text-teal-deep hover:bg-teal-soft dark:bg-[#0B2A2B] dark:text-mint"
            >
              <LifeBuoy className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('nav.help')}</span>
            </Link>
            <Button asChild size="sm" variant="primary" className="hidden sm:inline-flex h-10">
              <Link to={homeTarget}>{user ? t('nav.dashboard') : t('nav.login')}</Link>
            </Button>
          </div>
        </div>
        {/* Phones: language always visible, with full names and large buttons. */}
        <div className="sm:hidden border-t border-border/60 px-3 py-1.5">
          <LanguageSwitcher className="flex w-full [&>button]:flex-1 [&>button]:min-h-[40px] [&>button]:text-sm" />
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {children}
      </main>

      <footer className="border-t border-border bg-teal-deep text-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2 space-y-3">
            <BrandMark inverted />
            <p className="text-sm text-mint/90 max-w-md leading-relaxed">
              {t('app.tagline')} {t('app.disclaimer')}
            </p>
            <p className="text-xs text-mint/70">
              {t('app.developer')}
            </p>
          </div>
          <div className="space-y-2.5 text-sm">
            <p className="font-bold text-accent-orange uppercase tracking-wider text-xs">Explore</p>
            <div className="flex flex-col gap-2 text-mint/90">
              <Link to="/learn" className="hover:text-white">{t('nav.learn')}</Link>
              <Link to="/start" className="hover:text-white">{t('home.actions.start.title')}</Link>
              <Link to="/help" className="hover:text-white">{t('nav.help')}</Link>
              <Link to="/login" className="hover:text-white">{t('nav.login')}</Link>
            </div>
          </div>
          <div className="space-y-2.5 text-sm">
            <p className="font-bold text-accent-orange uppercase tracking-wider text-xs">Safeguards</p>
            <ul className="space-y-2 text-mint/85 text-xs leading-relaxed">
              <li>On-device Tesseract.js OCR — zero external AI uploads</li>
              <li>No sensitive KYC stored in browser caches</li>
              <li>Encrypted personal data &amp; private document storage</li>
              <li>WCAG 2.2 AA-oriented multilingual experience</li>
            </ul>
          </div>
        </div>
      </footer>

      <SetuAssistantWidget />
    </div>
  );
}
