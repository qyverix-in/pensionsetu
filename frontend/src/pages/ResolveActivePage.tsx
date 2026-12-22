import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { api } from '@/lib/api';
import { continuePath } from '@/lib/journey';
import type { ApplicationData } from '@/types';

type Target = 'continue' | 'status' | 'profile';

/**
 * Resolves the home-screen shortcuts ("Continue", "Check status", "Profile completeness")
 * to the citizen's own application, or to the journey chooser when they have none yet.
 */
export function ResolveActivePage({ target }: { target: Target }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { data, isError } = useQuery({
    queryKey: ['citizen-dashboard'],
    queryFn: () => api.get<{ active_application: ApplicationData | null }>('/citizen/dashboard'),
  });

  useEffect(() => {
    if (!data) return;
    const app = data.active_application;
    if (!app) {
      navigate('/start', { replace: true, state: { notice: 'noApplication' } });
      return;
    }
    const path =
      target === 'status' ? `/tracking/${app.uuid}` : target === 'profile' ? `/profile-completeness/${app.uuid}` : continuePath(app);
    navigate(path, { replace: true });
  }, [data, navigate, target]);

  return (
    <AppShell>
      <div role="status" className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-teal-deep dark:text-mint">
        {isError ? (
          <p className="font-semibold">{t('common.loadFailed')}</p>
        ) : (
          <>
            <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
            <p className="font-semibold">{t('common.openingApplication')}</p>
          </>
        )}
      </div>
    </AppShell>
  );
}
