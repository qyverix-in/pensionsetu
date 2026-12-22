import { describe, expect, it } from 'vitest';
import { prepareForSpeech, rankVoices, splitForSpeech } from '@/services/speechService';

const voice = (name: string, lang: string, localService = true, isDefault = false) =>
  ({ name, lang, localService, default: isDefault, voiceURI: `${name}|${lang}` }) as SpeechSynthesisVoice;

describe('what the voice says', () => {
  it('spells out terms, amounts and dates the way a person says them', () => {
    expect(prepareForSpeech('Pay ₹1,000 to open your NPS account · KYC by OTP', 'en')).toBe(
      'Pay 1,000 rupees to open your N P S account, K Y C by O T P',
    );
    expect(prepareForSpeech('Born on 15/08/1962', 'en')).toBe('Born on 15 August 1962');
    expect(prepareForSpeech('PensionSetu', 'en')).toBe('Pension Setu');
  });

  it('uses Telugu and Hindi spellings inside Telugu and Hindi text', () => {
    expect(prepareForSpeech('మీ NPS ఖాతా ₹500', 'te')).toBe('మీ ఎన్ పీ ఎస్ ఖాతా 500 రూపాయలు');
    expect(prepareForSpeech('जन्म 01-01-1970, PRAN तैयार', 'hi')).toBe('जन्म 1 जनवरी 1970, प्रान तैयार');
  });

  it('leaves things that are not dates alone', () => {
    expect(prepareForSpeech('Readiness 15/100', 'en')).toBe('Readiness 15/100');
  });
});

describe('sentence-sized parts', () => {
  it('splits on sentence ends, including the Hindi danda, and merges tiny fragments', () => {
    expect(splitForSpeech('Step 3. Enter your name as on your bank passbook. Then press Save.')).toEqual([
      'Step 3. Enter your name as on your bank passbook.',
      'Then press Save.',
    ]);
    expect(splitForSpeech('पहला वाक्य है यहाँ पर। दूसरा वाक्य भी यहाँ है।')).toHaveLength(2);
  });

  it('never leaves a part longer than an engine can say in one go', () => {
    const long = Array.from({ length: 30 }, (_, i) => `item ${i}`).join(', ');
    for (const part of splitForSpeech(long, 80)) expect(part.length).toBeLessThanOrEqual(80);
  });
});

describe('choosing a voice', () => {
  const voices = [
    voice('eSpeak Telugu', 'te'),
    voice('Microsoft David', 'en-US', true, true),
    voice('Microsoft Shruti Online (Natural) - Telugu (India)', 'te-IN', false),
    voice('Google हिन्दी', 'hi-IN', false),
    voice('Microsoft Heera', 'en-IN'),
    voice('Microsoft Neerja Online (Natural) - English (India)', 'en-IN', false),
  ];

  it('prefers natural voices and Indian English', () => {
    expect(rankVoices(voices, 'en')[0].voice.name).toContain('Neerja');
    expect(rankVoices(voices, 'en').map((r) => r.voice.name)).toEqual([
      'Microsoft Neerja Online (Natural) - English (India)',
      'Microsoft Heera',
      'Microsoft David',
    ]);
    expect(rankVoices(voices, 'te')[0].voice.name).toContain('Shruti');
    expect(rankVoices(voices, 'hi')[0].voice.name).toBe('Google हिन्दी');
  });

  it('drops robotic voices and finds nothing rather than a wrong language', () => {
    expect(rankVoices(voices, 'te').some((r) => r.voice.name.includes('eSpeak'))).toBe(false);
    expect(rankVoices([voice('Microsoft David', 'en-US')], 'te')).toEqual([]);
  });
});
