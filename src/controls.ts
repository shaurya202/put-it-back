import { same, type Change, type Locator, type Value } from './model';

const dropdownSelector = '[role="combobox"][aria-expanded],[aria-haspopup="listbox"][aria-expanded]';
const editableSelector = '[contenteditable]:not([contenteditable="false"])';
const candidate = 'input,textarea,select,[role="switch"],[role="checkbox"],[role="radio"],[role="slider"],button[aria-pressed],'
  + dropdownSelector + ',' + editableSelector;
const excluded = new Set(['password', 'hidden', 'file', 'button', 'submit', 'reset', 'image']);
const sensitive = '[data-sensitive]:not([data-sensitive="false"]),[data-private]:not([data-private="false"]),[data-put-it-back-ignore],[data-1p-ignore],[data-lpignore="true"]';
const secret = /password|passwd|passphrase|secret|token|api[ _-]?key|private[ _-]?key|credit[ _-]?card|security[ _-]?code|\b(?:otp|cvc|cvv|pin|ssn)\b/i;

export function isDropdown(el: HTMLElement): boolean {
  return el.matches(dropdownSelector) && !el.matches('input,textarea,select') && !el.isContentEditable;
}

export function isEditor(el: HTMLElement): boolean {
  return el.isContentEditable && !el.parentElement?.isContentEditable;
}

function masked(el: HTMLElement): boolean {
  return Boolean(el.closest(sensitive));
}

export function dropdownList(el: HTMLElement): HTMLElement | undefined {
  const ids = [el.getAttribute('aria-controls'), el.getAttribute('aria-owns')].filter(Boolean).join(' ').split(/\s+/);
  for (const id of ids) {
    const controlled = id ? document.getElementById(id) : null;
    const list = controlled?.matches('[role="listbox"]') ? controlled : controlled?.querySelector<HTMLElement>('[role="listbox"]');
    if (list && !masked(list) && list.getAttribute('aria-multiselectable') !== 'true') return list;
  }
}

export function dropdownTarget(event: Event, active?: HTMLElement): HTMLElement | undefined {
  const el = event.target;
  if (!(el instanceof HTMLElement) || masked(el)) return;
  const list = el.closest<HTMLElement>('[role="listbox"]');
  if (!list || list.getAttribute('aria-multiselectable') === 'true') return;
  if (active && eligible(active) && dropdownList(active) === list) return active;
  return controls().find(control => isDropdown(control) && dropdownList(control) === list);
}

function clean(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 160);
}

function labelText(label: Element | null, control: HTMLElement): string {
  if (!label) return '';
  const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (!control.contains(text) && !text.parentElement?.closest(sensitive)) parts.push(text.textContent ?? '');
  }
  return parts.join(' ');
}

function labelFor(el: HTMLElement): string {
  const references = el.getAttribute('aria-labelledby')?.trim().split(/\s+/) ?? [];
  const named = references.map(id => document.getElementById(id)?.textContent ?? '').join(' ');
  const labels = 'labels' in el ? Array.from((el as HTMLInputElement).labels ?? [], label => label.textContent).join(' ') : '';
  const nearby = labelText(el.closest('label'), el)
    || (el.previousElementSibling?.matches('label') ? el.previousElementSibling.textContent : '');
  return clean(named.trim() || el.getAttribute('aria-label') || labels.trim() || nearby
    || el.getAttribute('placeholder') || el.title || (el instanceof HTMLButtonElement && !isDropdown(el) ? el.textContent : '') || '');
}

export function eligible(el: unknown): el is HTMLElement {
  if (!(el instanceof HTMLElement) || !el.matches(candidate) || masked(el)) return false;
  if (el instanceof HTMLInputElement && excluded.has(el.type)) return false;
  if (el.matches(editableSelector) && !isEditor(el)) return false;
  if ((isEditor(el) || isDropdown(el)) && el.querySelector(sensitive + ',input[type="password"]')) return false;
  const autocomplete = el.getAttribute('autocomplete') ?? '';
  if (/(?:password|one-time-code|cc-|webauthn)/i.test(autocomplete)) return false;
  return !secret.test([el.id, el.getAttribute('name'), labelFor(el), el.getAttribute('placeholder')].join(' '));
}

export function controls(): HTMLElement[] {
  return Array.from(document.querySelectorAll(candidate)).filter(eligible);
}

export function target(event: Event): HTMLElement | undefined {
  if (event.target instanceof HTMLElement && masked(event.target)) return;
  for (const node of event.composedPath()) {
    if (eligible(node) && node.getRootNode() === document) return node;
    if (node instanceof HTMLLabelElement && eligible(node.control)) return node.control;
  }
}

function kindFor(el: HTMLElement): string {
  if (el instanceof HTMLInputElement) return 'input:' + el.type;
  if (el instanceof HTMLSelectElement) return el.multiple ? 'select:multiple' : 'select';
  if (el instanceof HTMLTextAreaElement) return 'textarea';
  if (isEditor(el)) return 'contenteditable';
  if (isDropdown(el)) return 'aria-dropdown';
  return el.getAttribute('role') ?? 'pressed';
}

function ariaState(el: HTMLElement): string {
  return el.matches('[role="slider"]') ? 'aria-valuenow' : el.hasAttribute('aria-pressed') ? 'aria-pressed' : 'aria-checked';
}

export function read(el: HTMLElement): Value | undefined {
  if (el instanceof HTMLInputElement) {
    if (el.type === 'checkbox' || el.type === 'radio') return el.checked;
    return el.value;
  }
  if (el instanceof HTMLSelectElement && el.multiple) return Array.from(el.selectedOptions, option => option.value);
  if (el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) return el.value;
  if (isEditor(el)) return el.innerText;
  if (isDropdown(el)) return el.getAttribute('aria-valuetext') ?? el.innerText.trim();
  const value = el.getAttribute(ariaState(el));
  return value === null ? undefined : value === 'true' ? true : value === 'false' ? false : value;
}

export function describe(el: HTMLElement): Locator {
  const selectors = new Set<string>();
  const tag = el.localName;
  const name = el.getAttribute('name') ?? '';
  const add = (selector: string) => {
    if (document.querySelectorAll(selector).length === 1) selectors.add(selector);
  };
  for (const attribute of ['data-testid', 'data-test', 'data-qa', 'aria-label', 'name']) {
    const value = el.getAttribute(attribute);
    if (value) {
      const selector = tag + '[' + attribute + '=' + CSS.escape(value) + ']';
      if (el instanceof HTMLInputElement && el.type === 'radio' && el.value) {
        add(selector + '[value=' + CSS.escape(el.value) + ']');
      }
      add(selector);
    }
  }
  if (el.id) add(tag + '#' + CSS.escape(el.id));
  const path: string[] = [];
  for (let node: Element | null = el; node && node !== document.documentElement; node = node.parentElement) {
    const parent: Element | null = node.parentElement;
    if (!parent) break;
    const siblings = Array.from(parent.children).filter(sibling => sibling.localName === node?.localName);
    path.unshift(node.localName + ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')');
  }
  if (path.length) selectors.add('html > ' + path.join(' > '));
  return { selectors: [...selectors], label: labelFor(el), name, kind: kindFor(el) };
}

export function locate(locator: Locator): HTMLElement | undefined {
  const matches = (el: unknown): el is HTMLElement => eligible(el) && kindFor(el) === locator.kind
    && (!locator.name || el.getAttribute('name') === locator.name)
    && (!locator.label || labelFor(el) === locator.label);
  for (const selector of locator.selectors) {
    if (selector.startsWith('html >') && !locator.label) continue;
    const elements = document.querySelectorAll(selector);
    if (elements.length === 1 && matches(elements[0])) {
      if (selector.startsWith('html >') && controls().filter(matches).length !== 1) continue;
      return elements[0];
    }
  }
  if (locator.label || locator.name) {
    const elements = controls().filter(matches);
    if (elements.length === 1) return elements[0];
  }
}

export function disabled(el: HTMLElement): boolean {
  return el.matches(':disabled,[readonly]') || Boolean(el.closest('[aria-disabled="true"],[inert]'));
}

export function radioPeers(el: HTMLElement): HTMLElement[] {
  if (el instanceof HTMLInputElement && el.type === 'radio' && el.name) {
    return Array.from(document.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
      .filter(peer => peer !== el && peer.name === el.name && peer.form === el.form);
  }
  const group = el.getAttribute('role') === 'radio' && el.closest('[role="radiogroup"]');
  return group ? Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]')).filter(peer => peer !== el) : [];
}

function notify(el: HTMLElement): void {
  el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function setNative(proto: object, el: HTMLElement, property: string, value: Value): void {
  Object.getOwnPropertyDescriptor(proto, property)?.set?.call(el, value);
}

async function restoreDropdown(el: HTMLElement, before: string): Promise<void> {
  const key = (target: HTMLElement, name: string) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  const tick = () => new Promise(resolve => setTimeout(resolve, 25));
  const opened = el.getAttribute('aria-expanded') !== 'true';
  if (opened) {
    key(el, 'ArrowDown');
    await tick();
    if (el.getAttribute('aria-expanded') !== 'true') el.click();
  }
  for (let attempt = 0; attempt < 12; attempt++) {
    const list = dropdownList(el);
    if (list && el.getAttribute('aria-expanded') === 'true') {
      const options = Array.from(list.querySelectorAll<HTMLElement>('[role="option"]')).filter(option =>
        !masked(option) && !disabled(option) && (option.getAttribute('aria-label') ?? option.innerText.trim()) === before);
      if (options.length !== 1) break;
      options[0].click();
      await tick();
      if (el.getAttribute('aria-expanded') === 'true' && options[0].isConnected && read(el) !== before) key(options[0], 'Enter');
      return;
    }
    await tick();
  }
  if (opened && el.getAttribute('aria-expanded') === 'true') key(el, 'Escape');
}

export function canRestore(el: HTMLElement): boolean {
  return !disabled(el) && !el.matches('[role="slider"]') && !hasRichText(el);
}

export function hasRichText(el: HTMLElement): boolean {
  return isEditor(el) && Boolean(el.querySelector(':not(br, div, p), div[class], p[class], [style]'));
}

export async function restore(el: HTMLElement, change: Change, previous?: HTMLElement): Promise<void> {
  const { before } = change;
  if (previous) {
    if (read(previous) !== true) previous.click();
  } else if (read(el) !== undefined && same(read(el)!, before)) {
    return;
  } else if (isDropdown(el) && typeof before === 'string') {
    await restoreDropdown(el, before);
  } else if (isEditor(el) && typeof before === 'string') {
    el.focus({ preventScroll: true });
    const selection = document.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    selection.removeAllRanges();
    selection.addRange(range);
    document.execCommand(before ? 'insertText' : 'delete', false, before);
  } else if (el instanceof HTMLInputElement && typeof before === 'boolean') {
    if (el.type === 'checkbox' || before) {
      // Native activation toggles checked and dispatches click, input, and change.
      el.click();
    } else {
      setNative(HTMLInputElement.prototype, el, 'checked', before);
      notify(el);
    }
  } else if (el instanceof HTMLSelectElement && Array.isArray(before)) {
    for (const option of el.options) option.selected = before.includes(option.value);
    notify(el);
  } else if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)
      && typeof before === 'string') {
    // Bypass React's own value setter so its delegated input handler sees a real difference.
    const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype
      : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLSelectElement.prototype;
    setNative(proto, el, 'value', before);
    notify(el);
  } else if (typeof before === 'boolean' && el.matches('[role="switch"],[role="checkbox"],[role="radio"],[aria-pressed]')) {
    el.click();
  }
}

export function display(value: Value): string {
  if (Array.isArray(value)) return value.join(', ') || '(none)';
  if (typeof value === 'boolean') return value ? 'On / selected' : 'Off / unselected';
  return value || '(empty)';
}
