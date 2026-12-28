import { controls, describe, dropdownTarget, eligible, hasRichText, isDropdown, isEditor, radioPeers, read, target } from './controls';
import { request, same, siteKey, type Change, type SiteState, type Value } from './model';
import { Review } from './review';

type Snapshot = { value: Value; previous?: HTMLElement; richText?: boolean };
let recording = false;
let baseline = new WeakMap<HTMLElement, Snapshot>();
let edit: { element: HTMLElement; change: Change } | undefined;
let activeDropdown: HTMLElement | undefined;
let saving = Promise.resolve();
let warning: HTMLElement | undefined;
const known = new Map<string, HTMLElement>();
const review = new Review(known, resetSnapshots);

function snapshot(el: HTMLElement): void {
  const value = read(el);
  if (value === undefined) return;
  const previous = radioPeers(el).find(peer => read(peer) === true);
  baseline.set(el, { value, previous, richText: hasRichText(el) });
}

function resetSnapshots(): void {
  edit = undefined;
  activeDropdown = undefined;
  baseline = new WeakMap();
  if (recording && !review.isOpen) controls().forEach(snapshot);
}

function setRecording(enabled: boolean): void {
  if (recording === enabled) return;
  recording = enabled;
  resetSnapshots();
}

function remember(el: HTMLElement, group: boolean): void {
  if (!recording) return;
  snapshot(el);
  if (group) radioPeers(el).filter(eligible).forEach(snapshot);
}

function before(event: Event): void {
  if (!event.isTrusted || !recording || review.isOpen) return;
  const el = target(event);
  // Native radio arrow navigation focuses the destination after changing checked.
  const radioFocus = event.type === 'focusin' && el?.matches('input[type="radio"],[role="radio"]') && baseline.has(el);
  const dropdownFocus = el && isDropdown(el) && event.type === 'focusin' && baseline.has(el);
  if (el && !radioFocus && !dropdownFocus) remember(el, true);
  if (el && isDropdown(el)) activeDropdown = el;
  if (edit && edit.element !== el) edit = undefined;
}

function record(el: HTMLElement, after: Value | undefined, merge: boolean, url: string): void {
  if (!recording || review.isOpen || !eligible(el) || after === undefined) return;
  const prior = baseline.get(el);
  baseline.set(el, { value: after, richText: hasRichText(el) });
  if (!prior || same(prior.value, after)) return;
  if (prior.previous && !eligible(prior.previous)) return;
  const now = Date.now();
  const previousEdit = merge && edit?.element === el && edit.change.url === url ? edit.change : undefined;
  const change: Change = previousEdit ? { ...previousEdit, after, timestamp: now } : {
    id: Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(36)).join('-'),
    control: describe(el),
    before: prior.value,
    after,
    previousRadio: prior.previous ? describe(prior.previous) : undefined,
    manualRestore: prior.richText || undefined,
    timestamp: now,
    url,
  };
  known.set(change.id, el);
  edit = merge ? { element: el, change } : undefined;
  const commit = () => request({ type: 'append', change }).then(() => { warning?.remove(); });
  saving = saving.then(commit).catch(error => {
    warning ??= document.createElement('div');
    warning.style.cssText = 'position:fixed;bottom:12px;right:12px;z-index:2147483647;background:#fff;color:#842900;padding:12px;border:1px solid;border-radius:8px;font:14px system-ui';
    warning.textContent = 'Put It Back could not record a change. ' + error.message;
    document.body?.append(warning);
  });
}

function nativeEdit(event: Event): void {
  if (!event.isTrusted || !recording || review.isOpen) return;
  const el = target(event);
  if (!el || (!el.matches('input,textarea,select') && !isEditor(el))) return;
  const merge = event.type === 'input' && !(el instanceof HTMLSelectElement)
    && !(el instanceof HTMLInputElement && ['checkbox', 'radio'].includes(el.type));
  record(el, read(el), merge, location.href);
  if (event.type === 'change') edit = undefined;
}

function customEdit(event: Event): void {
  if (!recording || review.isOpen || !event.isTrusted) return;
  const dropdown = dropdownTarget(event, activeDropdown);
  const el = dropdown ?? target(event);
  if (!el || el.matches('input,textarea,select') || isEditor(el)) return;
  if (['pointerdown', 'keydown'].includes(event.type) && !isDropdown(el)) return;
  const url = location.href;
  const snapshots = baseline;
  setTimeout(() => {
    if (baseline === snapshots && el.isConnected && location.href === url) record(el, read(el), false, url);
  }, 0);
}

for (const name of ['pointerdown', 'keydown', 'focusin', 'beforeinput']) window.addEventListener(name, before, true);
for (const name of ['input', 'change']) window.addEventListener(name, nativeEdit, true);
for (const name of ['click', 'keydown', 'keyup', 'pointerdown', 'pointerup']) window.addEventListener(name, customEdit, true);
window.addEventListener('focusout', () => { edit = undefined; }, true);

async function openReview(): Promise<void> {
  await saving;
  const state = await request({ type: 'state' });
  review.open(state.changes);
  resetSnapshots();
}

chrome.runtime.onMessage.addListener((message, _sender, respond) => {
  if (message.type === 'recording-state') {
    if (message.key === siteKey(location.href)) setRecording(message.enabled === true);
    return;
  }
  if (message.type !== 'open-review') return;
  openReview().then(() => respond({ ok: true }), error => respond({ error: error.message }));
  return true;
});

request({ type: 'state' }).then((state: SiteState) => setRecording(state.recording)).catch(() => {});
