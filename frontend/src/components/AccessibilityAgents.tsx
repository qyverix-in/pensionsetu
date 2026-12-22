import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAccessibility } from '@/contexts/AccessibilityContext';
import { announce, focusHeading } from '@/lib/announce';
import { speak } from '@/services/speechService';
import type { AppLang } from '@/types';

function pageHeading(): HTMLElement | null {
  return document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('h1');
}

function headingText(h: HTMLElement | null): string {
  return (h?.innerText ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Single-page apps are silent to screen readers when the route changes. On every page change
 * this sets the tab title, says the new page's heading, moves focus to it and starts at the top,
 * as a full page load would. The first load only sets the title.
 */
export function RouteAnnouncer() {
  const { pathname } = useLocation();
  const { i18n } = useTranslation();
  const first = useRef(true);

  useEffect(() => {
    let tries = 0;
    let timer = 0;
    const run = () => {
      const h1 = pageHeading();
      // Pages that load their data first show the heading a moment later.
      if (!h1 && tries++ < 20) {
        timer = window.setTimeout(run, 100);
        return;
      }
      const title = headingText(h1);
      document.title = title ? `${title} · PensionSetu` : 'PensionSetu';
      if (first.current) {
        first.current = false;
        return;
      }
      window.scrollTo({ top: 0 });
      if (title) announce(title);
      focusHeading(h1);
    };
    timer = window.setTimeout(run, 80);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  // A new language changes the heading text: keep the tab title in step.
  useEffect(() => {
    const id = window.setTimeout(() => {
      const title = headingText(pageHeading());
      if (title) document.title = `${title} · PensionSetu`;
    }, 120);
    return () => window.clearTimeout(id);
  }, [i18n.language]);

  return null;
}

const FIELD = 'input:not([type=hidden]), select, textarea, [role=switch], [role=radio], [role=checkbox], [role=combobox], [role=slider]';
const CONTROL = 'button, a[href], [role=button], [role=tab], summary';

function textOf(ids: string | null): string {
  if (!ids) return '';
  return ids
    .split(/\s+/)
    .map((id) => document.getElementById(id)?.innerText ?? '')
    .join(' ')
    .trim();
}

/**
 * Voice guidance for people who find reading hard (not a screen reader): when a question
 * gets focus or is tapped, say its label, hint and any problem with it; when an error appears,
 * say it. Never says what was typed or chosen: that could be overheard.
 */
export function VoiceAssist() {
  const { settings } = useAccessibility();
  const { t, i18n } = useTranslation();
  const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;

  useEffect(() => {
    if (!settings.voiceGuidance) return;
    const opts = { rate: settings.speechRate, voiceURI: settings.voices?.[lang], owner: 'assist' };
    let timer = 0;

    const describe = (el: HTMLElement): string => {
      const parts: string[] = [];
      const group = el.closest('fieldset')?.querySelector('legend')?.innerText;
      const radioLike = el.matches('[type=radio], [role=radio]');
      if (group && radioLike) parts.push(group);

      let name = el.getAttribute('aria-label') || textOf(el.getAttribute('aria-labelledby'));
      if (!name && 'labels' in el) {
        const labels = (el as HTMLInputElement).labels;
        if (labels?.length) name = Array.from(labels).map((l) => l.innerText).join(' ');
      }
      if (!name && el.matches(CONTROL)) name = el.innerText;
      if (!name) name = el.getAttribute('placeholder') || el.getAttribute('title') || '';
      if (name) parts.push(name.replace(/\s+/g, ' ').trim());

      if (el.matches('[role=switch], [role=checkbox], [type=checkbox]')) {
        const on = el.getAttribute('aria-checked') === 'true' || (el as HTMLInputElement).checked === true;
        parts.push(t(on ? 'voice.on' : 'voice.off'));
      } else if (radioLike) {
        const on = el.getAttribute('aria-checked') === 'true' || (el as HTMLInputElement).checked === true;
        parts.push(t(on ? 'voice.selected' : 'voice.notSelected'));
      }
      if (el.hasAttribute('required') || el.getAttribute('aria-required') === 'true') parts.push(t('voice.required'));
      if (el.getAttribute('aria-invalid') === 'true') parts.push(t('voice.invalid'));
      const description = textOf(el.getAttribute('aria-describedby'));
      if (description) parts.push(description);
      return parts.filter(Boolean).join('. ');
    };

    const onFocus = (e: FocusEvent) => {
      const el = e.target;
      if (!(el instanceof HTMLElement) || el.closest('[data-no-voice]')) return;
      const isField = el.matches(FIELD);
      // Buttons and links are read only when reached by keyboard; a tap already says what it did.
      const isControl = !isField && el.matches(CONTROL) && el.matches(':focus-visible');
      if (!isField && !isControl) return;
      const text = describe(el);
      if (!text) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void speak(text, lang, opts), 220);
    };

    const spoken = new WeakSet<Node>();
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (!(node instanceof HTMLElement)) return;
          const alerts = node.matches('[role=alert]') ? [node] : Array.from(node.querySelectorAll<HTMLElement>('[role=alert]'));
          for (const alert of alerts) {
            if (alert.dataset.announcer || spoken.has(alert)) continue;
            const text = alert.innerText.replace(/\s+/g, ' ').trim();
            if (!text) continue;
            spoken.add(alert);
            window.clearTimeout(timer);
            void speak(text, lang, opts);
          }
        });
      }
    });

    document.addEventListener('focusin', onFocus);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('focusin', onFocus);
      observer.disconnect();
    };
  }, [settings.voiceGuidance, settings.speechRate, settings.voices, lang, t]);

  return null;
}
