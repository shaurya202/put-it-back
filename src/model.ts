export type Value = string | boolean | string[];
export interface Locator {
  selectors: string[];
  label: string;
  kind: string;
  name: string;
}
export interface Change {
  id: string;
  control: Locator;
  before: Value;
  after: Value;
  previousRadio?: Locator;
  manualRestore?: boolean;
  timestamp: number;
  url: string;
}
export interface SiteState {
  recording: boolean;
  changes: Change[];
}
export type Request =
  | { type: 'state' | 'clear'; url?: string }
  | { type: 'recording'; url?: string; enabled: boolean }
  | { type: 'append'; change: Change }
  | { type: 'resolve'; id: string };
export function siteKey(url: string): string {
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('This page is unavailable.');
  return 'site:' + parsed.origin;
}
export function request(message: Request): Promise<SiteState> {
  return chrome.runtime.sendMessage(message).then(response => {
    if (!response?.state) throw new Error(response?.error || 'The extension did not respond.');
    return response.state;
  });
}
export const same = (a: Value, b: Value) => JSON.stringify(a) === JSON.stringify(b);
