import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Share, Smartphone } from 'lucide-react';
import { Button, Card } from '@/components/ui/primitives';
import { canPromptInstall, isInstalled, isIos, onInstallAvailabilityChange, promptInstall } from '@/lib/installPrompt';

/** "Put PensionSetu on your phone": one tap on Android; simple steps on iPhone. Hidden once installed. */
export function InstallAppCard({ className }: { className?: string }) {
  const { t } = useTranslation();
  const [, force] = useState(0);
  const [installed, setInstalled] = useState(isInstalled());

  useEffect(() => onInstallAvailabilityChange(() => {
    setInstalled(isInstalled());
    force((n) => n + 1);
  }), []);

  if (installed) return null;
  const ios = isIos();
  if (!ios && !canPromptInstall()) return null;

  return (
    <Card className={`flex items-start gap-3 p-4 ${className ?? ''}`}>
      <Smartphone className="mt-0.5 h-7 w-7 shrink-0 text-teal-primary dark:text-mint" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-base font-extrabold text-teal-deep dark:text-white">{t('install.title')}</p>
        <p className="text-sm">{t('install.body')}</p>
        {ios ? (
          <p className="flex flex-wrap items-center gap-1 text-sm font-semibold">
            {t('install.iosBefore')} <Share className="h-4 w-4" aria-label={t('install.share')} /> {t('install.iosAfter')}
          </p>
        ) : (
          <Button variant="primary" size="lg" className="min-h-[48px]" onClick={() => void promptInstall()}>
            <Download className="h-5 w-5" aria-hidden="true" />
            {t('install.button')}
          </Button>
        )}
      </div>
    </Card>
  );
}
