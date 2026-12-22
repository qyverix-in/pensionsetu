import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CloudOff, Loader2, LogIn, RefreshCw, TriangleAlert, X } from 'lucide-react';
import { useNetwork } from '@/contexts/NetworkContext';
import { useAuth } from '@/contexts/AuthContext';
import {
  discardOutboxItem,
  flushOutbox,
  getOutboxState,
  refreshOutboxState,
  subscribeOutbox,
  type OutboxState,
} from '@/lib/outbox';

export function useOutboxState(): OutboxState {
  const [s, setS] = useState<OutboxState>(getOutboxState());
  useEffect(() => subscribeOutbox(setS), []);
  return s;
}

/**
 * Sends changes saved on this device as soon as there is a connection: on start, when the
 * network comes back, when the app returns to the foreground, and every 30 s while anything waits.
 */
export function OfflineSyncEngine() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { effectiveOnline } = useNetwork();
  const { pending } = useOutboxState();

  useEffect(() => {
    if (!user) return;
    const run = () => {
      if (!navigator.onLine) return;
      void flushOutbox((uuids) => {
        uuids.forEach((uuid) => {
          void qc.invalidateQueries({ queryKey: ['wizard-app', uuid] });
          void qc.invalidateQueries({ queryKey: ['profile-completeness', uuid] });
        });
        void qc.invalidateQueries({ queryKey: ['citizen-dashboard'] });
      });
    };
    void refreshOutboxState().then(run);
    const onVisible = () => document.visibilityState === 'visible' && run();
    window.addEventListener('online', run);
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(() => pending > 0 && run(), 30_000);
    return () => {
      window.removeEventListener('online', run);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [user, qc, pending]);

  // Reconnected: refresh what is on screen from the server.
  useEffect(() => {
    if (effectiveOnline && user) void qc.invalidateQueries();
  }, [effectiveOnline, user, qc]);

  return null;
}

const STEP_OF = (label: string) => label.match(/\d+/)?.[0];

/** One plain-language line about the connection and anything waiting to be sent. */
export function OfflineStatusBar() {
  const { t } = useTranslation();
  const { effectiveOnline } = useNetwork();
  const s = useOutboxState();
  const [doneVisible, setDoneVisible] = useState(false);

  useEffect(() => {
    if (s.phase !== 'done') return;
    setDoneVisible(true);
    const id = window.setTimeout(() => setDoneVisible(false), 5000);
    return () => window.clearTimeout(id);
  }, [s.phase, s.lastSyncedAt]);

  const box = 'mb-4 flex items-start gap-3 rounded-2xl border-2 p-4 text-base';

  return (
    <div aria-live="polite">
      {!effectiveOnline && (
        <div role="status" className={`${box} border-slate-300 bg-slate-50 text-slate-900 dark:border-slate-600 dark:bg-slate-900/60 dark:text-slate-100`}>
          <CloudOff className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-extrabold">{t('offline.title')}</p>
            <p className="text-sm">{s.pending > 0 ? t('offline.waiting', { count: s.pending }) : t('offline.body')}</p>
          </div>
        </div>
      )}

      {effectiveOnline && s.phase === 'syncing' && (
        <div role="status" className={`${box} border-sky-300 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100`}>
          <Loader2 className="mt-0.5 h-6 w-6 shrink-0 animate-spin" aria-hidden="true" />
          <p className="font-bold">{t('offline.sending', { count: Math.max(s.pending, 1) })}</p>
        </div>
      )}

      {effectiveOnline && s.phase === 'signin' && s.pending > 0 && (
        <div role="alert" className={`${box} border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100`}>
          <LogIn className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
          <div className="space-y-2">
            <p className="font-bold">{t('offline.signInToSend', { count: s.pending })}</p>
            <Link to={`/login?next=${encodeURIComponent(location.pathname)}`} className="inline-flex min-h-[44px] items-center font-extrabold underline">
              {t('nav.login')}
            </Link>
          </div>
        </div>
      )}

      {effectiveOnline && doneVisible && s.pending === 0 && s.attention.length === 0 && (
        <div role="status" className={`${box} border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100`}>
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
          <p className="font-bold">{t('offline.allSent')}</p>
        </div>
      )}

      {effectiveOnline && s.pending > 0 && s.phase === 'idle' && (
        <div role="status" className={`${box} border-slate-300 bg-slate-50 text-slate-900 dark:border-slate-600 dark:bg-slate-900/60 dark:text-slate-100`}>
          <RefreshCw className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
          <p className="font-bold">{t('offline.willRetry', { count: s.pending })}</p>
        </div>
      )}

      {s.attention.map((a) => {
        const step = STEP_OF(a.label);
        return (
          <div key={a.id} role="alert" className={`${box} border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-100`}>
            <TriangleAlert className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="font-extrabold">{t('offline.attentionTitle', { item: a.label })}</p>
              {a.message && <p className="text-sm">{a.message}</p>}
              <div className="flex flex-wrap gap-2">
                {step && (
                  <Link to={`/onboarding/${a.uuid}?step=${step}`} className="inline-flex min-h-[44px] items-center rounded-xl bg-teal-deep px-4 font-bold text-white">
                    {t('offline.openStep')}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => void discardOutboxItem(a.id)}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-rose-300 px-4 font-bold"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  {t('offline.discard')}
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
