import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

assert.equal(process.platform, 'win32', 'This check uses the Windows desktop to send native shortcuts.');
const extension = resolve('dist');
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: false,
  args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
});

const title = 'Put It Back Shortcut QA ' + process.pid;
function press(keys) {
  // CDP keyboard events go to web content. SendKeys exercises Chrome's own
  // accelerator handling, after verifying the intended test window is active.
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `
    Add-Type -Namespace QA -Name Foreground -MemberDefinition '
      [System.Runtime.InteropServices.DllImport("user32.dll")]
      public static extern System.IntPtr GetForegroundWindow();'
    $window = @(Get-Process chrome | Where-Object { $_.MainWindowTitle.StartsWith('${title} -') })
    if ($window.Count -ne 1) { throw 'Could not identify the test Chrome window.' }
    $shell = New-Object -ComObject WScript.Shell
    for ($attempt = 0; $attempt -lt 5; $attempt++) {
      if ([QA.Foreground]::GetForegroundWindow() -eq $window[0].MainWindowHandle) { break }
      $null = $shell.AppActivate($window[0].Id)
      Start-Sleep -Milliseconds 200
    }
    if ([QA.Foreground]::GetForegroundWindow() -ne $window[0].MainWindowHandle) {
      throw 'The test Chrome window is not in the foreground.'
    }
    $shell.SendKeys('${keys}')
  `], { timeout: 15000, windowsHide: true });
}

try {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const page = context.pages()[0];
  const url = 'http://shortcut.test/settings';
  const key = 'site:' + new URL(url).origin;
  await page.route(url, route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>' + title + '</title><label>Display name <input value="Original"></label>',
  }));
  const command = await worker.evaluate(async () =>
    (await chrome.commands.getAll()).find(item => item.name === 'put-it-back'));
  assert.equal(command.shortcut, 'Ctrl+Shift+Y');
  await page.goto(url);
  await page.bringToFront();
  const review = page.locator('put-it-back-review');
  const popupCount = () => worker.evaluate(async () =>
    (await chrome.runtime.getContexts({ contextTypes: ['POPUP'] })).length);

  await worker.evaluate(key => chrome.storage.local.set({ [key]: { recording: true, changes: [] } }), key);
  await page.reload();
  const field = page.getByLabel('Display name');
  await field.click();
  await field.press('End');
  await page.keyboard.type(' updated');
  const readState = () => worker.evaluate(async key => (await chrome.storage.local.get(key))[key], key);
  for (let attempt = 0; attempt < 50; attempt++) {
    if ((await readState()).changes.at(-1)?.after === 'Original updated') break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal((await readState()).changes.at(-1)?.after, 'Original updated');
  await page.bringToFront();
  press('^+y');
  await review.waitFor({ timeout: 5000 });
  assert.equal(await popupCount(), 0);
  assert.equal((await readState()).recording, true);
  assert.equal(await field.inputValue(), 'Original updated');
  console.log('Native Ctrl+Shift+Y opened review directly from the focused input.');
  await page.keyboard.press('Escape');
  await review.waitFor({ state: 'detached', timeout: 5000 });
  await field.press('End');
  await page.keyboard.type(' again');
  await page.waitForFunction(() => document.querySelector('input').value === 'Original updated again', null, { timeout: 5000 });
  for (let attempt = 0; attempt < 50; attempt++) {
    if ((await readState()).changes.at(-1)?.after === 'Original updated again') break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal((await readState()).changes.at(-1)?.after, 'Original updated again');
  console.log('Recording resumed after closing review with Escape.');
} finally {
  await context.close();
}
