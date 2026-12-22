import { describe, expect, it } from 'vitest';
import { bestMatch, matchCommand, matchYesNo, normalize, parseNumber, scoreLabel, type Target } from '@/lib/voiceCommands';
import en from '@/i18n/locales/en.json';
import te from '@/i18n/locales/te.json';
import hi from '@/i18n/locales/hi.json';

const target = (label: string, confirm = false): Target => ({ el: {} as HTMLElement, label, kind: 'action', confirm });

describe('what was said', () => {
  it('normalises punctuation, case and the danda', () => {
    expect(normalize('  Start, Pension-Registration!  ')).toBe('start pension registration');
    expect(normalize('आगे बढ़ें।')).toBe('आगे बढ़ें');
  });

  it('understands numbers in three languages', () => {
    expect(parseNumber('3')).toBe(3);
    expect(parseNumber('number two')).toBe(2);
    expect(parseNumber('మూడు')).toBe(3);
    expect(parseNumber('నంబర్ ఒకటి')).toBe(1);
    expect(parseNumber('तीन')).toBe(3);
    expect(parseNumber('नंबर ५')).toBe(5);
    expect(parseNumber('start registration')).toBeNull();
  });

  it('understands yes and no', () => {
    expect(matchYesNo('yes')).toBe('yes');
    expect(matchYesNo('అవును')).toBe('yes');
    expect(matchYesNo('हाँ जी')).toBe('yes');
    expect(matchYesNo('వద్దు')).toBe('no');
    expect(matchYesNo('नहीं')).toBe('no');
    expect(matchYesNo('maybe later')).toBeNull();
  });

  it('knows the commands that work everywhere, whole phrases only', () => {
    expect(matchCommand('What can I say?')).toBe('options');
    expect(matchCommand('ఏమి చెప్పాలి')).toBe('options');
    expect(matchCommand('क्या बोलूँ')).toBe('options');
    expect(matchCommand('తెలుగు')).toBe('lang:te');
    expect(matchCommand('Hindi')).toBe('lang:hi');
    expect(matchCommand('वापस')).toBe('back');
    expect(matchCommand('start pension registration')).toBeNull();
  });
});

describe('finding the button', () => {
  it('matches the real button labels in each language, with small mishearings', () => {
    expect(scoreLabel(en.home.primaryCta, en.home.primaryCta)).toBe(1);
    expect(scoreLabel('start the pension registrations', en.home.primaryCta)).toBeGreaterThan(0.6);
    expect(scoreLabel('please tap continue my application', en.home.secondaryCta)).toBe(1);
    // Familiar verb form for the polite one on the button.
    expect(scoreLabel('పెన్షన్ నమోదు ప్రారంభించు', te.home.primaryCta)).toBeGreaterThan(0.6);
    expect(scoreLabel('पेंशन पंजीकरण शुरू करो', hi.home.primaryCta)).toBeGreaterThan(0.6);
  });

  it('picks one button clearly, or offers the close ones', () => {
    for (const [locale, said] of [
      [en, 'start registration'],
      [te, te.home.primaryCta.split(' ').slice(0, 2).join(' ')],
      [hi, hi.home.primaryCta.replace(/ें$/, 'ो')],
    ] as const) {
      const targets = [target(locale.home.primaryCta), target(locale.home.secondaryCta), target(locale.nav.help)];
      const { best } = bestMatch([said], targets);
      expect(best?.target.label).toBe(locale.home.primaryCta);
    }

    const { best, close } = bestMatch(['application'], [target('Continue my application'), target('Track my application')]);
    expect(best).toBeNull();
    expect(close.map((m) => m.target.label)).toEqual(['Continue my application', 'Track my application']);
  });

  it('does not guess when nothing is close', () => {
    expect(bestMatch(['weather today'], [target('Sign in'), target('Help')])).toEqual({ best: null, close: [] });
  });
});
