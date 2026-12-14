# ETB Route Watcher

Browser extension for manually authenticated ETB sessions. Uses page DOM interactions only. No credential storage, authentication bypass, or direct/private API calls.

## Install in Chrome / Edge (desktop)
1. Extract the ZIP.
2. Open `chrome://extensions` (or `edge://extensions`), enable Developer mode.
3. Click **Load unpacked** and select the extracted `etb-watcher` directory.
4. Open the extension's **Route settings**, set priority-ordered routes and save.
5. Open ETB, log in manually, navigate to the search page, click the extension icon, and **Start monitoring**.
6. Grant the requested permission for the current ETB website origin.

## Safari on macOS
For macOS 13 or later on Apple Silicon or Intel. No Xcode or Apple Developer account is needed to install a published build.

**Security and compatibility** — This community build is ad-hoc signed. Apple has not verified its publisher or notarized it. Safari treats it as unsigned. Allowing unsigned extensions affects all extensions in Safari. Only proceed if you trust the source. Some managed Macs and Safari versions may block installation. If the controls below are unavailable, stop there.

1. Open [GitHub Releases](https://github.com/cleung0305/etb-watcher/releases) and download **ETB-Watcher-Safari.dmg** from a release with that asset. The source ZIP is for development.
2. Open the disk image, drag **ETB Watcher** to **Applications**, eject the image and open the app from Applications. Keep it there.
3. If macOS blocks the unverified developer, review **System Settings → Privacy & Security**. Use **Open Anyway** for ETB Watcher only if you trust this download. Do not disable Gatekeeper.
4. In **Safari → Settings → Advanced**, enable **Show features for web developers** (older versions call it **Show Develop menu in menu bar**).
5. Select **Allow Unsigned Extensions** under **Safari → Settings → Developer** or in the **Develop** menu. Expect to repeat this after quitting Safari.
6. Click **Open Safari Extension Settings** in ETB Watcher or open **Safari → Settings → Extensions**. Enable **ETB Route Watcher** and grant website access only to ETB.
7. Open the extension from the toolbar, review **Route settings**, and save. Sign in to ETB manually. Keep Auto final accept off while testing. Even with it off, a match clicks the first Accept and leaves final confirmation to you.

Safari uses in-page alerts. Keep ETB open. Audio may need a user interaction and background polling can be throttled. Native Safari behavior still needs verification on a Mac.

### Building and releasing for macOS

- The **Safari for macOS** GitHub Actions workflow builds on pull requests to main, pushes to main and manual runs. Download the test artifact from the run. Verify on a Mac that installation, extension discovery, settings persistence and site access work before release.
- To publish, update the version in `manifest.json`, commit it and push a new `v` tag matching that version. The tag workflow creates a GitHub Release with the DMG and SHA-256 checksum. Only the release job gets write permission. No Apple credentials are required.
- Local build on a Mac with Xcode, Python 3 and XcodeGen (`brew install xcodegen`): run `bash safari/build.sh` from the repository root. The script generates a temporary Xcode project from `safari/project.yml` and writes the disk image and checksum to `dist/`. The Safari manifest uses a nonpersistent background page and omits Chrome notifications. Edit the shared web files at the repository root.

## v0.1.5 changes
- Expand each rendered collapsed Drop header before parsing, because Base and RON are only present in expanded action details. Never click Accept during scanning.
- Log parsed trades and parse failures to the ETB tab DevTools console; include parsed count and sample Base/RON in popup status.
- Recognize the mobile DRP abbreviation as Drop.
- No automatic scrolling.

## v0.1.4 changes
- Parse actual ETB result markup: `.tradedetail-container[tradeid]` header paired with `.tradedetail-action-row[tradeid]` details, instead of assuming a `.trade-details` wrapper.
- Read Base from the desktop sequence detail and RON from `.ron-equip-details`; trailing hyphen does not count as a stopover (`DFW-` = zero, `XXX-DFW-` = one).
- Do not automatically scroll. Scan only the result rows already rendered in the DOM; route priority applies among those rows. If ETB virtualizes/unloads rows, unseen posts cannot be evaluated.
- Expand using `svg[title="Expand"]` when collapsed; if already `Collapse`, use the expanded row. Find first Accept within the matching trade ID's action row.

## v0.1.3 changes
- More Filters → RON now waits for the visible `#ListRON` entry and finds the newly added RON dropdown without relying exclusively on a specific generated button ID.
- RON selection explicitly unchecks `#ronAll`, clears unconfigured airports, selects each configured destination, and verifies the exact checked set before searching.
- Historical behavior in v0.1.3: scans were capped at 8 scroll steps. v0.1.4 no longer scrolls.
- Filters remain configured once per running session; subsequent cycles click only View Results.

## v0.1.2 changes
- Refresh interval range: **1–3600 seconds**. A new refresh begins only after the prior scan completes and the configured delay passes.
- **Auto final accept** checkbox replaces the v0.1.1 test-Cancel mode. Off: notify only; no Accept clicks. On: open modal and click final Accept after warning validation; persistently stop.
- The test-Cancel action is removed.

## Behavior
- Routes are evaluated in UI order. `maxStopovers` means the number of earlier RON airports before the final RON. `JFK` Base + `AUS-HND-` matches `JFK→HND` with maxStopovers 1, not 0.
- The watcher selects Drop and the configured RON airports at startup and when the saved destination set changes. Set Date to **Any** manually before starting.
- Both `-` and `/` separate RON airports. A trailing marker adds no stop. `EZE/` matches like `EZE-`, and `MIA/DFW-EZE/` has two earlier RONs. Layover duration does not affect matching.
- For JFK → EZE, a maximum of 2 includes `EZE-`, `MIA-EZE-` and `MIA-DFW-EZE-`. It excludes `EZE-MIA-`. A separate entry with a maximum of 1 is useful only if placed first to prioritize shorter itineraries. A higher-priority HND match wins when both routes appear in the same scan.
- The interval is a delay between completed scans, not a guaranteed refresh frequency. A 1-second interval may create heavy load and may violate employer policies or be throttled by the browser.
- Each scan checks only currently rendered rows, with no automatic scrolling. Automatic acceptance cannot account for higher-priority matches in unloaded/virtualized rows.
- Both modes click the row Accept. Auto final accept OFF (default) leaves final confirmation to you. With it ON, the watcher checks the warning and waits up to four seconds for an enabled final Accept. If unavailable, it stops and alerts you to check ETB manually. A submission attempt does not verify success.
- After manual login on the same page, the running script attempts to resume. Full page navigation/reload kills the content script: click **Start monitoring** again. It never logs you in.

## Important limitations / testing checklist
- **Prototype, not production validated.** No access to the live ETB page; selectors, filters, and scroll behavior must be tested in a safe environment.
- The code does not independently verify the Date filter is Any; set it yourself.
- Browser tab must remain open. Some browsers throttle inactive tabs; The configured interval (as low as 1 second) is a target, not a guarantee.
- Refreshes may reorder rows; the extension scans all loaded rows. A virtualized or unusual scrolling layout can hide rows from the DOM; those rows will not be evaluated, including for route priority.
- Avoid editing ETB filters while monitoring. Restart to restore the configured selections.
- Auto mode is potentially irreversible. Only use if your employer explicitly permits automated interaction, after extensive dry-run testing. Never run on a live account until tested.
- If ETB routes to a different page after final Accept, monitoring stays stopped until explicitly restarted.
- Notifications require OS/browser notification permission.
- Chrome MV3 service worker is used only for notifications and state. Content script runs on the ETB page.

## Files
`manifest.json`, `background.js`, `content.js`, `popup.*`, `options.*`, `style.css`, `icon128.png`.


## v0.1.6 match diagnostics
Open DevTools on the ETB tab and look for `[ETB Watcher] Route match diagnostics:`. For every configured route, the log shows each parsed post and the exact reasons it did not match. A match is logged separately. This does not alter the auto-final-accept setting; keep it off during testing.


## v0.1.7: One-shot confirmation and repeating alerts

- Auto final accept OFF: clicks the row Accept, waits for the expected warning modal, leaves the modal's final Accept untouched, stops monitoring and starts the alert.
- Auto final accept ON: clicks the row Accept and then final modal Accept after warning verification, stops monitoring and starts the alert. Final submission is attempted, not independently verified.
- The extension opens an alert tab and attempts a repeating audible tone. Browser autoplay policy can block it until the user clicks **Start / resume sound**.
- Chrome desktop notifications repeat approximately every 30 seconds while unacknowledged. Click **Acknowledge & silence** in the alert tab, or **Silence alert** in the popup. Closing the alert tab alone does not acknowledge.
- The ETB page may navigate after final Accept; no redirect is forced or guaranteed by the extension.
- Chrome Manifest V3 implementation; Safari notification and audio behavior requires separate testing.


### v0.1.8 fix
- Fix `el.click is not a function` when expanding ETB Drop rows. SVG elements use a bubbling `MouseEvent` instead of `HTMLElement.click()`.

### v0.1.9 changes
- Detect ETB’s explicit empty-results message (`.error-display-container .error-message`) and begin the normal polling interval without waiting for result rows.
- Remove routine DevTools console diagnostics and verbose logging.
- Preserve route priority, acceptance, alerting and stop behavior.


## Safari testing (v0.2.0)
Safari may apply dark-mode colors to inputs; CSS now forces readable light form controls.
Safari Start bypasses Chrome's optional host-permission prompt, uses Safari's website
permissions, and reports injection errors in the popup. In Safari Settings →
Extensions → ETB Route Watcher, grant access to the ETB website. Reload the ETB
page after changing website access. If Start still fails, copy the exact popup status.
