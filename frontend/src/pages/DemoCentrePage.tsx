import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  PlayCircle,
  RotateCcw,
  ArrowRight,
  UserRound,
  Briefcase,
  Settings2,
  CheckCircle2,
  AlertTriangle,
  ScanLine,
  Volume2,
  WifiOff,
  FlaskConical,
  Sparkles,
} from 'lucide-react';
import { PublicLayout } from '@/components/PublicLayout';
import { Button, Card, Badge } from '@/components/ui/primitives';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { setAppLanguage } from '@/i18n';
import type { UserRole, AppLang } from '@/types';

interface Scenario {
  id: number;
  key: string;
  role: UserRole;
  lang: AppLang;
  title: string;
  desc: string;
  path: string;
}

const ICONS = [
  CheckCircle2,
  AlertTriangle,
  UserRound,
  ScanLine,
  Volume2,
  WifiOff,
  Briefcase,
  FlaskConical,
];

export function DemoCentrePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { demoModeEnabled, demoLogin } = useAuth();
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const { data, refetch } = useQuery<{
    lakshmi_uuid: string | null;
    minor_uuid: string | null;
    scenarios: Scenario[];
  }>({
    queryKey: ['demo-scenarios'],
    queryFn: () => api.get('/demo/scenarios'),
    enabled: demoModeEnabled,
    retry: false,
  });

  const resetDemo = useMutation({
    mutationFn: async () => {
      await demoLogin('admin');
      return api.post<{ message: string }>('/demo/reset');
    },
    onSuccess: (res) => {
      setNotice(res.message);
      void refetch();
    },
    onError: (err) => {
      setNotice(err instanceof ApiError ? err.message : 'Unable to reset demo dataset.');
    },
  });

  const runScenario = async (s: Scenario) => {
    setBusyKey(s.key);
    setNotice(null);
    try {
      setAppLanguage(s.lang);
      if (demoModeEnabled) {
        await demoLogin(s.role);
      }
      navigate(s.path);
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Demo session unavailable.');
    } finally {
      setBusyKey(null);
    }
  };

  const launchThreeMinWalkthrough = async () => {
    const lakshmi = data?.scenarios.find((s) => s.key === 'dob-mismatch-lakshmi');
    if (lakshmi) {
      await runScenario(lakshmi);
    } else if (demoModeEnabled) {
      setAppLanguage('te');
      await demoLogin('citizen');
      navigate('/dashboard');
    } else {
      navigate('/login');
    }
  };

  const walkthroughSteps = [
    'Open the landing page & switch to తెలుగు (Telugu).',
    'Launch Lakshmi’s sample application (1986 entered vs 1985 on specimen ID).',
    'Open Document Verification and scan the fictional ID locally with Tesseract.js.',
    'View the automatic birth-year mismatch alert in Telugu on "Fix Before Submitting".',
    'Correct DOB to 1985-08-15 and watch the Readiness Score climb.',
    'Submit the simulated payment and download the PDF acknowledgement.',
    'Switch to Verification Officer to inspect side-by-side & approve demo verification.',
    'Open the Evaluation Dashboard to present the live 24-case rule-engine comparison.',
  ];

  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
        <div className="rounded-3xl bg-teal-deep text-white p-7 sm:p-10 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-4">
            <Badge variant="orange" className="border-accent-orange/40 bg-accent-orange/20 text-accent-orange">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              3-Minute Hackathon Presentation Mode
            </Badge>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">{t('demo.title')}</h1>
            <p className="text-sm sm:text-base text-mint/85 max-w-2xl leading-relaxed">{t('demo.subtitle')}</p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button variant="accent" size="lg" onClick={() => void launchThreeMinWalkthrough()} disabled={busyKey !== null}>
                <PlayCircle className="h-5 w-5" aria-hidden="true" />
                {t('demo.launchDemo')}
              </Button>
              {demoModeEnabled && (
                <Button
                  variant="ghost"
                  size="lg"
                  className="border border-mint/45 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  onClick={() => resetDemo.mutate()}
                  disabled={resetDemo.isPending}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  {resetDemo.isPending ? t('app.loading') : t('demo.resetDemo')}
                </Button>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 rounded-2xl bg-white/10 border border-white/15 p-5 space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-mint/80">{t('demo.switchRole')}</p>
            {demoModeEnabled ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start border border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  onClick={async () => { await demoLogin('citizen'); navigate('/dashboard'); }}
                >
                  <UserRound className="h-4 w-4" /> Citizen Demo (Lakshmi)
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start border border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  onClick={async () => { await demoLogin('officer'); navigate('/officer'); }}
                >
                  <Briefcase className="h-4 w-4" /> Officer Demo Portal
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start border border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  onClick={async () => { await demoLogin('admin'); navigate('/admin'); }}
                >
                  <Settings2 className="h-4 w-4" /> Admin Demo Portal
                </Button>
              </>
            ) : (
              <p className="text-xs text-amber-200">Demo quick-entry is disabled by server config (DEMO_MODE_ENABLED=false).</p>
            )}
          </div>
        </div>

        {notice && (
          <div role="status" className="rounded-xl border border-mint bg-teal-soft px-4 py-3 text-sm font-semibold text-teal-deep">
            {notice}
          </div>
        )}

        {/* 8 Interactive Scenario Cards */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {(data?.scenarios ?? []).map((s, idx) => {
            const Icon = ICONS[idx % ICONS.length];
            return (
              <Card key={s.key} className="p-5 flex flex-col justify-between gap-4 hover:shadow-soft transition-shadow">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-teal-soft text-teal-deep dark:bg-teal-deep dark:text-mint">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="flex gap-1.5">
                      <Badge variant="neutral">#{s.id}</Badge>
                      <Badge variant="mint">{s.role}</Badge>
                    </div>
                  </div>
                  <h2 className="text-sm font-extrabold text-teal-deep dark:text-white leading-snug">{s.title}</h2>
                  <p className="text-xs text-muted-foreground leading-relaxed">{s.desc}</p>
                </div>
                <Button
                  size="sm"
                  variant={s.key === 'dob-mismatch-lakshmi' ? 'primary' : 'outline'}
                  className="w-full"
                  disabled={busyKey !== null}
                  onClick={() => void runScenario(s)}
                >
                  {busyKey === s.key ? t('app.loading') : 'Launch Scenario'}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </Card>
            );
          })}
        </div>

        {/* 3-Minute Presenter Script */}
        <Card className="p-6 sm:p-8">
          <h2 className="text-xl font-extrabold text-teal-deep dark:text-white mb-4">
            {t('demo.presenterScript')}
          </h2>
          <ol className="grid sm:grid-cols-2 gap-3 text-sm">
            {walkthroughSteps.map((step, i) => (
              <li key={step} className="flex items-start gap-3 rounded-xl border border-border bg-ivory/60 p-3.5 dark:bg-[#0B2A2B]">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-deep text-white text-xs font-extrabold dark:bg-mint dark:text-teal-deep">
                  {i + 1}
                </span>
                <span className="text-ink dark:text-mint/90 leading-snug">{step}</span>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </PublicLayout>
  );
}
