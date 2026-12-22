import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { parseDocumentText, normalizeDobToIso } from '@/services/ocrService';
import { askSetuAssistant } from '@/services/assistantKb';
import { calculateAge } from '@/lib/utils';
import { BrandMark } from '@/components/BrandMark';

describe('OCR parser & normalization', () => {
  it('normalizes DD/MM/YYYY DOB to ISO format', () => {
    expect(normalizeDobToIso('15/08/1985')).toBe('1985-08-15');
    expect(normalizeDobToIso('22-04-1990')).toBe('1990-04-22');
  });

  it('extracts identity fields from OCR text', () => {
    const text = `
      INCOME TAX DEPARTMENT
      NAME
      Asha Verma
      DATE OF BIRTH
      12/04/1988
      GENDER
      Female
      PERMANENT ACCOUNT NUMBER
      ABCPV1234K
      ADDRESS
      12 MG Road, Hyderabad
      Telangana
      PIN: 500001
    `;
    const parsed = parseDocumentText(text, 92);
    expect(parsed.extractedFields.full_name).toBe('Asha Verma');
    expect(parsed.extractedFields.dob).toBe('1988-04-12');
    expect(parsed.extractedFields.gender).toBe('Female');
    expect(parsed.extractedFields.id_number).toBe('ABCPV1234K');
    expect(parsed.extractedFields.pin_code).toBe('500001');
  });

  it('never keeps a full Aadhaar number, only the last four digits', () => {
    const parsed = parseDocumentText('NAME\nAsha Verma\n2345 6789 0123', 90);
    expect(parsed.extractedFields.id_number).toBe('XXXX XXXX 0123');
    expect(JSON.stringify(parsed)).not.toContain('2345');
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
    const { container } = render(<BrandMark />);
    // "Pension" in ink, "Setu" in vermilion, read as one word.
    expect(container.textContent).toBe('PensionSetu');
    expect(screen.getByText('Setu')).toHaveClass('text-verm');
    expect(screen.queryByText(/demo/i)).not.toBeInTheDocument();
  });
});
