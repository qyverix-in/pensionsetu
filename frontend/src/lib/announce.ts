/**
 * One polite and one assertive live region for the whole app, so screen readers hear page
 * changes, saved steps and errors without each component managing its own region.
 */
let polite: HTMLElement | null = null;
let assertive: HTMLElement | null = null;

function region(kind: 'polite' | 'assertive'): HTMLElement {
  const existing = kind === 'polite' ? polite : assertive;
  if (existing && document.body.contains(existing)) return existing;
  const el = document.createElement('div');
  el.setAttribute('aria-live', kind);
  el.setAttribute('aria-atomic', 'true');
  el.setAttribute('role', kind === 'polite' ? 'status' : 'alert');
  el.className = 'sr-only';
  el.dataset.announcer = kind;
  document.body.appendChild(el);
  if (kind === 'polite') polite = el;
  else assertive = el;
  return el;
}

export function announce(message: string, kind: 'polite' | 'assertive' = 'polite'): void {
  if (typeof document === 'undefined' || !message) return;
  const el = region(kind);
  // Clear first so the same message twice is still read.
  el.textContent = '';
  window.setTimeout(() => {
    el.textContent = message;
  }, 60);
}

/** Move focus to a page or step heading without scrolling past it or showing a ring for mouse users. */
export function focusHeading(el: HTMLElement | null): void {
  if (!el) return;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}
