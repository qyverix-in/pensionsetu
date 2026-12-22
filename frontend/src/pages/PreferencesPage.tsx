import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { LogOut, History, Accessibility, Shield, MessageSquare } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Button, Card, CardHeader, CardTitle, CardContent, ToggleSwitch, Label } from '@/components/ui/primitives';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { AccountSecurityCard } from '@/components/AccountSecurityCard';
import { VoicePicker } from '@/components/VoicePicker';
import { isVoiceInputSupported } from '@/services/speechService';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import type { AppLang, User } from '@/types';

export function PreferencesPage() {
  const { t, i18n } = useTranslation();
  const { settings, update } = useAccessibility();
  const { user, logoutAll, setUser } = useAuth();
  const navigate = useNavigate();
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const { data: historyData } = useQuery<{ history: Array<{ id: number; event: string; ip_address: string | null; user_agent: string | null; created_at: string }> }>({
    queryKey: ['login-history'],
    queryFn: () => api.get('/auth/login-history'),
    enabled: Boolean(user),
  });

  const savePrefs = useMutation({
    mutationFn: (lang?: AppLang) =>
      api.patch('/auth/preferences', {
        preferred_language: lang ?? (i18n.language?.slice(0, 2) || 'en'),
        accessibility_settings: settings,
      }),
    onSuccess: () => {
      setSavedNotice(t('settingsPage.saved'));
      setTimeout(() => setSavedNotice(null), 2500);
    },
  });

  const saveSms = useMutation({
    mutationFn: (next: boolean) => api.patch<{ user: User }>('/auth/preferences', { sms_updates: next }),
    onSuccess: (res) => {
      setUser(res.user);
      setSavedNotice(res.user.sms_updates ? t('smsUpdates.onSaved') : t('smsUpdates.offSaved'));
      setTimeout(() => setSavedNotice(null), 3000);
    },
    onError: () => {
      setSavedNotice(t('smsUpdates.failed'));
      setTimeout(() => setSavedNotice(null), 3000);
    },
  });

  const handleLogoutAll = async () => {
    await logoutAll();
    navigate('/login');
  };

  return (
    <AppShell>
      <div className="space-y-6 max-w-4xl">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-teal-deep dark:text-white tracking-tight">
            {t('nav.settings')}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {t('settingsPage.subtitle')}
          </p>
        </div>

        {savedNotice && (
          <div role="status" className="rounded-xl border border-mint bg-teal-soft px-4 py-2.5 text-xs font-bold text-teal-deep">
            {savedNotice}
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Accessibility className="h-5 w-5 text-teal-primary dark:text-mint" aria-hidden="true" />
              {t('a11y.title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div>
              <Label>{t('a11y.language')}</Label>
              <LanguageSwitcher onSelect={(l) => savePrefs.mutate(l)} />
            </div>

            <div>
              <Label>{t('a11y.fontSize')}</Label>
              <div className="flex flex-wrap gap-2">
                {[
                  { scale: 1, label: t('a11y.normal') },
                  { scale: 1.15, label: t('a11y.large') },
                  { scale: 1.3, label: t('a11y.xlarge') },
                ].map((opt) => (
                  <Button
                    key={opt.scale}
                    size="sm"
                    variant={settings.fontScale === opt.scale ? 'primary' : 'outline'}
                    onClick={() => update({ fontScale: opt.scale })}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-3 pt-1">
              {[
                { key: 'highContrast' as const, label: t('a11y.highContrast') },
                { key: 'reducedMotion' as const, label: t('a11y.reducedMotion') },
                { key: 'assistedMode' as const, label: t('a11y.assistedMode') },
                { key: 'darkMode' as const, label: t('a11y.darkMode') },
                { key: 'voiceGuidance' as const, label: t('a11yMenu.voice') },
              ].map((item) => (
                <div key={item.key} className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
                  <span className="text-sm font-semibold">{item.label}</span>
                  <ToggleSwitch
                    label={item.label}
                    checked={settings[item.key]}
                    onChange={(next) => update({ [item.key]: next })}
                  />
                </div>
              ))}
            </div>

            <div className="space-y-2 rounded-[6px] border border-border px-4 py-3">
              <VoicePicker />
              <p className="text-xs text-muted-foreground">{t('voice.fieldHint')}</p>
              <p className="text-xs text-muted-foreground">{t('voice.screenReaderHint')}</p>
            </div>

            {isVoiceInputSupported() && (
              <div className="space-y-2 rounded-[6px] border border-border px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">{t('voiceNav.toggle')}</span>
                  <ToggleSwitch
                    label={t('voiceNav.toggle')}
                    checked={settings.voiceCommands !== false}
                    onChange={(next) => update({ voiceCommands: next })}
                  />
                </div>
                <p className="text-xs text-muted-foreground">{t('voiceNav.toggleHint')}</p>
                <p className="text-xs text-muted-foreground">{t('voiceNav.privacy')}</p>
              </div>
            )}

            <Button onClick={() => savePrefs.mutate(undefined)} disabled={savePrefs.isPending}>
              {t('app.save')}
            </Button>
          </CardContent>
        </Card>

        {user?.role === 'citizen' && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-teal-primary dark:text-mint" aria-hidden="true" />
                {t('smsUpdates.title')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
                <div>
                  <p className="text-sm font-semibold">{t('smsUpdates.label')}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {user.has_mobile ? t('smsUpdates.hint', { mobile: user.mobile_masked }) : t('smsUpdates.noMobile')}
                  </p>
                </div>
                <ToggleSwitch
                  label={t('smsUpdates.label')}
                  checked={user.sms_updates !== false}
                  onChange={(next) => saveSms.mutate(next)}
                />
              </div>
              <p className="text-xs text-muted-foreground">{t('smsUpdates.privacy')}</p>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-teal-primary dark:text-mint" aria-hidden="true" />
              {t('settingsPage.sessionTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-muted-foreground">
              {t('settingsPage.signedInAs')}{' '}
              <strong>{user?.email?.endsWith('@no-email.invalid') ? user?.mobile_masked : user?.email}</strong>.{' '}
              {t('settingsPage.sessionExpiry')}
            </p>
            <Button variant="danger" size="sm" onClick={handleLogoutAll}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {t('auth.logoutAll')}
            </Button>
          </CardContent>
        </Card>

        <AccountSecurityCard />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="h-5 w-5 text-teal-primary dark:text-mint" aria-hidden="true" />
              {t('auth.loginHistory')}
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 pr-4">Event</th>
                  <th className="py-2 pr-4">IP Address</th>
                  <th className="py-2">Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {(historyData?.history ?? []).map((row) => (
                  <tr key={row.id} className="border-b border-border/50 last:border-0">
                    <td className="py-2.5 pr-4 font-semibold capitalize">{row.event.replace(/_/g, ' ')}</td>
                    <td className="py-2.5 pr-4 font-mono">{row.ip_address || '—'}</td>
                    <td className="py-2.5 text-muted-foreground">{formatDateTime(row.created_at, i18n.language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
