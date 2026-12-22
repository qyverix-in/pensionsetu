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
        <aside className="hidden lg:flex lg:w-64 xl:w-72 shrink-0 flex-col border-r border-border bg-white dark:bg-[#082223]">
          <div className="p-5 border-b border-border flex items-center justify-between">
            <Link to="/">
              <BrandMark />
            </Link>
          </div>

          <nav aria-label="Main navigation" className="flex-1 p-3.5 space-y-1 overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors touch-target',
                      isActive
                        ? 'bg-teal-deep text-white dark:bg-mint dark:text-teal-deep shadow-xs'
                        : 'text-ink/85 hover:bg-teal-soft dark:text-mint/85 dark:hover:bg-white/10',
                    )
                  }
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="p-4 border-t border-border space-y-3">
            <div className="flex items-center gap-2">
              <LanguageSwitcher className="flex-1 justify-between" />
              <AccessibilityMenu placement="up" />
            </div>
            {user && (
              <div className="rounded-xl bg-ivory p-3 border border-border dark:bg-[#0B2D2E]">
                <p className="text-sm font-bold text-teal-deep dark:text-white truncate">{user.name}</p>
                <p className="text-[11px] uppercase tracking-wider font-semibold text-teal-primary dark:text-mint">
                  {user.role}
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => update({ darkMode: !settings.darkMode })}
                    aria-label={t('a11y.darkMode')}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-white text-teal-deep hover:bg-teal-soft dark:bg-[#082223] dark:text-mint"
                  >
                    {settings.darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-white px-3 text-xs font-semibold text-ink hover:bg-rose-50 hover:text-rose-800 dark:bg-[#082223] dark:text-mint dark:hover:bg-rose-950/60"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('nav.logout')}
                  </button>
                </div>
              </div>
            )}
            <p className="text-[10px] text-muted-foreground text-center">{t('app.developer')}</p>
          </div>
        </aside>

        {/* Main area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Mobile / Tablet Topbar */}
          <header className="lg:hidden sticky top-0 z-30 border-b border-border bg-white/95 backdrop-blur dark:bg-[#082223]/95">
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
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-white text-teal-deep dark:bg-[#0B2D2E] dark:text-mint"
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
            <div className="lg:hidden border-b border-border bg-white p-3 space-y-1 dark:bg-[#082223] z-30">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex min-h-[48px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-base font-semibold',
                        isActive ? 'bg-teal-deep text-white dark:bg-mint dark:text-teal-deep' : 'text-ink dark:text-mint',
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
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-white/98 backdrop-blur dark:bg-[#082223]/98"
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
                    'flex flex-col items-center justify-center gap-1 px-1 text-[10px] font-bold transition-colors',
                    isActive
                      ? 'text-teal-primary dark:text-mint'
                      : 'text-muted-foreground',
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
