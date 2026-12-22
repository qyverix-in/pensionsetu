import { useTranslation } from 'react-i18next';
import { ShieldAlert, WifiOff, RefreshCw } from 'lucide-react';
import { useNetwork } from '@/contexts/NetworkContext';
import { formatDateTime } from '@/lib/utils';

export function DemoBanner() {
  const { t, i18n } = useTranslation();
  const { effectiveOnline, justRestored, lastServerCheckpoint } = useNetwork();

  return (
    <div className="w-full z-40">
      <div
        role="status"
        className="w-full bg-teal-deep text-white px-4 py-1.5 text-[11px] sm:text-xs font-medium border-b border-mint/20"
      >
        <div className="max-w-7xl mx-auto flex items-center justify-center gap-2 text-center">
          <ShieldAlert className="h-3.5 w-3.5 text-accent-orange shrink-0" aria-hidden="true" />
          <span className="inline-flex items-center rounded bg-accent-orange/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent-orange shrink-0">
            {t('app.demoBadge')}
          </span>
          <span className="truncate sm:whitespace-normal">{t('app.demoBanner')}</span>
        </div>
      </div>

      {!effectiveOnline && (
        <div
          role="alert"
          className="w-full bg-amber-100 text-amber-950 border-b border-amber-300 px-4 py-2 text-xs font-semibold"
        >
          <div className="max-w-7xl mx-auto flex items-center justify-center gap-2 flex-wrap">
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {t('app.offlineNotice')}{' '}
              <strong>{lastServerCheckpoint ? formatDateTime(lastServerCheckpoint, i18n.language) : '—'}</strong>
            </span>
          </div>
        </div>
      )}

      {justRestored && effectiveOnline && (
        <div
          role="status"
          className="w-full bg-emerald-100 text-emerald-950 border-b border-emerald-300 px-4 py-1.5 text-xs font-semibold"
        >
          <div className="max-w-7xl mx-auto flex items-center justify-center gap-2">
            <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
            <span>{t('app.backOnline')}</span>
          </div>
        </div>
      )}
    </div>
  );
}
