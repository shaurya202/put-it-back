import { siteKey, same, type Request, type SiteState } from './model';

const local = chrome.storage.local;
const ready = local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
const popup = chrome.runtime.getURL('popup.html');
let pending = Promise.resolve();

async function update(message: Request, sender: chrome.runtime.MessageSender): Promise<SiteState> {
  await ready;
  const fromPopup = sender.url === popup;
  const url = fromPopup && 'url' in message ? message.url : sender.url;
  if (!url || (!fromPopup && (!sender.tab || sender.frameId !== 0))) {
    throw new Error('This page is unavailable.');
  }
  if (fromPopup ? ['append', 'resolve'].includes(message.type) : ['recording', 'clear'].includes(message.type)) {
    throw new Error('Unsupported request.');
  }
  const key = siteKey(url);
  const state: SiteState = (await local.get<Record<string, SiteState>>(key))[key] ?? { recording: false, changes: [] };
  const wasRecording = state.recording;
  switch (message.type) {
    case 'state': return state;
    case 'review': state.recording = false; break;
    case 'recording': state.recording = message.enabled; break;
    case 'clear': state.changes = []; break;
    case 'append': {
      const change = message.change;
      if (!state.recording || siteKey(change.url) !== key) return state;
      const last = state.changes.at(-1);
      if (last?.id === change.id) {
        last.after = change.after;
        last.timestamp = change.timestamp;
        if (same(last.before, last.after)) state.changes.pop();
      } else if (!same(change.before, change.after)) {
        state.changes.push(change);
      }
      break;
    }
    case 'resolve':
      if (state.changes.at(-1)?.id !== message.id) throw new Error('History changed. Reopen the review.');
      state.changes.pop();
      break;
    default: throw new Error('Unsupported request.');
  }
  await local.set({ [key]: state });
  if (wasRecording !== state.recording) {
    const tabs = await chrome.tabs.query({});
    await Promise.allSettled(tabs.flatMap(tab => tab.id === undefined ? [] : [
      chrome.tabs.sendMessage(tab.id, { type: 'recording-state', key, enabled: state.recording }),
    ]));
  }
  return state;
}

chrome.runtime.onMessage.addListener((message: Request, sender, respond) => {
  const result = pending.then(() => update(message, sender));
  pending = result.then(() => undefined, () => undefined);
  result.then(state => respond({ state }), (error: Error) => respond({ error: error.message }));
  return true;
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'put-it-back') return;
  const active = tab ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (active?.id !== undefined) {
    try {
      await chrome.tabs.sendMessage(active.id, { type: 'open-review' });
    } catch {
      // Chrome's internal pages and tabs awaiting a reload have no content script.
    }
  }
});
