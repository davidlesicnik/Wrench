# Wrench Android → PWA migration plan

Build an installable Wrench for Android and iPhone in the new `wrench` repository. Use Android v13 at `f758029` as the reference for screens, calculations, API requests and offline behavior. Keep LubeLogger as the system of record. Ship the Android app alongside the PWA until a user can switch without losing a queued entry. [Android reference revision](https://github.com/davidlesicnik/wrench-android/tree/f7580292fdee5de1d1a6dfe2ab8298b605b797ae)

**Recommended stack.** Use React, TypeScript, Vite and React Router for the mobile UI. Build a small set of themed HTML/CSS components from Wrench’s Android reference screens. Use Dexie over IndexedDB for records and the write queue, and `vite-plugin-pwa` with a custom Workbox service worker for installation and the offline shell. Run Vitest for business rules and Playwright for Chromium and WebKit. Docker Compose runs the Wrench container, which serves the built UI and forwards API requests to LubeLogger. [Dexie live queries](https://dexie.org/docs/Tutorial/React) · [Vite PWA custom worker](https://vite-pwa-org.netlify.app/guide/inject-manifest.html)

**First milestone.** On a real Android phone and iPhone, install Wrench, launch it from the Home Screen, open a vehicle, add a fuel entry in airplane mode, close it, reopen offline, then reconnect. The entry must be visible throughout, appear exactly once in LubeLogger after sync, and retain the entered cents, liters and date. Build this slice before the remaining screens.

**Progress · 2026-11-29.** The online garage slice is complete. Steps 1, 2 and 4 are in progress. Steps 3, 5 and 6 are pending. The online expense MVP takes priority over offline support.

**Docker deployment decision · 2026-11-29.** Each Wrench deployment now serves one garage configured in the Docker Compose service environment. Opening the app loads that garage directly. The container holds the upstream API key. Offline storage and sync still need isolation when the deployment’s configured identity changes.

For current deployment instructions, see [Authelia SSO](../../../README.md#authelia-sso). The offline reopening items below describe the original plan.

## What 1:1 covers

| Area | Behavior to reproduce |
| --- | --- |
| Garage | Connection settings come from Docker Compose. Owned and collapsible sold vehicles, authenticated photos and placeholders, odometer or hours, electric marker, compact-list and display-currency preferences. |
| Vehicle navigation and Home | Keep the tab order **Home · Expenses · Stats · Maintenance**. Preserve vehicle switching, Back, refresh, recorded mileage, next maintenance, fuel consumption, spending compared with the same part of last month, and the three recent entries with drill-down. |
| Expenses | Fuel, service, repair, upgrade and tax. Month groups and totals, text/type/inclusive-date filters, details sheet, add/edit/delete, discard confirmation and conflict resolution. Port the fuel flags, recurring-tax field, notes, decimal input and pinned type selector/Save. |
| Stats | Spending, fuel and mileage views. 30 days, 90 days, 12 months and all time. Preserve category breakdown, fuel/other cost trends, cost per distance, fuel economy, odometer chart, equal-length comparisons and empty states. Currency changes formatting only. |
| Maintenance | Agenda by default, month calendar and mileage views. Support date, odometer and combined reminders, relative presets and absolute targets, tags and notes. Create online with an Editor/Manager key. Edit, reschedule, remove or record linked service offline. Advanced recurrence remains in LubeLogger. |
| Shared visual behavior | Match Wrench’s Material layout, wording, spacing, type hierarchy, sheets and light/dark fallback palettes. Use browser-native text input and accessibility semantics. Fit the keyboard, safe areas, large text and system Back on each phone. Android wallpaper colors are device-specific. |

Use the repository’s screenshots as visual references. The two documented screenshot sets were captured on v10 and v11. Recapture v13 for changed flows, especially service recording and reminder recovery. Use the current UI and tests when older screenshot notes differ. [Navigation](https://github.com/davidlesicnik/wrench-android/blob/f758029/app/src/main/java/com/lesicnik/wrench/ui/navigation/NavGraph.kt) · [Screenshot sets](https://github.com/davidlesicnik/wrench-android/tree/f758029/docs/screenshots) · [Maintenance behavior](https://github.com/davidlesicnik/wrench-android/blob/f758029/docs/maintenance-sync.md)

## Three platform decisions

1. **Deploy with Docker Compose.** Build and run the service defined in `compose.yaml`. Configure `LUBELOGGER_URL` and `LUBELOGGER_API_KEY` in its environment. The browser uses Wrench’s same-origin API. [Docker Compose setup](../../../README.md#run-with-docker-compose)
2. **Make foreground sync dependable.** Android schedules network-constrained work every six hours and after saves. A PWA cannot promise that schedule while closed on iPhone. Commit locally first, then drain the same queue after a save, on open/resume, on reconnect while open, or on manual refresh. Let supporting browsers wake the same engine with Background Sync. Show pending count, last successful sync and a clear instruction to reopen when connected. [Android scheduler](https://github.com/davidlesicnik/wrench-android/blob/f758029/app/src/main/java/com/lesicnik/wrench/data/sync/SyncWorkScheduler.kt) · [Browser background sync](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API)
3. **Treat browser storage as device-local.** Store the API key only in the container environment. Scope cached records and pending writes to the configured garage identity. Bundle assets locally, apply a restrictive script policy and keep keys out of URLs, logs and response caches. Request persistent storage where available, handle quota failures before acknowledging a save, and distinguish a missing cache from an empty garage. Clearing site data can erase unsynced work. [Web Crypto security considerations](https://www.w3.org/TR/webcrypto-1/#security-considerations) · [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/)

## Implementation sequence

Paths below are proposed files in the new repository. Each step ends in a demonstrable result.

### 1. Capture the Android reference

- [x] Documented the Android v13 vehicle-list request and garage fields at `f758029`. Added synthetic populated and empty garage responses. [Garage contract and fixtures](../../garage-contract.md)
- [ ] **Files** — `tests/fixtures/lubelogger/`, `tests/fixtures/android/`, `docs/parity.md`.
- [ ] Build v13 and capture the route inventory, forms, dark/light screens and pending/attention states with synthetic records. Include two vehicles, a sold vehicle, two keys on one server, all expense types, partial/missed fill-ups and a combined reminder. Fix the clock, timezone, locale and currency for comparisons.
- [ ] Extract sanitized request/response examples and expected domain results from the Android tests. Include typed IDs that collide across expense categories, comma/dot costs, three-decimal fuel input, localized dates, a failed category fetch, and both casings of reminder write receipts.
- [ ] **Verify** — run `./gradlew :app:testDebugUnitTest` in the reference checkout. Record the fixture inputs, expected results and reference revision. Every row of the parity table has an Android screen or test as its reference. [API interface](https://github.com/davidlesicnik/wrench-android/blob/f758029/app/src/main/java/com/lesicnik/wrench/data/remote/LubeLoggerApi.kt) · [Android test suite](https://github.com/davidlesicnik/wrench-android/tree/f758029/app/src/test/java/com/lesicnik/wrench)

### 2. Install Wrench and reopen the configured garage offline

- [x] Serve the web app and its API from one Docker Compose service. Load the configured garage on launch and reload.
- [x] Show owned and sold vehicles, authenticated photos, placeholders and the empty state.
- [ ] Add the manifest, icons, offline shell and deep-link fallback. Cache garage records separately from shell assets.
- [ ] Isolate browser records and pending writes when the Docker Compose upstream URL or API key changes.
- [ ] On iPhone, guide users to install before their first offline entry. Safari and the installed app can have separate IndexedDB stores. If someone started in Safari, prompt them to sync its pending work, then open the installed app and sign in there. [WebKit Home Screen storage behavior](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/#web-apps)
- [ ] **Verify** — run `docker compose config --quiet` and `docker compose up --build -d`. Install through HTTPS on both phones, reopen the garage offline, then change the configured garage and verify that queued writes stay with their original identity.

### 3. Deliver the offline fuel-entry milestone

- [ ] **Files** — `src/data/expenses.ts`, `src/sync/outbox.ts`, `src/sync/drain.ts`, `src/features/expenses/FuelForm.tsx`, `tests/e2e/fuel-offline.spec.ts`.
- [ ] Save the visible row and its pending operation in one IndexedDB transaction. Give it a stable local ID and persist its dispatch state. Render the form and list from local data while refresh runs. Serialize writes per identity across tabs, installed windows and the service worker. A closed tab must release ownership without causing a dispatched create to run twice.
- [ ] Persist uncertain creates for reconciliation. If the server may have accepted a request, refresh and present ambiguous matches for review before retry. Keep a single domain queue across foreground and background triggers.
- [ ] **Verify** — run `npx playwright test fuel-offline`, then perform the first milestone on both physical phones. Repeat with two tabs syncing and with a server that commits the POST then drops the response. Inspect server rows after recovery. One fuel entry and one local row must remain.

### 4. Complete expenses, Home and Stats

- [x] Select a vehicle, view its online expenses, and add fuel, service, repair, upgrade or tax records with the Compose-configured key.
- [ ] **Files** — `src/features/expenses/`, `src/features/home/`, `src/features/stats/`, `src/domain/expense-mapper.ts`, `src/domain/statistics.ts`, `tests/parity/expenses.test.ts`, `tests/parity/statistics.test.ts`.
- [ ] Port the remaining four record families, per-type forms, filters and drill-downs. Match the Android form encoding, query parameters and per-endpoint date/number formats. Expenses use a type plus remote ID. Keep calendar dates as local date-only values. Preserve a usable snapshot if any category fails.
- [ ] Implement edit and delete with base fingerprints and local/server conflict choices. Android implements an edit of a synced expense as delete followed by create. Persist both phases and the original snapshot. Recover interruptions between them and surface permission failures, including a key that can add but cannot delete. Cover type changes and cancellation of an unsent entry.
- [ ] Build Home and charts from the same local records. Port the Kotlin calculator fixtures for month ends, future entries, partial and missed fill-ups and missing odometers. Preserve the distinction between a zero value and unavailable data. Carry the vehicle unit and currency through list, summary and chart labels.
- [ ] **Verify** — run `npx vitest run tests/parity` and `npx playwright test expenses stats`. Compare all five types, filtered totals and chart points against the Android fixtures. Interrupt an edit after the delete and verify the intended single replacement, or a recoverable pending entry. [Expense sync](https://github.com/davidlesicnik/wrench-android/blob/f758029/app/src/main/java/com/lesicnik/wrench/data/sync/OfflineSyncEngine.kt) · [Stats calculator](https://github.com/davidlesicnik/wrench-android/blob/f758029/app/src/main/java/com/lesicnik/wrench/ui/statistics/StatisticsCalculator.kt)

### 5. Port reminders and linked-service recovery

- [ ] **Files** — `src/features/maintenance/`, `src/domain/reminders.ts`, `src/sync/maintenance.ts`, `tests/parity/maintenance.test.ts`, `tests/e2e/maintenance.spec.ts`.
- [ ] Build the agenda, calendar, mileage view and reminder forms. Match agenda ordering and deduplicate combined schedules. On creation, preserve the online-only rule, latest-odometer lookup, relative/exact target choice and uncertain-response message. Exercise Viewer, Editor and Manager responses.
- [ ] Save a linked service, upload intent and optional reminder action atomically. Default to leaving the reminder unchanged. For rescheduling, freeze absolute due values when saving. Require separate confirmation for permanent removal including its recurring schedule. On confirmed upload, persist the server receipt before processing the reminder. On uncertain upload, show matching candidates and require an explicit choice to link or retry.
- [ ] Preserve unrelated remote reminder changes and pause on overlapping field edits. Support use-server/apply-local, editing or cancelling a queued intent, and cancelling its dependency when an unsent linked expense is deleted. Keep confirmed service receipts during later refreshes. Home and Maintenance must show the same waiting, attention and synced states.
- [ ] **Verify** — run `npx vitest run tests/parity/maintenance.test.ts` and `npx playwright test maintenance`. On a disposable LubeLogger vehicle, lose the service response, reopen, select the matching record and finish the reminder. Repeat sync and check there is exactly one service, the intended reminder change, and preserved notes/tags. [Android maintenance recovery cases](https://github.com/davidlesicnik/wrench-android/blob/f758029/app/src/test/java/com/lesicnik/wrench/data/sync/MaintenanceCoordinatorTest.kt)

### 6. Qualify both phones and roll out alongside Android

- [ ] **Files** — `playwright.config.ts`, `.github/workflows/ci.yml`, `Dockerfile`, `docs/device-checks.md`, `docs/switching-from-android.md`.
- [ ] CI runs type checks, unit/contract tests, production build, Chromium and WebKit journeys. Compare screenshots in light/dark at 360 CSS px and 130% text. On real Android Chrome and iPhone Safari, test browser and installed modes, keyboard-open Save, large text, safe areas, back/swipe, screen-reader field labels, standalone relaunch and deep links. Save OS/browser versions and results.
- [ ] Test an upgrade with a dirty form and a nonempty queue. Prompt for reload at a safe point, preserve IndexedDB across app/schema upgrades and retain old assets long enough for open clients. Keep the previous container image and rehearse rollback with a compatible schema. Exercise storage denial and verify the UI reports when an entry could not be saved.
- [ ] **Cutover** — in Android, use the original key to resolve conflicts/uncertain uploads, review and assign legacy unowned expenses if present, and sync until nothing is pending. Then open Wrench configured for the same LubeLogger instance and compare per-vehicle counts, totals, next reminders and recent entries. Re-enter display preferences. Android’s Room queue and encrypted credentials are private to that install. Keep Android available for outstanding work and drain any PWA queue before switching back.
- [ ] **Verify** — run `npm run typecheck`, `npm test`, `npm run build` and `npx playwright test`. Release after the physical-device runs, upgrade rehearsal and Android-to-PWA comparison pass. The release record lists any accepted visual or platform differences. [Android backup and queue behavior](https://github.com/davidlesicnik/wrench-android/blob/f758029/README.md#security-and-offline-access)
