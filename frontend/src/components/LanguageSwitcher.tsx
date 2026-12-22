import { useTranslation } from 'react-i18next';
import { setAppLanguage } from '@/i18n';
import { cn } from '@/lib/utils';
import type { AppLang } from '@/types';

const LANGS: Array<{ code: AppLang; label: string; short: string }> = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'te', label: 'తెలుగు', short: 'తె' },
  { code: 'hi', label: 'हिन्दी', short: 'हि' },
];

export function LanguageSwitcher({
  compact = false,
  onSelect,
  className,
}: {
  compact?: boolean;
  onSelect?: (lang: AppLang) => void;
  className?: string;
}) {
  const { i18n, t } = useTranslation();
  const current = (i18n.language?.slice(0, 2) || 'en') as AppLang;

  const choose = (code: AppLang) => {
    setAppLanguage(code);
    onSelect?.(code);
  };

  return (
    <div
      role="group"
      aria-label={t('a11y.language')}
      className={cn(
        'inline-flex items-center rounded-xl border border-border bg-paper-sheet p-0.5 dark:bg-[#1B1A18]',
        className,
      )}
    >
      {LANGS.map((l) => {
        const active = current === l.code;
        return (
          <button
            key={l.code}
            type="button"
            onClick={() => choose(l.code)}
            aria-pressed={active}
            lang={l.code}
            aria-label={compact ? l.label : undefined}
            className={cn(
              'rounded-[4px] text-xs font-semibold transition-colors touch-target',
              compact ? 'px-2 py-1 min-h-[34px] min-w-[30px]' : 'px-2.5 py-1.5 min-h-[34px] min-w-[38px]',
              active
                ? 'bg-teal-deep text-white dark:bg-mint dark:text-teal-deep'
                : 'text-ink hover:bg-teal-soft dark:text-mint/85 dark:hover:bg-white/10',
            )}
          >
            {compact ? l.short : l.label}
          </button>
        );
      })}
    </div>
  );
}
