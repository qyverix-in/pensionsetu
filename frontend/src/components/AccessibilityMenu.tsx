import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Type, Contrast, Moon, Volume2, X, RotateCcw, Mic } from 'lucide-react';
import { isVoiceInputSupported } from '@/services/speechService';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { cn } from '@/lib/utils';
import { VoicePicker } from '@/components/VoicePicker';

const SIZES = [
  { value: 1, label: 'A' },
  { value: 1.15, label: 'A+' },
  { value: 1.3, label: 'A++' },
];

/** Always-available display & voice settings: text size, contrast, dark mode, voice guidance. */
export function AccessibilityMenu({ className, placement = 'down' }: { className?: string; placement?: 'up' | 'down' }) {
  const { t } = useTranslation();
  const { settings, update, reset } = useAccessibility();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const Toggle = ({ on, onClick, icon: Icon, label }: { on: boolean; onClick: () => void; icon: typeof Contrast; label: string }) => (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        'flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-3 text-left text-sm font-semibold min-h-[48px]',
        on ? 'border-teal-primary bg-teal-soft text-teal-deep dark:bg-teal-deep dark:text-mint' : 'border-border bg-card',
      )}
    >
      <span className="flex items-center gap-2.5">
        <Icon className="h-5 w-5" aria-hidden="true" />
        {label}
      </span>
      <span className={cn('h-6 w-11 rounded-full p-0.5 transition-colors', on ? 'bg-teal-primary' : 'bg-slate-300 dark:bg-slate-600')}>
        <span className={cn('block h-5 w-5 rounded-full bg-paper-sheet transition-transform', on && 'translate-x-5')} />
      </span>
    </button>
  );

  return (
    <div className={cn('relative', className)} ref={panelRef}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
        title={t('a11yMenu.button')}
        aria-label={t('a11yMenu.button')}
        className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-xl border border-border bg-paper-sheet px-2.5 text-base font-extrabold text-teal-deep hover:bg-teal-soft dark:bg-[#1B1A18] dark:text-mint"
      >
        <Type className="h-4 w-4" aria-hidden="true" />
        <span aria-hidden="true">Aa</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t('a11yMenu.title')}
          className={cn('absolute right-0 z-50', placement === 'up' ? 'bottom-12' : 'top-12', ' w-[min(92vw,320px)] space-y-3 rounded-2xl border border-border bg-card p-4 shadow-elevated')}
        >
          <div className="flex items-center justify-between">
            <p className="text-base font-extrabold text-teal-deep dark:text-white">{t('a11yMenu.title')}</p>
            <button type="button" onClick={() => setOpen(false)} aria-label={t('app.close', { defaultValue: 'Close' })} className="rounded-lg p-2 hover:bg-muted">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">{t('a11yMenu.textSize')}</p>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t('a11yMenu.textSize')}>
              {SIZES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  role="radio"
                  aria-checked={settings.fontScale === s.value}
                  onClick={() => update({ fontScale: s.value })}
                  className={cn(
                    'rounded-xl border py-2.5 font-extrabold min-h-[48px]',
                    settings.fontScale === s.value ? 'border-teal-primary bg-teal-deep text-white dark:bg-mint dark:text-teal-deep' : 'border-border bg-card',
                  )}
                  style={{ fontSize: `${14 * s.value}px` }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <Toggle on={settings.highContrast} onClick={() => update({ highContrast: !settings.highContrast })} icon={Contrast} label={t('a11yMenu.contrast')} />
          <Toggle on={settings.darkMode} onClick={() => update({ darkMode: !settings.darkMode })} icon={Moon} label={t('a11yMenu.dark')} />
          <Toggle on={settings.voiceGuidance} onClick={() => update({ voiceGuidance: !settings.voiceGuidance })} icon={Volume2} label={t('a11yMenu.voice')} />
          <p className="text-xs text-muted-foreground">{t('a11yMenu.voiceHint')} {t('voice.fieldHint')}</p>
          {settings.voiceGuidance && <VoicePicker compact />}
          {isVoiceInputSupported() && (
            <>
              <Toggle on={settings.voiceCommands !== false} onClick={() => update({ voiceCommands: settings.voiceCommands === false })} icon={Mic} label={t('voiceNav.toggle')} />
              <p className="text-xs text-muted-foreground">{t('voiceNav.toggleHint')} {t('voiceNav.privacy')}</p>
            </>
          )}
          <p className="rounded-[5px] border-l-2 border-ink/30 bg-paper-2/60 px-2.5 py-2 text-xs text-mute dark:border-paper/30 dark:bg-white/5 dark:text-paper/70">{t('voice.screenReaderHint')}</p>

          <button type="button" onClick={reset} className="inline-flex items-center gap-1.5 text-xs font-bold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('a11yMenu.reset')}
          </button>
        </div>
      )}
    </div>
  );
}
