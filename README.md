# Put It Back

Put It Back records settings edits on a website and walks you through them newest first. It’s a Manifest V3 Chrome extension built with Vite and plain TypeScript.

## Install locally

Download the [prebuilt ZIP](https://github.com/shaurya202/put-it-back/releases/latest/download/put-it-back-chrome.zip), unzip it, and select the extracted folder with **Load unpacked** in `chrome://extensions` after enabling **Developer mode**. Reload any web pages that were already open.

### Build from source

1. Run `npm ci` and `npm run build` (Node.js 22.12+).
2. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**.
3. Select the generated `dist` folder. Reload any web pages that were already open.

## Use it

Open the toolbar popup and turn on **Record settings changes**. Make your edits as usual. Open the popup and choose **Put it back**, or press **Ctrl+Shift+Y** (**Cmd+Shift+Y** on macOS) to open review directly on the page. Chrome lets you change the binding at `chrome://extensions/shortcuts`.

Review pauses recording in the current tab while the panel is open. Close the panel to resume if recording was enabled for that site. Review highlights the current control, shows both values, and lets you revert or keep the change before advancing. If the control is unavailable, the old value stays visible so you can restore it manually. If you follow the link to an earlier settings page, reopen the review there.

Each site origin has its own recording toggle and history, shared by tabs for that origin. Consecutive input events in a single field edit are grouped into one step. Resolved changes are removed. **Clear history** deletes the remaining steps for the current site.

The extension stores data in `chrome.storage.local` and makes no network requests. Password fields, common credential fields and autocomplete hints, and controls inside a `data-sensitive`, `data-private`, or `data-put-it-back-ignore` element are excluded. Recording covers top-level HTTP(S) pages, standard form controls, contenteditable fields, ARIA switches and toggles, and select-only dropdowns with an associated ARIA listbox. Rich-text formatting and custom ARIA sliders require manual restoration. If a site uses an explicit Save button, use its usual save flow after reviewing the settings.

## Verification

Run `npx playwright install chromium` once, then `npm run build` and `node qa/smoke.mjs`. The smoke test loads the built extension into an isolated Chromium profile and uses a controlled React settings fixture. To also exercise a public settings demo, run `node qa/smoke.mjs --public` with internet access. On a Windows desktop, run `node qa/shortcut.mjs` for the native shortcut check in a separate Chrome window. React and Playwright are development dependencies used only for verification.
