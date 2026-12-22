import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Calculator } from 'lucide-react';
import { Card } from '@/components/ui/primitives';

const inr = (n: number, lang: string) =>
  new Intl.NumberFormat(lang === 'hi' ? 'hi-IN' : lang === 'te' ? 'te-IN' : 'en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(n));

interface Inputs {
  age: number;
  retireAge: number;
  monthly: number;
  stepUp: number; // % per year
  returnPct: number; // % per year
  annuityShare: number; // % of corpus used to buy the pension
  annuityRate: number; // % per year
  inflation: number; // % per year
}

/** Pure projection so it can be tested and reasoned about. Illustrative only. */
export function projectPension(i: Inputs) {
  const months = Math.max(0, (i.retireAge - i.age) * 12);
  const r = Math.pow(1 + i.returnPct / 100, 1 / 12) - 1;
  let corpus = 0;
  let invested = 0;
  let contribution = i.monthly;
  for (let m = 0; m < months; m++) {
    if (m > 0 && m % 12 === 0) contribution *= 1 + i.stepUp / 100;
    corpus = corpus * (1 + r) + contribution;
    invested += contribution;
  }
  const annuityCorpus = (corpus * i.annuityShare) / 100;
  const lumpSum = corpus - annuityCorpus;
  const monthlyPension = (annuityCorpus * i.annuityRate) / 100 / 12;
  const deflator = Math.pow(1 + i.inflation / 100, months / 12);
  return {
    years: months / 12,
    invested,
    corpus,
    growth: Math.max(0, corpus - invested),
    lumpSum,
    monthlyPension,
    monthlyPensionToday: monthlyPension / deflator,
    corpusToday: corpus / deflator,
  };
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
  hint?: string;
}) {
  const id = useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-bold text-teal-deep dark:text-white">
          {label}
        </label>
        <output htmlFor={id} className="text-base font-extrabold text-teal-primary dark:text-mint">
          {display}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-2 h-11 w-full cursor-pointer accent-teal-700"
        aria-valuetext={display}
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function PensionCalculator() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language?.slice(0, 2) || 'en';
  const [showMore, setShowMore] = useState(false);
  const [v, setV] = useState<Inputs>({
    age: 30,
    retireAge: 60,
    monthly: 2000,
    stepUp: 5,
    returnPct: 8,
    annuityShare: 40,
    annuityRate: 6,
    inflation: 6,
  });
  const set = (patch: Partial<Inputs>) =>
    setV((prev) => {
      const next = { ...prev, ...patch };
      if (next.retireAge <= next.age) next.retireAge = Math.min(75, next.age + 1);
      return next;
    });

  const out = useMemo(() => projectPension(v), [v]);
  const growthPct = out.corpus > 0 ? Math.round((out.growth / out.corpus) * 100) : 0;

  return (
    <Card className="p-5 sm:p-6 space-y-5" id="calculator">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-soft text-teal-deep dark:bg-teal-deep dark:text-mint">
          <Calculator className="h-6 w-6" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-xl font-extrabold text-teal-deep dark:text-white">{t('calc.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('calc.subtitle')}</p>
        </div>
      </div>

      <div role="note" className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
        {t('calc.notGuaranteed')}
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <Slider label={t('calc.age')} value={v.age} min={18} max={70} step={1} display={t('calc.years', { n: v.age })} onChange={(age) => set({ age })} />
        <Slider
          label={t('calc.monthly')}
          value={v.monthly}
          min={500}
          max={50000}
          step={500}
          display={inr(v.monthly, lang)}
          onChange={(monthly) => set({ monthly })}
        />
        <Slider
          label={t('calc.retireAge')}
          value={v.retireAge}
          min={Math.max(60, v.age + 1)}
          max={75}
          step={1}
          display={t('calc.years', { n: v.retireAge })}
          onChange={(retireAge) => set({ retireAge })}
        />
        <Slider
          label={t('calc.return')}
          value={v.returnPct}
          min={4}
          max={12}
          step={0.5}
          display={`${v.returnPct}%`}
          onChange={(returnPct) => set({ returnPct })}
          hint={t('calc.returnHint')}
        />
      </div>

      <button
        type="button"
        aria-expanded={showMore}
        onClick={() => setShowMore((s) => !s)}
        className="inline-flex min-h-[44px] items-center text-base font-bold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm underline-offset-4 dark:text-paper"
      >
        {showMore ? t('calc.fewer') : t('calc.more')}
      </button>

      {showMore && (
        <div className="grid gap-5 md:grid-cols-2">
          <Slider label={t('calc.stepUp')} value={v.stepUp} min={0} max={10} step={1} display={`${v.stepUp}%`} onChange={(stepUp) => set({ stepUp })} hint={t('calc.stepUpHint')} />
          <Slider label={t('calc.annuityShare')} value={v.annuityShare} min={40} max={100} step={5} display={`${v.annuityShare}%`} onChange={(annuityShare) => set({ annuityShare })} hint={t('calc.annuityShareHint')} />
          <Slider label={t('calc.annuityRate')} value={v.annuityRate} min={4} max={8} step={0.5} display={`${v.annuityRate}%`} onChange={(annuityRate) => set({ annuityRate })} />
          <Slider label={t('calc.inflation')} value={v.inflation} min={3} max={8} step={0.5} display={`${v.inflation}%`} onChange={(inflation) => set({ inflation })} hint={t('calc.inflationHint')} />
        </div>
      )}

      <div aria-live="polite" className="rounded-2xl bg-teal-deep p-5 text-white dark:bg-[#1B1A18]">
        <p className="text-sm font-semibold text-mint">{t('calc.resultLead', { years: out.years })}</p>
        <p className="mt-1 text-3xl font-extrabold">{inr(out.monthlyPension, lang)} <span className="text-base font-semibold text-mint">{t('calc.perMonth')}</span></p>
        <p className="text-sm text-mint/90">{t('calc.todayMoney', { amount: inr(out.monthlyPensionToday, lang) })}</p>

        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-mint/80">{t('calc.invested')}</dt>
            <dd className="text-lg font-bold">{inr(out.invested, lang)}</dd>
          </div>
          <div>
            <dt className="text-mint/80">{t('calc.corpus')}</dt>
            <dd className="text-lg font-bold">{inr(out.corpus, lang)}</dd>
          </div>
          <div>
            <dt className="text-mint/80">{t('calc.lumpSum')}</dt>
            <dd className="text-lg font-bold">{inr(out.lumpSum, lang)}</dd>
          </div>
          <div>
            <dt className="text-mint/80">{t('calc.growth')}</dt>
            <dd className="text-lg font-bold">{growthPct}%</dd>
          </div>
        </dl>

        <div className="mt-4" aria-hidden="true">
          <div className="flex h-3 overflow-hidden rounded-full bg-white/15">
            <div className="bg-mint" style={{ width: `${100 - growthPct}%` }} />
            <div className="bg-accent-orange" style={{ width: `${growthPct}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-xs text-mint/85">
            <span>{t('calc.legendYou')}</span>
            <span>{t('calc.legendGrowth')}</span>
          </div>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">{t('calc.footnote')}</p>
    </Card>
  );
}
