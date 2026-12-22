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

      <header className="sticky top-0 z-30 border-b border-ink/10 bg-paper/90 backdrop-blur-md dark:border-paper/10 dark:bg-ink/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:px-8">
          <Link to="/" className="min-w-0 shrink" aria-label={t('a11y.homeLink')}>
            <BrandMark />
          </Link>

          <nav aria-label={t('a11y.publicNav')} className="hidden md:flex items-center gap-7 text-[0.92rem] text-mute dark:text-paper/70">
            <Link to="/learn" className="transition-colors hover:text-ink dark:hover:text-paper">
              {t('nav.learn')}
            </Link>
            <Link to="/status" className="transition-colors hover:text-ink dark:hover:text-paper">
              {t('nav.tracking')}
            </Link>
            <Link to="/help" className="transition-colors hover:text-ink dark:hover:text-paper">
              {t('nav.help')}
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <LanguageSwitcher className="hidden sm:inline-flex" />
            <AccessibilityMenu />
            <Link
              to="/help"
              aria-label={t('nav.help')}
              className="inline-flex h-11 w-11 items-center justify-center rounded-[5px] border border-ink/20 text-ink hover:border-ink/50 md:hidden dark:border-paper/25 dark:text-paper"
            >
              <LifeBuoy className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Button asChild size="sm" variant="primary" className="hidden sm:inline-flex h-10 px-4">
              <Link to={homeTarget}>{user ? t('nav.dashboard') : t('nav.login')}</Link>
            </Button>
          </div>
        </div>
        {/* Phones: language always visible, with full names and large buttons. */}
        <div className="sm:hidden border-t border-ink/10 px-3 py-1.5 dark:border-paper/10">
          <LanguageSwitcher className="flex w-full [&>button]:flex-1 [&>button]:min-h-[40px] [&>button]:text-sm" />
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {children}
      </main>

      <footer className="mt-16 bg-ink text-paper">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr_1.2fr]">
          <div className="space-y-4">
            <BrandMark inverted />
            <p className="max-w-md text-sm leading-relaxed text-paper/70">
              {t('app.tagline')} {t('app.disclaimer')}
            </p>
          </div>
          <div className="space-y-3 text-sm">
            <p className="mono-label text-paper/45">{t('footer.explore')}</p>
            <div className="flex flex-col gap-2.5 text-paper/85">
              <Link to="/learn" className="hover:text-white hover:underline underline-offset-4">{t('nav.learn')}</Link>
              <Link to="/start" className="hover:text-white hover:underline underline-offset-4">{t('home.actions.start.title')}</Link>
              <Link to="/help" className="hover:text-white hover:underline underline-offset-4">{t('nav.help')}</Link>
              <Link to="/login" className="hover:text-white hover:underline underline-offset-4">{t('nav.login')}</Link>
            </div>
          </div>
          <div className="space-y-3 text-sm">
            <p className="mono-label text-paper/45">{t('footer.safeguards')}</p>
            <ul className="space-y-2.5 leading-relaxed text-paper/75">
              <li>{t('home.trust.privacy')}</li>
              <li>{t('home.trust.language')}</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-paper/10">
          <p className="mx-auto max-w-7xl px-5 py-5 font-mono text-[11px] uppercase tracking-[0.08em] text-paper/45 sm:px-8">
            © {new Date().getFullYear()} {t('app.developer')}
          </p>
        </div>
      </footer>

      <SetuAssistantWidget />
    </div>
  );
}
