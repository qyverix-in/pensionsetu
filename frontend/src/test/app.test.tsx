import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { parseSpecimenText, normalizeDobToIso } from '@/services/ocrService';
import { askSetuAssistant } from '@/services/assistantKb';
import { calculateAge } from '@/lib/utils';
import { BrandMark } from '@/components/BrandMark';

describe('OCR parser & normalization', () => {
  it('normalizes DD/MM/YYYY specimen DOB to ISO format', () => {
    expect(normalizeDobToIso('15/08/1985')).toBe('1985-08-15');
    expect(normalizeDobToIso('22-04-1990')).toBe('1990-04-22');
  });

  it('extracts Lakshmi specimen fields accurately from OCR text', () => {
    const sample = `
      PENSIONSETU DEMO SPECIMEN
      NAME
      Lakshmi Narayanan
      DATE OF BIRTH
      15/08/1985
      GENDER
      Female
      DEMO ID NUMBER
      DEMO-ID-0001
      ADDRESS
      Flat 304, Lotus Residency, Jubilee Hills
      Hyderabad, Telangana
      PIN: 500033
    `;
    const parsed = parseSpecimenText(sample, 92);
    expect(parsed.extractedFields.full_name).toBe('Lakshmi Narayanan');
    expect(parsed.extractedFields.dob).toBe('1985-08-15');
    expect(parsed.extractedFields.gender).toBe('Female');
    expect(parsed.extractedFields.demo_id).toBe('DEMO-ID-0001');
    expect(parsed.extractedFields.pin_code).toBe('500033');
  });
});

describe('Setu Assistant local KB', () => {
  it('answers DOB mismatch questions in English, Telugu, and Hindi', () => {
    expect(askSetuAssistant('Why is DOB mismatch shown?', 'en')).toContain('Fix Before Submitting');
    expect(askSetuAssistant('DOB mismatch', 'te')).toContain('సమర్పించే ముందు సరిదిద్దండి');
    expect(askSetuAssistant('DOB mismatch', 'hi')).toContain('जमा करने से पहले सुधारें');
  });

  it('warns when a real-looking 12-digit ID is typed', () => {
    expect(askSetuAssistant('My id is 1234 5678 9012', 'en')).toContain('Privacy warning');
  });
});

describe('Utilities & brand mark', () => {
  it('calculates minor nominee age properly', () => {
    const minorAge = calculateAge('2016-09-12');
    expect(minorAge).not.toBeNull();
    expect(minorAge!).toBeLessThan(18);
  });

  it('renders original PensionSetu BrandMark wordmark', () => {
    render(<BrandMark />);
    expect(screen.getByText(/Demo Prototype/i)).toBeInTheDocument();
  });
});
