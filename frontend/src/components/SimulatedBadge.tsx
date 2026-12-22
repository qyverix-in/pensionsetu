import { useTranslation } from 'react-i18next';
import { FlaskConical } from 'lucide-react';
import { useIsSimulated } from '@/hooks/usePublicConfig';
import { cn } from '@/lib/utils';

/**
 * Clearly marks an integration that does not talk to the real government / bank system
 * in this deployment. Renders nothing once a licensed adapter is configured.
 */
export function SimulatedBadge({
  service,
  className,
  withNote = false,
}: {
  service: 'identity' | 'bank' | 'payment' | 'cra';
  className?: string;
  withNote?: boolean;
}) {
  const { t } = useTranslation();
  const simulated = useIsSimulated(service);
  if (!simulated) return null;

  return (
    <span className={cn('inline-flex flex-col gap-1', className)}>
      <span
        className="inline-flex w-fit items-center gap-1 rounded-full border border-violet-300 bg-violet-50 px-2.5 py-0.5 text-xs font-bold text-violet-900 dark:border-violet-700 dark:bg-violet-950/50 dark:text-violet-100"
        title={t('simulated.tooltip')}
      >
        <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
        {t('simulated.label')}
      </span>
      {withNote && <span className="text-xs text-muted-foreground">{t(`simulated.note.${service}`)}</span>}
    </span>
  );
}
