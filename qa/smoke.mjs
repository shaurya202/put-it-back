import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'esbuild';

const extension = resolve('dist');
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
});
const publicDemo = process.argv.includes('--public');
try {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const page = context.pages()[0];
  const popupUrl = new URL('popup.html', worker.url()).href;
  const getState = () => worker.evaluate(origin => chrome.storage.local.get('site:' + origin)
    .then(items => items['site:' + origin]), new URL(page.url()).origin);

  async function popup() {
    const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ active: true }))[0].id);
    const tab = await context.newPage();
    // Supply the target tab that Chrome normally injects when the action popup is opened.
    await tab.addInitScript(target => { chrome.tabs.query = async () => [target]; }, { id: tabId, url: page.url() });
    await tab.goto(popupUrl);
    return tab;
  }

  async function setRecording(enabled) {
    await page.bringToFront();
    const tab = await popup();
    await tab.locator('#record').setChecked(enabled);
    await tab.waitForFunction(() => !document.querySelector('#record').disabled);
    await tab.close();
  }

  async function review() {
    await page.bringToFront();
    const tab = await popup();
    await tab.locator('#review').click();
    await tab.waitForEvent('close').catch(error => { if (!tab.isClosed()) throw error; });
    await page.locator('put-it-back-review').waitFor();
  }

  const client = await context.newCDPSession(page);
  async function overlay(selector, click = false) {
    const { root } = await client.send('DOM.getDocument', { depth: -1, pierce: true });
    const find = node => node.nodeName === 'PUT-IT-BACK-REVIEW' ? node : node.children?.map(find).find(Boolean);
    const shadow = find(root)?.shadowRoots?.[0];
    assert.ok(shadow, 'Review shadow root was not found');
    const { nodeId } = await client.send('DOM.querySelector', { nodeId: shadow.nodeId, selector });
    if (!nodeId) return;
    const { object } = await client.send('DOM.resolveNode', { nodeId });
    const { result } = await client.send('Runtime.callFunctionOn', {
      objectId: object.objectId,
      functionDeclaration: click ? 'function () { this.click() }' : 'function () { return this.textContent }',
      returnByValue: true,
    });
    return result.value;
  }

  async function until(check, description) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await check()) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error('Timed out: ' + description);
  }

  async function revert(count) {
    await until(async () => (await overlay('button.primary:enabled')) === 'Revert this one', 'revert enabled');
    await overlay('.primary', true);
    await until(async () => (await getState()).changes.length === count, 'revert to ' + count + ' changes').catch(async error => { console.error(await overlay('.status')); throw error; });
  }

  if (publicDemo) {
    await page.goto('https://corsairui.vercel.app/preview/settings/default', { waitUntil: 'domcontentloaded' });
    const name = page.getByRole('textbox', { name: /name/i }).first();
    await name.waitFor({ timeout: 15000 });
    const original = await name.inputValue();
    await setRecording(true);
    await name.fill('Put It Back QA');
    await until(async () => (await getState())?.changes?.length === 1, 'public settings edit');
    await review();
    await revert(0);
    assert.equal(await name.inputValue(), original);
    await page.getByRole('tab', { name: 'Notifications' }).click();
    await page.getByRole('tab', { name: 'Profile' }).click();
    assert.equal(await name.inputValue(), original);
    console.log('Public Corsair UI profile demo: restored name survived switching settings tabs.');
  } else {
    const bundle = await build({ entryPoints: ['qa/settings.cjs'], bundle: true, write: false });
    await page.route('http://settings.test/**', route => route.request().url().endsWith('/app.js')
      ? route.fulfill({ body: bundle.outputFiles[0].text, contentType: 'text/javascript' })
      : route.fulfill({ body: '<!doctype html><title>Settings</title><div id="app"></div><script src="/app.js"></script>', contentType: 'text/html' }));
    await page.goto('http://settings.test/');
    const name = page.getByLabel('Display name');
    await name.fill('Before recording');
    await setRecording(true);
    await name.fill('Changed');
    await page.getByLabel('Alerts').check();
    await page.getByLabel('Theme').press('End');
    await page.getByLabel('Compact').focus();
    await page.keyboard.press('ArrowRight');
    assert.ok(await page.getByLabel('Comfortable').isChecked());
    await page.getByRole('slider').press('ArrowRight');
    await page.getByRole('switch', { name: 'Sync' }).click();
    const description = page.getByRole('textbox', { name: 'Description' });
    await description.fill('Changed description');
    const language = page.getByRole('combobox', { name: 'Language' });
    await language.click();
    await page.getByRole('option', { name: 'Spanish' }).click();
    await page.getByLabel('Password').fill('do-not-store');
    await page.getByLabel('Internal note').fill('also-do-not-store');
    await until(async () => (await getState())?.changes?.length >= 8, 'eight nonsensitive edits').catch(async error => { console.error((await getState())?.changes.map(change => change.control.kind)); throw error; });
    const { changes } = await getState();
    assert.deepEqual(changes.map(change => change.after), ['Changed', true, 'Dark', true, '5', true, 'Changed description', 'Spanish']);
    assert.equal(changes[0].before, 'Before recording');
    assert.equal(changes[3].previousRadio?.label, 'Compact');
    await review();
    assert.match(await overlay('.values'), /English.*Spanish/);
    for (let count = 7; count >= 0; count--) await revert(count);
    assert.equal(await page.locator('#state').textContent(), 'Before recording | false | Light | Compact | 4 | false');

    assert.equal(await page.locator('#custom-state').textContent(), 'Original description | English');
    await name.fill('While review is open');
    assert.deepEqual((await getState()).changes, []);
    await overlay('header button', true);
    await page.locator('put-it-back-review').waitFor({ state: 'detached' });
    await name.fill('Removed');
    await page.getByRole('button', { name: 'Show or hide name' }).click();
    await until(async () => (await getState()).changes.length === 1, 'removed control edit');
    await setRecording(false);
    await review();
    assert.match(await overlay('.status'), /Can’t auto-revert/);
    assert.match(await overlay('.values'), /While review is open/);
    await overlay('.actions button:nth-child(2)', true);
    await until(async () => (await getState()).changes.length === 0, 'keep removed control');
    await until(async () => (await overlay('section > p')) === 'All caught up. No changes to review.', 'finished review');
    await page.keyboard.press('Escape');
    await page.locator('put-it-back-review').waitFor({ state: 'detached', timeout: 5000 });
    await page.getByRole('button', { name: 'Show or hide name' }).click();
    await name.fill('While recording is off');
    assert.equal((await getState()).recording, false);
    assert.deepEqual((await getState()).changes, []);
    await setRecording(true);
    await page.getByRole('textbox', { name: 'Formatted notes' }).fill('Plain replacement');
    await until(async () => (await getState()).changes.length === 1, 'rich text edit');
    await review();
    assert.match(await overlay('.values'), /Formatted.*Plain replacement/);
    assert.match(await overlay('.status'), /Can’t auto-revert/);
    assert.equal(await overlay('button.primary:enabled'), undefined);
    console.log('React settings smoke passed: native and custom controls, review pause and resume, and the explicitly disabled state.');
  }
} finally {
  await context.close();
}
