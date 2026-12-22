import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  FileText,
  AlertTriangle,
  Activity,
  ShieldCheck,
  BarChart3,
  Settings,
  LogOut,
  FlaskConical,
  Sun,
  Moon,
  Menu,
  X,
  Home,
  ClipboardCheck,
  LifeBuoy,
  BookOpen,
} from 'lucide-react';
import { AccessibilityMenu } from '@/components/AccessibilityMenu';
import { BrandMark } from '@/components/BrandMark';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { SetuAssistantWidget } from '@/components/SetuAssistantWidget';
import { useAuth } from '@/contexts/AuthContext';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { cn } from '@/lib/utils';
import { OfflineStatusBar } from '@/components/OfflineSync';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const { settings, update } = useAccessibility();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const navItems = (() => {
    const common = [
      { to: '/settings', label: t('nav.settings'), icon: Settings },
    ];
    if (user?.role === 'officer') {
      return [
        { to: '/officer', label: t('nav.officer'), icon: ShieldCheck },
        ...common,
      ];
    }
    if (user?.role === 'admin') {
      return [
        { to: '/admin', label: t('nav.admin'), icon: BarChart3 },
        { to: '/officer', label: t('nav.officer'), icon: ShieldCheck },
        { to: '/evaluation', label: t('nav.evaluation'), icon: FlaskConical },
        ...common,
      ];
    }
    // Citizens: the same plain actions as the home screen, in the same order.
    return [
      { to: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
      { to: '/continue', label: t('nav.myApplication'), icon: FileText },
      { to: '/status', label: t('nav.tracking'), icon: Activity },
      { to: '/help', label: t('nav.help'), icon: LifeBuoy },
      { to: '/profile-check', label: t('nav.profileCheck'), icon: ClipboardCheck },
      { to: '/fix-before-submit', label: t('nav.fixBeforeSubmit'), icon: AlertTriangle },
      { to: '/learn', label: t('nav.learn'), icon: BookOpen },
      ...common,
    ];
  })();

  const bottomItems = navItems.slice(0, 4);

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <a href="#main-content" className="skip-link">
        {t('app.skipToContent')}
      </a>

      <div className="flex flex-1 min-w-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 xl:w-72 shrink-0 flex-col border-r border-ink/10 bg-paper-2/40 dark:border-paper/10 dark:bg-[#121110] lg:sticky lg:top-0 lg:h-screen">
          <div className="px-5 h-16 border-b border-ink/10 dark:border-paper/10 flex items-center justify-between">
            <Link to="/">
              <BrandMark />
            </Link>
          </div>

          <nav aria-label={t('a11y.mainNav')} className="flex-1 p-3.5 space-y-1 overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-[5px] px-3 py-2.5 text-[0.92rem] font-medium transition-colors touch-target',
                      isActive
                        ? 'bg-ink text-paper dark:bg-paper dark:text-ink'
                        : 'text-mute hover:bg-ink/5 hover:text-ink dark:text-paper/70 dark:hover:bg-white/5 dark:hover:text-paper',
                    )
                  }
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="p-4 border-t border-ink/10 dark:border-paper/10 space-y-3">
            <div className="flex items-center gap-2">
              <LanguageSwitcher className="flex-1 justify-between" />
              <AccessibilityMenu placement="up" />
            </div>
            {user && (
              <div className="rounded-[6px] bg-paper-sheet p-3 border border-ink/10 dark:border-paper/10 dark:bg-[#1B1A18]">
                <p className="text-sm font-semibold text-ink dark:text-paper truncate">{user.name}</p>
                <p className="mono-label mt-0.5 text-[10px] text-mute dark:text-paper/60">
                  {user.role}
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => update({ darkMode: !settings.darkMode })}
                    aria-label={t('a11y.darkMode')}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-paper-sheet text-teal-deep hover:bg-teal-soft dark:bg-[#121110] dark:text-mint"
                  >
                    {settings.darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                  data-voice-confirm
                    className="flex-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-paper-sheet px-3 text-xs font-semibold text-ink hover:bg-rose-50 hover:text-rose-800 dark:bg-[#121110] dark:text-mint dark:hover:bg-rose-950/60"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('nav.logout')}
                  </button>
                </div>
              </div>
            )}
            <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-faint text-center">{t('app.developer')}</p>
          </div>
        </aside>

        {/* Main area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Mobile / Tablet Topbar */}
          <header className="lg:hidden sticky top-0 z-30 border-b border-ink/10 bg-paper/90 backdrop-blur-md dark:border-paper/10 dark:bg-[#121110]/90">
           <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
            <Link to="/" className="min-w-0 shrink">
              <BrandMark />
            </Link>
            <div className="flex items-center gap-1.5">
              <LanguageSwitcher compact className="hidden sm:inline-flex" />
              <AccessibilityMenu />
              <button
                type="button"
                aria-label={t('nav.menu', { defaultValue: 'Menu' })}
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-paper-sheet text-teal-deep dark:bg-[#1B1A18] dark:text-mint"
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
           </div>
            {/* Phones: language always visible, with full names and large buttons. */}
            <div className="sm:hidden border-t border-border/60 px-3 py-1.5">
              <LanguageSwitcher className="flex w-full [&>button]:flex-1 [&>button]:min-h-[40px] [&>button]:text-sm" />
            </div>
          </header>

          {/* Mobile Drawer */}
          {mobileMenuOpen && (
            <div className="lg:hidden border-b border-ink/10 bg-paper-sheet p-3 space-y-1 dark:border-paper/10 dark:bg-[#121110] z-30">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-[48px] items-center gap-3 rounded-[5px] px-3.5 py-2.5 text-base font-medium',
                        isActive ? 'bg-ink text-paper dark:bg-paper dark:text-ink' : 'text-ink dark:text-paper',
                      )
                    }
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </NavLink>
                );
              })}
              <NavLink
                to="/"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-ink dark:text-mint"
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                {t('nav.home')}
              </NavLink>
              {user && (
                <button
                  type="button"
                  onClick={handleLogout}
                  data-voice-confirm
                  className="w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-rose-700 dark:text-rose-300"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  {t('nav.logout')}
                </button>
              )}
            </div>
          )}

          <main id="main-content" className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-40 lg:pb-28 min-w-0">
            <OfflineStatusBar />
            {children}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label={t('a11y.mobileNav')}
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-ink/10 bg-paper/95 backdrop-blur-md dark:border-paper/10 dark:bg-[#121110]/95"
      >
        <div className="grid grid-cols-4 h-16">
          {bottomItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'relative flex flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors',
                    isActive
                      ? 'text-ink dark:text-paper before:absolute before:top-0 before:h-[2px] before:w-8 before:bg-verm'
                      : 'text-mute dark:text-paper/60',
                  )
                }
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="truncate max-w-full">{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      <SetuAssistantWidget />
    </div>
  );
}
