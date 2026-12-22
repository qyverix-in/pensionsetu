import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ShieldCheck,
  ScanLine,
  Languages,
  CheckCircle2,
  AlertTriangle,
  WifiOff,
  Lock,
  Volume2,
  Contrast,
  Eye,
  ChevronDown,
  FlaskConical,
  Sparkles,
  FileCheck2,
  Users,
} from 'lucide-react';
import { PublicLayout } from '@/components/PublicLayout';
import { Button, Badge, Card, ProgressBar, ToggleSwitch } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { setAppLanguage } from '@/i18n';
import type { EvaluationRunResponse, AppLang } from '@/types';

export function LandingPage() {
  const { t, i18n } = useTranslation();
  const { demoModeEnabled, demoLogin } = useAuth();
  const navigate = useNavigate();

  // Interactive landing validation preview toggles
  const [dobMismatch, setDobMismatch] = useState(true);
  const [minorMissingGuardian, setMinorMissingGuardian] = useState(false);
  const [blurryDoc, setBlurryDoc] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [launching, setLaunching] = useState(false);

  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;

  const { data: evalData } = useQuery<EvaluationRunResponse>({
    queryKey: ['public-eval-summary'],
    queryFn: () => api.get('/public/evaluation/latest'),
    retry: 1,
    staleTime: 60_000,
  });

  const previewIssues = [
    dobMismatch && {
      key: 'dob',
      text: t('landing.previewAlert'),
      severity: 'correction_required',
      penalty: 20,
    },
    minorMissingGuardian && {
      key: 'guardian',
      text:
        lang === 'te'
          ? 'నామినీ 18 సంవత్సరాల లోపు ఉన్నారు — గార్డియన్ వివరాలు అవసరం.'
          : lang === 'hi'
            ? 'नॉमिनी 18 वर्ष से कम उम्र का है — अभिभावक विवरण अनिवार्य है।'
            : 'Nominee age is under 18 — guardian name, relationship, and DOB are required.',
      severity: 'correction_required',
      penalty: 18,
    },
    blurryDoc && {
      key: 'blur',
      text:
        lang === 'te'
          ? 'నమూనా చిత్రం మసకగా ఉంది. మంచి వెలుతురులో మళ్ళీ స్కాన్ చేయండి.'
          : lang === 'hi'
            ? 'दस्तावेज़ धुंधला है। अच्छी रोशनी में पुनः स्कैन करें।'
            : 'Sample scan failed sharpness check (Laplacian variance low). Rescan in even light.',
      severity: 'warning',
      penalty: 14,
    },
  ].filter(Boolean) as Array<{ key: string; text: string; severity: string; penalty: number }>;

  const previewReadiness = Math.max(30, 100 - previewIssues.reduce((s, i) => s + i.penalty, 0));

  const launchGuidedDemo = async () => {
    setLaunching(true);
    try {
      if (demoModeEnabled) {
        setAppLanguage('te');
        await demoLogin('citizen');
        navigate('/onboarding?demo=lakshmi-dob');
      } else {
        navigate('/demo');
      }
    } catch {
      navigate('/demo');
    } finally {
      setLaunching(false);
    }
  };

  const baselineDet = evalData?.run.baseline_metrics.problems_detected ?? 4;
  const psDet = evalData?.run.pensionsetu_metrics.problems_detected ?? 14;
  const probTotal = evalData?.run.baseline_metrics.problematic_cases ?? 16;

  const faqs = [
    { q: t('landing.faq1Q'), a: t('landing.faq1A') },
    { q: t('landing.faq2Q'), a: t('landing.faq2A') },
    { q: t('landing.faq3Q'), a: t('landing.faq3A') },
    { q: t('landing.faq4Q'), a: t('landing.faq4A') },
    { q: t('landing.faq5Q'), a: t('landing.faq5A') },
  ];

  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-ivory-grid border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 lg:py-16">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="lg:col-span-7 space-y-6"
            >
              <Badge variant="mint" className="text-[11px] py-1 px-3 font-semibold">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {t('landing.eyebrow')}
              </Badge>

              <h1 className="text-3xl sm:text-5xl lg:text-[3.35rem] font-extrabold tracking-tight text-teal-deep dark:text-white leading-[1.09]">
                {t('landing.heroTitle')}
              </h1>

              <p className="text-base sm:text-lg text-ink/80 dark:text-mint/85 max-w-2xl leading-relaxed">
                {t('landing.heroSubtitle')}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button asChild size="lg" variant="primary" className="shadow-soft">
                  <Link to="/register">
                    {t('landing.primaryCta')}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link to="/demo">{t('landing.secondaryCta')}</Link>
                </Button>
              </div>

              <div className="flex flex-wrap gap-x-6 gap-y-2.5 pt-3 text-xs sm:text-sm font-semibold text-teal-deep/85 dark:text-mint/90">
                <span className="inline-flex items-center gap-1.5">
                  <ScanLine className="h-4 w-4 text-teal-primary dark:text-mint" aria-hidden="true" />
                  {t('landing.trust1')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Languages className="h-4 w-4 text-teal-primary dark:text-mint" aria-hidden="true" />
                  {t('landing.trust2')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-teal-primary dark:text-mint" aria-hidden="true" />
                  {t('landing.trust3')}
                </span>
              </div>
            </motion.div>

            {/* Editorial Hero Card — Real Specimen Preview + Flag */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.08 }}
              className="lg:col-span-5"
            >
              <div className="relative rounded-3xl border border-teal-deep/15 bg-white p-5 sm:p-6 shadow-elevated dark:bg-[#0B2627] dark:border-mint/20">
                <div className="flex items-center justify-between gap-2 pb-4 border-b border-border">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-teal-primary dark:text-mint">
                      {t('landing.previewBadge')}
                    </p>
                    <h2 className="text-base font-extrabold text-teal-deep dark:text-white mt-0.5">
                      {t('landing.previewScenario')}
                    </h2>
                  </div>
                  <Badge variant="orange">DEMO</Badge>
                </div>

                {/* Fictional Specimen Thumbnail */}
                <div className="relative mt-4 overflow-hidden rounded-2xl border border-border bg-ivory">
                  <img
                    src="/demo-assets/sample-id-lakshmi-mismatch.png"
                    alt="Watermarked fictional demo ID specimen for Lakshmi Narayanan showing date of birth 15/08/1985"
                    className="w-full h-auto block"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-accent-orange shadow-[0_0_16px_rgba(255,170,106,0.9)] animate-scan-sweep"
                  />
                </div>

                {/* Side-by-side comparison */}
                <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-2.5 dark:bg-rose-950/40 dark:border-rose-800">
                    <p className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300">Form Entry</p>
                    <p className="font-bold text-rose-950 dark:text-rose-100 mt-0.5">15 Aug 1986</p>
                  </div>
                  <div className="rounded-xl border border-mint bg-teal-soft/80 p-2.5 dark:bg-teal-deep/60 dark:border-mint/30">
                    <p className="text-[10px] font-bold uppercase text-teal-primary dark:text-mint">Sample ID OCR</p>
                    <p className="font-bold text-teal-deep dark:text-white mt-0.5">15 Aug 1985</p>
                  </div>
                </div>

                <div className="mt-3.5 rounded-xl border border-amber-300 bg-amber-50 p-3 flex items-start gap-2.5 text-xs text-amber-950 dark:bg-amber-950/50 dark:border-amber-700 dark:text-amber-100">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-bold">{t('landing.previewAlert')}</p>
                    {lang !== 'te' && (
                      <p className="mt-1 opacity-85 text-[11px]">
                        మీ పుట్టిన సంవత్సరం సరిపోలడం లేదు. దయచేసి ఫారమ్‌లో సరిచూసుకోండి.
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-teal-deep dark:text-white">{t('landing.previewScoreLabel')}</span>
                    <span className="text-teal-primary dark:text-mint">80 / 100</span>
                  </div>
                  <ProgressBar value={80} label={t('landing.previewScoreLabel')} />
                  <p className="text-[11px] text-muted-foreground">{t('landing.previewScoreNote')}</p>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-bold uppercase tracking-widest text-teal-primary dark:text-mint">
            Architecture of Calm Onboarding
          </p>
          <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-teal-deep dark:text-white mt-2">
            {t('landing.howTitle')}
          </h2>
          <p className="text-sm sm:text-base text-muted-foreground mt-3">{t('landing.howSubtitle')}</p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            { num: '01', icon: Users, title: t('landing.how1Title'), desc: t('landing.how1Desc') },
            { num: '02', icon: ScanLine, title: t('landing.how2Title'), desc: t('landing.how2Desc') },
            { num: '03', icon: FileCheck2, title: t('landing.how3Title'), desc: t('landing.how3Desc') },
            { num: '04', icon: WifiOff, title: t('landing.how4Title'), desc: t('landing.how4Desc') },
          ].map((step) => {
            const Icon = step.icon;
            return (
              <Card key={step.num} className="p-6 flex flex-col gap-3.5 hover:shadow-soft transition-shadow">
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-teal-soft text-teal-deep dark:bg-teal-deep dark:text-mint">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="text-2xl font-extrabold text-teal-deep/15 dark:text-mint/20">{step.num}</span>
                </div>
                <h3 className="text-base font-extrabold text-teal-deep dark:text-white">{step.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{step.desc}</p>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Interactive Validation Sandbox */}
      <section className="bg-teal-soft/55 dark:bg-[#092425] border-y border-border py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-4">
            <Badge variant="teal">Interactive Sandbox</Badge>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-teal-deep dark:text-white tracking-tight">
              {t('landing.interactiveTitle')}
            </h2>
            <p className="text-sm sm:text-base text-ink/80 dark:text-mint/85">
              {t('landing.interactiveSubtitle')}
            </p>
            <div className="space-y-3 pt-2">
              {[
                {
                  id: 'toggle-dob',
                  label: 'Simulate birth year mismatch (1986 vs 1985)',
                  checked: dobMismatch,
                  set: setDobMismatch,
                },
                {
                  id: 'toggle-guardian',
                  label: 'Simulate minor nominee missing guardian',
                  checked: minorMissingGuardian,
                  set: setMinorMissingGuardian,
                },
                {
                  id: 'toggle-blur',
                  label: 'Simulate blurry document capture',
                  checked: blurryDoc,
                  set: setBlurryDoc,
                },
              ].map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between gap-4 rounded-xl border border-border bg-white px-4 py-3 dark:bg-[#0D3031]"
                >
                  <label htmlFor={row.id} className="text-sm font-semibold text-teal-deep dark:text-white cursor-pointer">
                    {row.label}
                  </label>
                  <ToggleSwitch id={row.id} checked={row.checked} onChange={row.set} label={row.label} />
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7">
            <Card className="p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-extrabold text-teal-deep dark:text-white">{t('validation.fixTitle')}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {previewIssues.length === 0
                      ? t('validation.emptyPassed')
                      : `${previewIssues.length} issue(s) flagged prior to submission`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] uppercase font-bold text-muted-foreground">Readiness</p>
                  <p className="text-2xl font-extrabold text-teal-deep dark:text-mint">{previewReadiness}/100</p>
                </div>
              </div>

              <ProgressBar value={previewReadiness} label="Simulated readiness score" />

              <div className="space-y-2.5">
                {previewIssues.length === 0 ? (
                  <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200">
                    <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span className="font-semibold">{t('validation.emptyPassed')}</span>
                  </div>
                ) : (
                  previewIssues.map((issue) => (
                    <div
                      key={issue.key}
                      className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/80 p-4 text-sm text-rose-950 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-100"
                    >
                      <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="flex-1 min-w-0">
                        <Badge variant={issue.severity === 'warning' ? 'orange' : 'danger'} className="mb-1.5">
                          {t(`validation.${issue.severity}`)}
                        </Badge>
                        <p className="font-semibold leading-snug">{issue.text}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">{t('landing.previewScoreNote')}</p>
            </Card>
          </div>
        </div>
      </section>

      {/* Accessibility & Security Two-Column */}
      <section id="accessibility" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 grid md:grid-cols-2 gap-8">
        <Card className="p-7 space-y-4">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-soft text-teal-deep dark:bg-teal-deep dark:text-mint">
            <Languages className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-2xl font-extrabold text-teal-deep dark:text-white">{t('landing.a11yTitle')}</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">{t('landing.a11ySubtitle')}</p>
          <ul className="space-y-2.5 text-sm font-medium text-ink dark:text-mint/90 pt-2">
            <li className="flex items-center gap-2.5"><Volume2 className="h-4 w-4 text-teal-primary dark:text-mint" />Browser speech synthesis with speed control & text fallback</li>
            <li className="flex items-center gap-2.5"><Contrast className="h-4 w-4 text-teal-primary dark:text-mint" />High-contrast, dark theme & dynamic text scaling</li>
            <li className="flex items-center gap-2.5"><Eye className="h-4 w-4 text-teal-primary dark:text-mint" />Reduced motion support & 44px minimum touch targets</li>
          </ul>
        </Card>

        <Card className="p-7 space-y-4">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-orange/25 text-teal-deep dark:bg-accent-orange/20 dark:text-accent-orange">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-2xl font-extrabold text-teal-deep dark:text-white">{t('landing.securityTitle')}</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">{t('landing.securitySubtitle')}</p>
          <ul className="space-y-2.5 text-sm font-medium text-ink dark:text-mint/90 pt-2">
            <li className="flex items-center gap-2.5"><ShieldCheck className="h-4 w-4 text-teal-primary dark:text-mint" />Encrypted DB fields & private storage outside public web root</li>
            <li className="flex items-center gap-2.5"><ScanLine className="h-4 w-4 text-teal-primary dark:text-mint" />Locally hosted Tesseract.js OCR — zero external AI uploads</li>
            <li className="flex items-center gap-2.5"><WifiOff className="h-4 w-4 text-teal-primary dark:text-mint" />No sensitive KYC cached in localStorage, IndexedDB, or SW</li>
          </ul>
        </Card>
      </section>

      {/* Synthetic Evaluation Snapshot */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <div className="rounded-3xl bg-teal-deep text-white p-7 sm:p-10 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <Badge variant="orange" className="border border-accent-orange/40 bg-accent-orange/20 text-accent-orange">
              <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
              Synthetic Benchmark · 24 Cases
            </Badge>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{t('landing.metricsTitle')}</h2>
            <p className="text-sm text-mint/85 leading-relaxed">{t('landing.metricsSubtitle')}</p>
            <p className="text-xs text-mint/70 leading-relaxed">{t('eval.disclaimer')}</p>
            <Button asChild variant="accent" size="md">
              <Link to="/evaluation">
                {t('landing.viewFullEval')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
          <div className="lg:col-span-6 grid grid-cols-2 gap-4">
            <div className="rounded-2xl bg-white/10 border border-white/15 p-5">
              <p className="text-xs uppercase font-bold tracking-wider text-mint/80">{t('eval.baseline')}</p>
              <p className="text-4xl font-extrabold mt-2">{baselineDet}<span className="text-lg text-mint/70">/{probTotal}</span></p>
              <p className="text-xs text-mint/75 mt-1">problematic cases flagged</p>
            </div>
            <div className="rounded-2xl bg-mint text-teal-deep p-5">
              <p className="text-xs uppercase font-bold tracking-wider text-teal-deep/80">{t('eval.pensionsetu')}</p>
              <p className="text-4xl font-extrabold mt-2">{psDet}<span className="text-lg text-teal-deep/65">/{probTotal}</span></p>
              <p className="text-xs text-teal-deep/80 mt-1">problematic cases flagged</p>
            </div>
            <div className="col-span-2 rounded-2xl bg-white/5 border border-white/10 p-4 text-xs text-mint/85 flex items-center justify-between gap-4">
              <span>Valid test cases passed with zero false positives</span>
              <strong className="text-white text-sm">8 / 8</strong>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-teal-deep dark:text-white tracking-tight text-center mb-8">
          {t('landing.faqTitle')}
        </h2>
        <div className="space-y-3">
          {faqs.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={faq.q} className="rounded-2xl border border-border bg-card overflow-hidden">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left font-bold text-teal-deep dark:text-white hover:bg-teal-soft/50 dark:hover:bg-white/5"
                >
                  <span className="text-sm sm:text-base">{faq.q}</span>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-sm text-muted-foreground leading-relaxed border-t border-border/60 pt-3">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-6">
        <div className="rounded-3xl border border-mint bg-gradient-to-br from-teal-soft via-white to-ivory p-8 sm:p-10 text-center space-y-4 dark:from-[#0C2F30] dark:via-[#0A2526] dark:to-[#081F20] dark:border-mint/25">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-teal-deep dark:text-white">{t('landing.ctaTitle')}</h2>
          <p className="text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto">{t('landing.ctaDesc')}</p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Button size="lg" variant="primary" onClick={launchGuidedDemo} disabled={launching}>
              {launching ? t('app.loading') : t('demo.launchDemo')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/demo">{t('landing.secondaryCta')}</Link>
            </Button>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
