import { detectSensitiveParamKey, redactSensitiveText } from '@bug-repro/shared';
import type { LocatorCandidate, RawActionEvent } from '@bug-repro/shared';

export type Action = Pick<RawActionEvent, 'type' | 'value' | 'isMasked' | 'paramKey' | 'note' | 'candidates'>;

function text(node: Element | undefined): string {
  return node?.textContent?.trim().replace(/\s+/g, ' ') ?? '';
}

function label(el: Element): string {
  return el.getAttribute('aria-label')?.trim() ||
    (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
      ? text(el.labels?.[0]) : '');
}

function role(el: Element): string {
  return el.getAttribute('role') || (el.matches('button, input[type=submit], input[type=button]')
    ? 'button' : el.matches('a[href]') ? 'link' : '');
}

function candidates(el: Element): LocatorCandidate[] {
  const result: LocatorCandidate[] = [];
  function add(candidate: LocatorCandidate) {
    if (!redactSensitiveText(candidate.value).redacted && !redactSensitiveText(candidate.roleName ?? '').redacted) {
      result.push(candidate);
    }
  }
  function byAttribute(strategy: 'testid' | 'id', attr: string) {
    const value = el.getAttribute(attr);
    if (value) {
      const matchCount = document.querySelectorAll('[' + attr + '="' + CSS.escape(value) + '"]').length;
      add({ strategy, value, matchCount });
    }
  }
  byAttribute('testid', 'data-testid');
  const value = role(el);
  const roleName = label(el) || text(el);
  if (value && roleName) {
    const nodes = document.querySelectorAll('button, a[href], [role], input[type=submit], input[type=button]');
    const matchCount = [...nodes].filter(n => role(n) === value && (label(n) || text(n)) === roleName).length;
    add({ strategy: 'role', value, roleName, matchCount });
  }
  const name = label(el);
  if (name) {
    const nodes = document.querySelectorAll('input, textarea, select, [aria-label]');
    const matchCount = [...nodes].filter(n => label(n) === name).length;
    add({ strategy: 'label', value: name, matchCount });
  }
  byAttribute('id', 'id');
  const fieldName = el.getAttribute('name');
  const css = el.localName + (fieldName ? '[name="' + CSS.escape(fieldName) + '"]' : '');
  add({ strategy: 'css', value: css, matchCount: document.querySelectorAll(css).length });
  return result;
}

export function readAction(event: Event): Action | undefined {
  const el = event.target;
  if (!(el instanceof Element) || el.closest('[data-recorder-ignore]')) return;
  if (event.type === 'click') {
    const target = el.closest('button, a[href], [role=button], input[type=button], input[type=submit], [data-testid]') ?? el;
    if (el.closest('label, select, textarea, option, input:not([type=button]):not([type=submit])')) return;
    return { type: 'click', candidates: candidates(target) };
  }
  if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return;
  const locators = candidates(el);
  if (el instanceof HTMLInputElement && ['checkbox', 'radio'].includes(el.type)) {
    return { type: 'check', candidates: locators, value: el.checked };
  }
  if (el.type === 'file' || el.type === 'select-multiple') {
    return { type: 'unsupported', candidates: locators, note: el.type };
  }
  const type = el instanceof HTMLSelectElement ? 'select' : 'fill';
  const paramKey = detectSensitiveParamKey({
    type: el.type, autocomplete: el.autocomplete, name: el.name, id: el.id,
    testId: el.dataset.testid ?? '', label: label(el), hasMaskAttribute: !!el.closest('[data-repro-mask]')
  });
  if (paramKey) return { type, candidates: locators, isMasked: true, paramKey };
  return { type, candidates: locators, value: el.value };
}
