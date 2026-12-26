import { detectPersonalParamKey, detectSensitiveParamKey, redactSensitiveText } from '@bug-repro/shared';
import type { LocatorCandidate, RawActionEvent } from '@bug-repro/shared';

export type Action = Pick<RawActionEvent, 'type' | 'value' | 'isMasked' | 'paramKey' | 'note' | 'candidates'>;

export interface ActionOptions {
  /** CSS selector of text fields whose typed values are safe to store. All others are masked. */
  recordValues?: string;
}

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const buttons = 'button, a[href], [role=button], input[type=button], input[type=submit]';
const fields = 'label, select, textarea, option, input:not([type=button]):not([type=submit])';
// These controls report their result through a change event, so their keys carry no extra information.
const nonText = ['checkbox', 'radio', 'range', 'color', 'file', 'date', 'time', 'month', 'week', 'datetime-local', 'number'];

// Only these roles take their name from their content. A dialog, for example, does not.
const namedByContent = ['button', 'cell', 'checkbox', 'columnheader', 'gridcell', 'heading', 'link', 'menuitem', 'menuitemcheckbox',
  'menuitemradio', 'option', 'radio', 'row', 'rowheader', 'switch', 'tab', 'tooltip', 'treeitem'];

function text(node: Element | undefined): string {
  return node?.textContent?.trim().replace(/\s+/g, ' ') ?? '';
}

function isField(el: Element | undefined): el is Field {
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
}

function isTextInput(el: Element | undefined): el is HTMLInputElement {
  return el instanceof HTMLInputElement && !nonText.includes(el.type) && !['button', 'submit', 'reset', 'image'].includes(el.type);
}

function label(el: Element): string {
  return el.getAttribute('aria-label')?.trim() || (isField(el) ? text(el.labels?.[0]) : '');
}

function role(el: Element): string {
  return el.getAttribute('role') || (el.matches('button, input[type=submit], input[type=button]')
    ? 'button' : el.matches('a[href]') ? 'link' : '');
}

/** Document and open shadow roots. Playwright locators search the same set. */
function searchRoots() {
  const roots: (Document | ShadowRoot)[] = [document];
  for (const root of roots) {
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) roots.push(el.shadowRoot);
  }
  return roots;
}

function closest(el: Element, selector: string): Element | undefined {
  for (let node: Element | undefined = el; node;) {
    const found = node.closest(selector);
    if (found) return found;
    const root = node.getRootNode();
    node = root instanceof ShadowRoot ? root.host : undefined;
  }
  return undefined;
}

function candidates(el: Element): LocatorCandidate[] {
  const roots = searchRoots();
  const all = (selector: string) => roots.flatMap(root => [...root.querySelectorAll(selector)]);
  const result: LocatorCandidate[] = [];
  function add(candidate: LocatorCandidate) {
    if (!redactSensitiveText(candidate.value).redacted && !redactSensitiveText(candidate.roleName ?? '').redacted) {
      result.push(candidate);
    }
  }
  function byAttribute(strategy: 'testid' | 'id', attr: string) {
    const value = el.getAttribute(attr);
    if (value) add({ strategy, value, matchCount: all('[' + attr + '="' + CSS.escape(value) + '"]').length });
  }
  byAttribute('testid', 'data-testid');
  const editable = (el as HTMLElement).isContentEditable;
  const value = role(el);
  // The text of an editor is what the user typed, never a name for it.
  const roleName = label(el) ||
    (editable || !namedByContent.includes(value) || el.querySelector('[contenteditable]') ? '' : text(el));
  if (value && roleName) {
    const matchCount = all('button, a[href], [role], input[type=submit], input[type=button]')
      .filter(n => role(n) === value && (label(n) || text(n)) === roleName).length;
    add({ strategy: 'role', value, roleName, matchCount });
  }
  const name = label(el);
  if (name) {
    const matchCount = all('input, textarea, select, [aria-label]').filter(n => label(n) === name).length;
    add({ strategy: 'label', value: name, matchCount });
  }
  byAttribute('id', 'id');
  const fieldName = el.getAttribute('name');
  const css = el.localName + (fieldName ? '[name="' + CSS.escape(fieldName) + '"]' : '');
  add({ strategy: 'css', value: css, matchCount: all(css).length });
  return result;
}

const unsupported = (note: string): Action => ({ type: 'unsupported', candidates: [], note });

/** Playwright name of a pressed key, or undefined when the key only edits text or controls the browser. */
function keyName(event: KeyboardEvent): string | undefined {
  const key = event.key === ' ' ? 'Space' : event.key;
  if (event.ctrlKey || event.metaKey || event.altKey) {
    if (event.getModifierState('AltGraph')) return undefined;
    const command = event.ctrlKey || event.metaKey;
    if (command && !event.altKey && /^[acvxyzrtwnl]$/i.test(key)) return undefined;
    if (!/^(?:[a-z0-9/.,]|Enter|Space|Delete|Backspace|Arrow(?:Up|Down|Left|Right))$/i.test(key)) return undefined;
    return [...(command ? ['ControlOrMeta'] : []), ...(event.altKey ? ['Alt'] : []), ...(event.shiftKey ? ['Shift'] : []),
      key.length === 1 ? key.toLowerCase() : key].join('+');
  }
  return /^(?:Escape|Enter|Space|Delete|Backspace|Arrow(?:Up|Down|Left|Right)|F(?:[1-46-9]|1[01]))$/.test(key) ? key : undefined;
}

export function observeActions(signal: AbortSignal, record: (action: Action) => void, options: ActionOptions) {
  // Last known values, kept in memory only, to detect text that has no change event yet.
  const known = new WeakMap<Element, string>();
  const flushed = new WeakMap<Element, string>();
  const observed = new WeakSet<ShadowRoot>();
  let pendingEnter: { event: KeyboardEvent; el: Element; value: string } | undefined;

  const elements = (event: Event) => event.composedPath().filter((node): node is Element => node instanceof Element);
  const ignored = (path: Element[]) => !path.length || path.some(el => el.matches('[data-recorder-ignore]'));
  // composedPath runs from the target outwards, so the last editable element is the editor itself.
  const editor = (path: Element[]) => path.filter(el => (el as HTMLElement).isContentEditable).at(-1);
  const read = (el: Element) => isField(el) ? el.value : (el as HTMLElement).innerText.replace(/\n$/, '');

  function typed(el: Element, value: string): Action {
    const type = el instanceof HTMLSelectElement ? 'select' : 'fill';
    const base = { type, candidates: candidates(el) } as const;
    const hint = {
      type: el instanceof HTMLInputElement ? el.type : '', autocomplete: el.getAttribute('autocomplete') ?? '',
      name: el.getAttribute('name') ?? '', id: el.id, testId: el.getAttribute('data-testid') ?? '', label: label(el),
      hasMaskAttribute: !!closest(el, '[data-repro-mask]')
    };
    // Clearing a field reveals nothing and cannot be expressed as a required parameter.
    if (value === '') return { ...base, value, isMasked: false };
    const sensitive = detectSensitiveParamKey(hint);
    if (sensitive) return { ...base, isMasked: true, paramKey: sensitive };
    const allowed = type === 'select' || (el instanceof HTMLInputElement && ['range', 'color'].includes(el.type)) ||
      closest(el, '[data-repro-record]') || (options.recordValues && el.matches(options.recordValues));
    if (allowed) return { ...base, value, isMasked: false };
    return { ...base, isMasked: true, paramKey: detectPersonalParamKey(hint) ?? 'INPUT' };
  }

  function commit(el: Element, value = read(el)) {
    if (value === known.get(el)) return;
    known.set(el, value);
    flushed.set(el, value);
    const action = typed(el, value);
    if (!isField(el) && el.querySelector('b, strong, i, em, u, a, img, ul, ol, table')) {
      action.note = 'Định dạng trong ô soạn thảo không được ghi';
    }
    record(action);
  }

  function onChange(event: Event) {
    const path = elements(event);
    const el = path[0];
    if (ignored(path) || !isField(el)) return;
    if (el instanceof HTMLInputElement && ['checkbox', 'radio'].includes(el.type)) {
      record(closest(el, '[data-repro-mask]') ? { ...unsupported('Lựa chọn đã được che'), candidates: candidates(el) }
        : { type: 'check', candidates: candidates(el), value: el.checked });
      return;
    }
    if (el.type === 'file' || el.type === 'select-multiple') {
      record({ ...unsupported(el.type), candidates: candidates(el) });
      return;
    }
    // Enter already stored this value, because the change event arrives after the key.
    const repeated = flushed.get(el) === el.value;
    flushed.delete(el);
    known.set(el, el.value);
    if (!repeated) record(typed(el, el.value));
  }

  function onClick(event: Event) {
    const path = elements(event);
    if (ignored(path)) return;
    const control = path.find(el => el.matches(buttons + ', ' + fields));
    if (control && !control.matches(buttons)) return;
    const target = control ?? editor(path) ?? path.find(el => el.matches('[data-testid]')) ?? path[0]!;
    record({ type: 'click', candidates: candidates(target) });
  }

  function press(el: Element | undefined, value: string) {
    record({ type: 'press', value, candidates: el && el !== document.body && el !== document.documentElement ? candidates(el) : [] });
  }

  function onKey(event: KeyboardEvent) {
    pendingEnter = undefined;
    const path = elements(event);
    if (ignored(path) || event.isComposing || event.repeat) return;
    const key = keyName(event);
    const command = event.ctrlKey || event.metaKey || event.altKey;
    const el = path[0]!;
    const edited = editor(path) ?? (isField(el) ? el : undefined);
    if (edited) {
      if (!key || (['Space', 'Delete', 'Backspace', 'ArrowLeft', 'ArrowRight'].includes(key))) return;
      const single = isTextInput(edited);
      if (!command && key.startsWith('Arrow') && !single) return;
      if (key === 'Enter') {
        if (isField(edited) && !single && !(edited instanceof HTMLTextAreaElement)) return;
        const submit = single && [...(edited.form?.elements ?? [])].some(item => item.matches('button:not([type=button]):not([type=reset]), input[type=submit]'));
        if (!single || submit) {
          // The browser inserts a line or clicks the submit button, unless the page handles the key.
          pendingEnter = { event, el: edited, value: read(edited) };
          if (submit) commit(edited);
          return;
        }
      }
      if (!(edited instanceof HTMLSelectElement) && (single || !isField(edited) || edited instanceof HTMLTextAreaElement)) commit(edited);
      press(edited, key);
      return;
    }
    // Enter and Space on a control produce a click event.
    if (key && ['Enter', 'Space'].includes(key) && path.some(item => item.matches(buttons + ', summary'))) return;
    if (key) press(el, key);
    // Characters typed outside a field may still be private text, so note only that a key was pressed.
    else if (!command && [...event.key].length === 1) record(unsupported('Phím ký tự ngoài ô nhập'));
  }

  function afterKey(event: KeyboardEvent) {
    if (pendingEnter?.event !== event) return;
    const { el, value } = pendingEnter;
    pendingEnter = undefined;
    if (!event.defaultPrevented) return;
    commit(el, value);
    press(el, 'Enter');
    known.set(el, read(el));
  }

  function onFocus(event: Event) {
    const path = elements(event);
    const el = editor(path) ?? path[0];
    if (!el || !(isField(el) || (el as HTMLElement).isContentEditable)) return;
    if (event.type === 'focusin') known.set(el, read(el));
    else if (!isField(el) && !ignored(path)) commit(el);
  }

  // Change events stay inside a shadow tree, so listen there once the user reaches it.
  function reach(event: Event) {
    for (const node of event.composedPath()) {
      if (!(node instanceof ShadowRoot) || observed.has(node)) continue;
      observed.add(node);
      node.addEventListener('change', onChange, { capture: true, signal });
    }
  }

  const capture = { capture: true, signal };
  for (const type of ['pointerdown', 'click', 'focusin', 'keydown']) document.addEventListener(type, reach, capture);
  document.addEventListener('click', onClick, capture);
  document.addEventListener('change', event => {
    // A shadow root listener has handled its own events, which are not composed.
    onChange(event);
  }, capture);
  document.addEventListener('focusin', onFocus, capture);
  document.addEventListener('focusout', onFocus, capture);
  document.addEventListener('keydown', event => onKey(event as KeyboardEvent), capture);
  window.addEventListener('keydown', event => afterKey(event as KeyboardEvent), { signal });
  for (const [type, note] of [['dragstart', 'Kéo thả'], ['contextmenu', 'Menu chuột phải']] as const) {
    document.addEventListener(type, event => { if (!ignored(elements(event))) record(unsupported(note)); }, capture);
  }
  window.addEventListener('blur', () => setTimeout(() => {
    const frame = document.activeElement;
    if (!signal.aborted && frame instanceof HTMLIFrameElement && !closest(frame, '[data-recorder-ignore]')) {
      record(unsupported('Thao tác trong iframe'));
    }
  }), { signal });

  /** Store text that is still being edited when recording stops. */
  return function flush() {
    let el: Element | null | undefined = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    if (!el || !known.has(el) || closest(el, '[data-recorder-ignore]')) return;
    if (isTextInput(el) || el instanceof HTMLTextAreaElement || (el as HTMLElement).isContentEditable) commit(el);
  };
}
