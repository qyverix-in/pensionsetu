import React, { createContext, useContext, useEffect, useState } from 'react';
import type { AccessibilitySettings } from '@/types';

const DEFAULT_SETTINGS: AccessibilitySettings = {
  fontScale: 1,
  highContrast: false,
  reducedMotion: false,
  assistedMode: false,
  speechRate: 0.95,
  darkMode: false,
  voiceGuidance: false,
};

interface A11yContextValue {
  settings: AccessibilitySettings;
  update: (patch: Partial<AccessibilitySettings>) => void;
  reset: () => void;
}

const A11yContext = createContext<A11yContextValue | null>(null);

export function AccessibilityProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AccessibilitySettings>(() => {
    try {
      // Only non-sensitive display/accessibility preferences are stored locally
      const raw = localStorage.getItem('ps_a11y');
      if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return DEFAULT_SETTINGS;
  });

  useEffect(() => {
    const html = document.documentElement;
    html.style.setProperty('--app-font-scale', String(settings.fontScale));
    html.classList.toggle('dark', settings.darkMode);
    html.classList.toggle('high-contrast', settings.highContrast);
    html.classList.toggle('reduced-motion', settings.reducedMotion);
    try {
      localStorage.setItem('ps_a11y', JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  const update = (patch: Partial<AccessibilitySettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const reset = () => setSettings(DEFAULT_SETTINGS);

  return (
    <A11yContext.Provider value={{ settings, update, reset }}>
      {children}
    </A11yContext.Provider>
  );
}

export function useAccessibility() {
  const ctx = useContext(A11yContext);
  if (!ctx) throw new Error('useAccessibility must be used inside AccessibilityProvider');
  return ctx;
}
