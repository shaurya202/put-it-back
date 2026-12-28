import './popup.css';
import { request, siteKey, type SiteState } from './model';

const site = document.querySelector<HTMLElement>('#site')!;
const record = document.querySelector<HTMLInputElement>('#record')!;
const review = document.querySelector<HTMLButtonElement>('#review')!;
const clear = document.querySelector<HTMLButtonElement>('#clear')!;
const confirm = document.querySelector<HTMLElement>('#confirm')!;
const status = document.querySelector<HTMLElement>('#status')!;
const shortcut = document.querySelector<HTMLElement>('#shortcut')!;
let count = 0;
let busy = false;

function draw(state: SiteState): void {
  count = state.changes.length;
  record.checked = state.recording;
  status.textContent = count === 1 ? '1 change saved' : count + ' changes saved';
}

async function init(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url;
  if (tab?.id === undefined || !url) throw new Error('Open a website to use Put It Back.');
  const tabId = tab.id;
  const key = siteKey(url);
  site.textContent = new URL(url).host;
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    busy = true;
    refresh();
    try {
      await action();
    } catch (error) {
      status.textContent = (error as Error).message;
    } finally {
      busy = false;
      refresh();
    }
  };
  function refresh() {
    record.disabled = busy;
    review.disabled = busy || count === 0;
    clear.hidden = count === 0 || !confirm.hidden;
  }

  draw(await request({ type: 'state', url }));
  const command = (await chrome.commands.getAll()).find(item => item.name === 'put-it-back');
  shortcut.textContent = command?.shortcut ? 'Review shortcut · ' + command.shortcut : 'Set a review shortcut at chrome://extensions/shortcuts';
  refresh();
  record.onchange = () => {
    const enabled = record.checked;
    void run(async () => {
      try {
        draw(await request({ type: 'recording', url, enabled }));
      } catch (error) {
        record.checked = !enabled;
        throw error;
      }
    });
  };
  review.onclick = () => void run(async () => {
    const reply = await chrome.tabs.sendMessage(tabId, { type: 'open-review' }).catch(() => {
      throw new Error('Reload this page once after installing the extension.');
    });
    if (!reply?.ok) throw new Error(reply?.error || 'The review could not open.');
    window.close();
  });
  clear.onclick = () => { confirm.hidden = false; refresh(); };
  document.querySelector<HTMLButtonElement>('#cancel')!.onclick = () => { confirm.hidden = true; refresh(); };
  document.querySelector<HTMLButtonElement>('#delete')!.onclick = () => void run(async () => {
    draw(await request({ type: 'clear', url }));
    confirm.hidden = true;
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[key]?.newValue) return;
    draw(changes[key].newValue as SiteState);
    refresh();
  });
}

init().catch(error => { status.textContent = error.message; });
