import { canRestore, disabled, display, eligible, locate, radioPeers, read, restore } from './controls';
import { request, same, type Change } from './model';

const css = `
  :host { all: initial; color-scheme: light; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none }
  * { box-sizing: border-box }
  .panel { position: absolute; right: 16px; bottom: 16px; width: min(380px, calc(100vw - 32px));
    max-height: calc(100vh - 32px); overflow: auto; pointer-events: auto; background: #fcfaf4; color: #21322c;
    border: 1px solid #a9b8aa; border-radius: 16px; padding: 18px; box-shadow: 0 10px 45px #162f2938;
    font: 14px/1.45 system-ui, sans-serif }
  header { display: flex; justify-content: space-between; align-items: center; gap: 12px }
  h2 { font: 700 20px system-ui; margin: 0 } h3 { margin: 14px 0 6px; font-size: 16px }
  p { margin: 8px 0; overflow-wrap: anywhere }
  .values { white-space: pre-wrap }
  .status { color: #824116 }
  button { font: 650 13px system-ui; color: #21322c; background: #fff; border: 1px solid #a9b8aa;
    border-radius: 8px; padding: 8px 10px; cursor: pointer }
  button.primary { color: white; background: #215744; border-color: #215744 }
  button:disabled { opacity: .5; cursor: default }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px }
  details { margin-top: 14px } summary { cursor: pointer } ol { padding-left: 22px }
  li { overflow-wrap: anywhere }
  .marker { position: absolute; border: 3px solid #19805e; border-radius: 5px; box-shadow: 0 0 0 2px white }
  .tag { position: absolute; max-width: min(270px, 85vw); overflow: hidden; text-overflow: ellipsis;
    white-space: nowrap; padding: 4px 8px; border-radius: 6px; color: #fff; background: #215744; font: 650 12px system-ui }
`;

function make<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
}

export class Review {
  private host?: HTMLElement;
  private root?: ShadowRoot;
  private panel?: HTMLElement;
  private changes: Change[] = [];
  private frame = 0;
  private busy = false;
  private token = 0;
  private previousFocus?: HTMLElement;

  constructor(private readonly known: Map<string, HTMLElement>, private readonly onClose: () => void) {}

  get isOpen(): boolean {
    return Boolean(this.host?.isConnected);
  }

  open(changes: Change[]): void {
    if (!this.isOpen) {
      this.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
      this.host = document.createElement('put-it-back-review');
      this.root = this.host.attachShadow({ mode: 'closed' });
      this.root.append(make('style', css));
      this.root.addEventListener('keydown', event => {
        if ((event as KeyboardEvent).key === 'Escape') this.close();
      });
      document.documentElement.append(this.host);
    }
    this.changes = [...changes].reverse();
    this.render();
  }

  private close(): void {
    if (this.busy) return;
    this.token++;
    this.busy = false;
    cancelAnimationFrame(this.frame);
    this.host?.remove();
    this.host = undefined;
    this.root = undefined;
    this.panel = undefined;
    this.previousFocus?.focus({ preventScroll: true });
    this.onClose();
  }

  private find(change: Change): HTMLElement | undefined {
    if (change.url !== location.href) return;
    const known = this.known.get(change.id);
    return known?.isConnected && eligible(known) ? known : locate(change.control);
  }

  private render(): void {
    cancelAnimationFrame(this.frame);
    if (!this.root) return;
    this.panel?.remove();
    this.root.querySelectorAll('.marker,.tag').forEach(node => node.remove());
    const panel = this.panel = make('section', '', 'panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Put It Back review');
    const header = make('header');
    const close = make('button', 'Close');
    close.onclick = () => this.close();
    header.append(make('h2', 'Put It Back'), close);
    panel.append(header);
    this.root.append(panel);
    const change = this.changes[0];
    if (!change) {
      panel.append(make('p', 'All caught up. No changes to review.'));
      close.focus();
      return;
    }

    const label = change.control.label || change.control.name || 'Unnamed control';
    const status = make('p', '', 'status');
    status.setAttribute('role', 'status');
    const before = change.previousRadio ? 'Selected: ' + (change.previousRadio.label || change.previousRadio.name) : display(change.before);
    panel.append(make('h3', label), make('p', 'Was: ' + before + ' → You changed it to: ' + display(change.after), 'values'), status);
    const actions = make('div', '', 'actions');
    const revert = make('button', 'Revert this one', 'primary');
    const keep = make('button', 'Keep it');
    actions.append(revert, keep);
    if (location.href !== change.url) {
      const go = make('a', 'Open original page');
      go.href = change.url;
      go.title = 'Reopen Put It Back after navigating';
      actions.append(go);
    }
    panel.append(actions);
    const history = make('details');
    const list = make('ol');
    for (const item of this.changes) {
      const line = make('li', item.control.label || item.control.name || 'Unnamed control');
      if (item === change) line.setAttribute('aria-current', 'step');
      list.append(line);
    }
    history.append(make('summary', this.changes.length + (this.changes.length === 1 ? ' change left' : ' changes left')), list);
    panel.append(history);
    const marker = make('div', '', 'marker');
    const tag = make('div', label, 'tag');
    this.root.append(marker, tag);

    const complete = async () => {
      const state = await request({ type: 'resolve', id: change.id });
      this.busy = false;
      this.known.delete(change.id);
      this.changes = [...state.changes].reverse();
      this.render();
    };
    let failure = '';
    const getPrevious = () => change.previousRadio ? locate(change.previousRadio) : undefined;
    const apply = async (shouldRevert: boolean) => {
      if (this.busy) return;
      this.busy = true;
      const token = this.token;
      try {
        if (shouldRevert) {
          const current = this.find(change);
          const previous = getPrevious();
          if (!current || change.manualRestore || !canRestore(current) || (change.previousRadio && (!previous || disabled(previous) || !radioPeers(current).includes(previous)))) {
            failure = 'Can’t auto-revert. Restore the old value manually.';
            return;
          }
          const latest = (await request({ type: 'state' })).changes.at(-1);
          if (latest?.id !== change.id) throw new Error('History changed. Reopen the review.');
          await restore(current, change, previous);
          await new Promise(resolve => setTimeout(resolve, 120));
          const restored = this.find(change);
          const selected = getPrevious();
          const value = restored ? read(restored) : undefined;
          if (value === undefined || !same(value, change.before) || (change.previousRadio && (!selected || read(selected) !== true))) {
            failure = 'Can’t auto-revert. The page did not retain the old value. Restore it manually.';
            return;
          }
        }
        if (this.token === token) await complete();
      } catch (error) {
        failure = (error as Error).message;
      } finally {
        if (this.token === token) this.busy = false;
      }
    };
    revert.onclick = () => void apply(true);
    keep.onclick = () => void apply(false);

    this.find(change)?.scrollIntoView({ block: 'center', inline: 'nearest' });
    close.focus({ preventScroll: true });
    const position = () => {
      if (!panel.isConnected) return;
      const el = this.find(change);
      const previous = getPrevious();
      const rect = el?.getBoundingClientRect();
      const visible = Boolean(rect?.width && rect.height && rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth);
      const unavailable = !el || change.manualRestore || !canRestore(el) ||
        Boolean(change.previousRadio && (!previous || disabled(previous) || !radioPeers(el).includes(previous)));
      const message = failure || (unavailable ? (change.url !== location.href
        ? 'Can’t auto-revert on this page. Open the original page or restore the old value manually.'
        : 'Can’t auto-revert. Restore the old value manually.') : '');
      if (status.textContent !== message) status.textContent = message;
      revert.disabled = unavailable || this.busy;
      keep.disabled = this.busy;
      marker.hidden = tag.hidden = !visible;
      if (rect && visible) {
        marker.style.cssText = 'top:' + (rect.top - 3) + 'px;left:' + (rect.left - 3) + 'px;width:' + (rect.width + 6) + 'px;height:' + (rect.height + 6) + 'px';
        tag.style.top = Math.max(2, rect.top - 32) + 'px';
        tag.style.left = Math.max(2, Math.min(rect.left, innerWidth - tag.offsetWidth - 4)) + 'px';
        panel.style.bottom = rect.bottom > innerHeight / 2 ? 'auto' : '16px';
        panel.style.top = rect.bottom > innerHeight / 2 ? '16px' : 'auto';
      }
      this.frame = requestAnimationFrame(position);
    };
    position();
  }
}
