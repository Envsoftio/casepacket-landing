# CasePacket portal verification archive

These records describe the environments, test runs and limitations recorded at the time. Use [portal setup](portal-setup.md) for current instructions and [delivery validation](../VALIDATION.md) for the release checks.

## December development checks

Computer registration verification, 5 December 2026. The portal suite passed 86 tests, including forged, expired and replayed challenges, concurrent registration of the last slot, the trial and paid limits, removal and staff-approved replacement. The desktop Tauri suite passed 127 tests, including wrong-computer rejection. The portal typecheck, production build and formatting passed. Packaged sign-in and production email delivery remain unverified.

Offline verification, 5 December 2026. The macOS Tauri suite passed 129 tests, including saved workspace restore after removing an expired login, a restarted clock behind the protected record, the five-minute tolerance and a simulated sleep interval. The frontend build, 90 unit tests and three focused account and offline browser journeys passed. Physical sleep, reboot and timezone change on a packaged app remain unverified.

Variant catalogue verification, 5 December 2026. The portal's 87 tests, typecheck and production build passed. The built loopback portal delivered synthetic Q4 and Q5 variants, applied a revocation on refresh, kept the exact v2 response shape, and returned 404 for the retired signed endpoint. The macOS Tauri suite passed 133 tests, including checksum rejection, cache upgrades, and revocation across channel changes. Packaged desktop refresh and live worker cancellation remain open.

The earlier signed catalogue verification also exercised the staff publication form in Chrome at 390 pixels.

Windows and Linux account qualification, 5 December 2026. The portal accepts Vulkan model-attempt reports. The portal's 87 tests, typecheck and production build passed. The Linux x64 Rust check passed in an offline container and the Windows x64 Rust check passed using LLVM-MinGW. A loopback transport test confirmed that the portable HTTP client stops at a redirect without forwarding credentials. A fresh macOS local-trial profile launched and opened browser sign-in. Installed Windows and Linux callback delivery, credential storage, offline enforcement and reporting remain open. Use a loopback HTTP portal in debug builds or an HTTPS test portal in verification packages. [ONB-11 acceptance](../TASKS_DESKTOP_ONBOARDING.md#windows-and-linux-account-qualification)

Licence and seat verification, 5 December 2026. Portal typecheck, 83 tests, production build and formatting passed. Tests verified personal grants, firm seat assignment and reassignment, concurrent last-seat allocation, member removal, term revision and revocation, legacy trial grants and one new trial per person. The desktop passed 127 Tauri host tests, the frontend build and 90 unit tests, and four focused browser journeys. Paid activation through a packaged desktop against a deployed portal remains unverified.

Platform guard verification, 5 December 2026. The portal tests covered default, multi-platform, disabled, and direct installer lookup cases. Portal typecheck, production build and formatting passed. The macOS Tauri suite passed 124 tests, including the portable release channel and read-only admission rules. The desktop frontend build and 90 unit tests passed. The Rust core rerun reproduced the existing native HEIC/TIFF colour assertion. Native Windows and Linux packages and the local trial round trip remain unverified for this phase.

Default reporting verification, 5 December 2026. Portal typecheck, 80 tests, production build, static generation, SEO verification and formatting passed. The migrated SQLite fixtures covered automatic enrollment, prior category preferences, a portal opt-out before the first installation, deletion, and rejection of stale uploads and legacy attempts to turn reporting back on. The desktop build and 90 frontend tests passed. The Tauri host suite passed 123 tests with 29 ignored, and all five reporting tests passed after the legacy preference migration change. Two focused desktop browser tests passed, covering the notice on a 390-pixel viewport, opt-out across relaunch, and local privacy controls. A packaged desktop and live portal round trip remain unverified.

The Rust core suite reproduced the known native HEIC/TIFF colour assertion. The all-targets rerun passed with that test excluded. The full desktop browser run passed 50 tests. The reporting settings fixture passed on rerun after its expectations were updated. The preparation draft scenario still failed in isolation while waiting for the Key information dialog.

## Navigation, loading and motion — 26 November 2026

Dashboard routes use non-blocking `useLazyFetch` on client navigation. The destination heading and shared loading placeholder render before API results; the layout's context request also runs without blocking client navigation. Server rendering still awaits data and checks redirects. Home, Download and Billing use Nuxt's distinct route keys instead of sharing an account-only key. Checkout-return handling waits for billing data before checking payment status.

`PortalAsyncContent` crossfades loading and results over 200–300 ms, preserves mounted content during refresh, and fades refresh feedback without resetting forms. Notices and menus use the same motion curve. Reduced-motion CSS disables these effects. Existing API authorization and mutation guards remain in place.

Verified locally in Chrome: Download and Billing headings appeared 21 and 25 ms after navigation while real API responses took 1.5–1.7 seconds. With an additional two-second response delay, loading placeholders appeared and the frame observer recorded no blank frames. Reviewed the 390 px loading layout, checked that it did not overflow, simulated a failed Download request, and verified inline error/retry recovery. Anonymous SSR checks for the account Download route, workspace management and `/portal` still redirect to sign-in. Type checking, production build, formatting and all 42 existing tests passed. Staff pages received the same loading implementation but were not interactively exercised with a staff account in this check; reduced motion was checked in CSS, not through an OS setting. API latency itself is not eliminated by this navigation change.

## Workspace manager sizing and hover — 26 November 2026

Manage workspaces uses one 640 px maximum-width column, 56 px minimum-height workspace rows, and a 48 px creation disclosure. The expanded form has 16 px padding and 44 px controls. Long workspace names wrap while the chevron retains its size. Hover feedback fades inside the rounded list border without changing row geometry; keyboard focus remains visible. Disclosure and hover animations respect reduced motion.

Verified in Chrome at desktop and 390 px mobile widths, including the expanded form and a temporary long-name preview with an organisation role. Neither mobile case overflowed. Forced hover in light and dark themes stayed inside the border; measured row bounds were identical with hover on and off. Keyboard disclosure activation and focus were checked. Temporary preview data was removed, and no organisation was created. Type checking, the production build and formatting passed.

## Desktop installer verification, 26 November 2026

Local verification on 26 November 2026: the production build, type check, 43 unit tests, changed-file formatting and direct execution of the packaged release selector passed. The selector returned all four verified public `v0.1.1-unsigned.7` URLs and omitted the direct URLs from the list API response. The broader browser harness stopped during its production-mode account email setup before reaching downloads, so authenticated browser handoff and visual review of this change remain unverified.

## Organisation membership evidence

Apply `drizzle/0001_eager_luke_cage.sql`, `drizzle/0002_known_eternity.sql` and `drizzle/0003_loose_mastermind.sql` with `npm run db:migrate` against the intended database before using these routes. The first adds invitations; the second renames application-owned records and columns without discarding existing accounts, memberships, invitations, or activity. The third removes the unused two-factor table and user flag after the product decision to use verified individual staff accounts without MFA. These migrations have not been applied to the hosted database by this change. Keep `BETTER_AUTH_URL` set to the browser origin so invitation links work. Production invitation delivery uses ZeptoMail. The local preview stores invitation emails under `.data/mail-preview/` with restricted file permissions.

### Local browser verification, 18 November 2026

Used `http://127.0.0.1:3011` with disposable, email-verified users and `.data/matterdraft-membership-check.db`. Verification links and invitations were read from local mail previews; no external email was sent. The browser confirmed organisation creation; member invitation; duplicate-invitation rejection; invited-email binding; repeated member acceptance with one membership; member and unrelated-user access denial; owner role changes from member to billing manager to admin; admin-only member invitation; admin self-removal denial; last-owner removal denial; revoked and expired invitation rejection; ownership transfer after fresh sign-in; repeated transfer acceptance returning `accepted`; the recipient as owner and initiator as admin; and transfer entries in the activity log. The invitation page now refreshes portal context after acceptance, and transfer validation accepts Better Auth's generated user IDs.

The local schema has no paid-device, entitlement, or subscription tables, and no acceptance route writes a device assignment. This is a code and local-database check, not a production entitlement check.

### Naming migration, 18 November 2026

Applied `0002_known_eternity.sql` only to the disposable membership database from the browser check above, after saving a local copy. The account, membership, invitation, and activity row counts remained 5, 6, 4, and 10. All 10 earlier activity entries were linked to their organisation, and `PRAGMA foreign_key_check` returned no violations. A second disposable database copy with a plain-text staff audit entry also migrated cleanly; the staff entry kept a null organisation link. Drizzle reports no further schema changes. The historical `0000` and `0001` files remain intact because they may already have been applied elsewhere. Drizzle's generated SQL contained an unsupported SQLite `ALTER COLUMN` and attempted to read a new column before creating it, so `0002` was replaced with reviewed rename and index statements before the local migration.

After this migration, two new disposable users were verified and signed in through Chrome and Brave. The browser confirmed organisation creation, member invitation, acceptance by the invited verified email, an accepted invitation on reload, member access denial to the management page, role changes from member to billing manager to admin, rejection of the last owner's removal, ownership transfer after a fresh recipient sign-in, the recipient as owner and the previous owner as admin, an accepted transfer on reload, and the corresponding activity entries. The earlier checks above covered a repeated acceptance request to the server; after this migration, repeat acceptance was checked only by reloading the accepted invitation page. See the end-to-end section below for checks completed after that pass and the remaining deployment/native work.

The gaps recorded at the end of that earlier pass are superseded by the scoped local evidence in [End-to-end login and support verification](#end-to-end-login-and-support-verification-18-november-2026). Local concurrent acceptance, stale transfer sessions, last-owner demotion, forged roles, peer-admin denial, keyboard and mobile checks now have evidence. SMTP delivery and hosted Turso remain unverified.

### Dependency advisory status, 18 November 2026

The initial `npm audit` reported 47 entries (43 high, 4 moderate). The high entries are dependency-chain effects of [`picomatch` ReDoS GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf): the lockfile contains `picomatch` 4.0.7 and 2.3.2, and npm still lists 4.0.7 as the latest release. The advisory lists no patched version. The moderate chain was [`esbuild` GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99): `drizzle-kit` 0.31.11 still declares `@esbuild-kit/esm-loader`, whose `@esbuild-kit/core-utils` resolved `esbuild` 0.18.20. Drizzle Kit 0.31.11 is the latest published release; [the upstream loader issue](https://github.com/drizzle-team/drizzle-orm/issues/5304) remains open. The scoped local override described below addresses the moderate chain without downgrading Drizzle Kit.

### Dependency refresh, 18 November 2026

Updated the direct dependencies to npm's latest stable releases where they work with this application: `@tailwindcss/vite` and `tailwindcss` 4.3.5, `marked` 18.2.1, and `vue` 3.5.45. `npm outdated` now lists only TypeScript. TypeScript 7.0.2 was installed and tried, but `npm run typecheck` failed because the latest `vue-tsc` 3.3.14 loads `typescript/lib/tsc`, which TypeScript 7 does not export. TypeScript remains at the latest working 6.x release, 6.0.3. [Vue Language Tools tracks this incompatibility](https://github.com/vuejs/language-tools/issues/6156). Recheck TypeScript and Vue tooling together after upstream support lands; avoid bypassing the typecheck to make the version number look current.

After the compatible updates, a scoped `package.json` override moves only `@esbuild-kit/core-utils` from vulnerable `esbuild` 0.18.20 to patched 0.25.12. `npm ls` confirms the nested version; Drizzle migration generation and local migration, Nuxt typecheck, and production build pass. The final audit has 43 high dependency-chain entries from one `picomatch` advisory and no moderate entries; `npm audit --omit=dev` reports the same 43. npm still lists `picomatch` 4.0.7, `drizzle-kit` 0.31.11, and `vue-tsc` 3.3.14 as latest. Remove the override when Drizzle Kit drops its deprecated loader. No `npm audit fix --force` was used. Hosted migration, native desktop sign-in and SMTP delivery remain outstanding. The later end-to-end section records local membership and browser verification; dependency advisories were not re-audited during that pass.

## Runtime error evidence

### Local error check, 18 November 2026

`npm run typecheck`, `npm run build`, and `node --test tests/application-error.test.mjs` passed. A built Nitro server with a deliberately unreachable HTTPS database URL returned a 401 JSON envelope for `/api/portal/context`; its `X-Request-Id` matched the structured server log. An unknown public URL rendered the safe Nuxt 404 page, and `/maintenance.html` returned a static 200. The libSQL production path uses the web client and Drizzle's web driver so a remote Turso deployment does not load the local native SQLite binary before the handler. Local `file:` development still uses the native client. A production build run with a local `file:` URL is not supported by the packaged server; use a hosted or test HTTP/libSQL URL for deploy-preview checks.

Those earlier error checks alone did not complete membership or desktop verification. The end-to-end section below supplies additional local membership, support and browser evidence. Real SMTP, hosted Turso and the native OAuth round trip still require their own environments. Billing awaits provider, tax, and commercial choices; licensing follows its separately approved contract.

## Organisation directory evidence

`node --test tests/organisation-directory.test.mjs` checks query scoping, search, pagination, expired invitations and token omission against a disposable in-memory database. Before release, verify 401/403 responses, staff audit entries and mobile layout in a browser against a deploy preview. The new `0003` migration was applied to a disposable copy of the local membership database: the two-factor table and user flag were removed, user/account/membership counts remained 6/8/10, and `PRAGMA foreign_key_check` returned no violations. The original local database was not changed.

## Support route verification, 18 November 2026

Apply `drizzle/0004_elite_preak.sql` to each target database before deploying the support routes. It adds account-scoped
`support_ticket` and `support_message` records without attachments or documents; the earlier migrations are unchanged.
The migration applied successfully to a disposable local database at
`/private/tmp/casepacket-support-check-20261118.db`. It has **not** been applied to the hosted database.

`node --test tests/support.test.mjs` passed against disposable in-memory SQLite data. It checks account and peer-member denial, idempotent creation and replies, a simultaneous same-key submission, reply status behavior, all five status changes, bounded input, query parameter safety, customer response privacy and fixed-text audit records. A local Nuxt route check against the disposable migrated database confirmed that collection and detail endpoints return the shared 401 JSON envelope and matching `X-Request-Id` when unauthenticated. `npm run typecheck` and `npm run build` passed. These checks do not replace an authenticated browser review of forms, keyboard access, account switching, staff role revocation, and mobile layout on a deploy preview.

Before release, run `0004` on the hosted and preview databases, verify 401/403/404 and redacted 5xx responses with restricted function logs, confirm staff read/write audits, test concurrent submissions on hosted libSQL, and inspect customer and staff screens at mobile width. Use the end-to-end section below for the current local membership evidence; deployment and native desktop checks remain open. Billing still waits for provider, tax and commercial decisions; licensing follows its separately approved contract.

## End-to-end login and support verification, 18 November 2026

This section is the current local verification record and supersedes earlier statements that these local checks had not yet run. It does **not** mark any hosted migration, deploy-preview, SMTP or native desktop check passed. Subscription integration still awaits provider, tax and commercial decisions. Device licensing still awaits an approved operational contract and verification in the separate native application; no checkout, trial grant, licence, activation or device transfer was added.

### Environment and reproducible commands

Used Node 26.8.1, Nuxt 4.6.4, Better Auth 1.7.25 and headless Google Chrome 157.0.8103.80, with a fresh browser context per synthetic `@example.test` identity. All five migrations were applied to `/private/tmp/matterdraft-portal-e2e/check.db`. The server listened only at `http://127.0.0.1:3012`. The existing `.env` was not loaded by that server; SMTP and the Turso token were explicitly cleared. Verification, recovery and invitation links came from restricted local mail-preview files. Staff access and stale/unverified sessions were fixtures in that disposable database. No external email was sent and no hosted data was changed.

Exact setup commands (the `local-only` migration token satisfies Drizzle Kit's Turso configuration validator; it is not a hosted credential):

```sh
mkdir -p /private/tmp/matterdraft-portal-e2e
touch /private/tmp/matterdraft-portal-e2e/empty.env
TURSO_DATABASE_URL=file:/private/tmp/matterdraft-portal-e2e/check.db TURSO_AUTH_TOKEN=local-only npm run db:migrate
TURSO_DATABASE_URL=file:/private/tmp/matterdraft-portal-e2e/check.db TURSO_AUTH_TOKEN= BETTER_AUTH_URL=http://127.0.0.1:3012 BETTER_AUTH_SECRET=local-disposable-verification-secret-20261118 SMTP_HOST= SMTP_USER= SMTP_PASSWORD= SMTP_FROM= node node_modules/nuxt/bin/nuxt.mjs dev --host 127.0.0.1 --port 3012 --dotenv /private/tmp/matterdraft-portal-e2e/empty.env > /private/tmp/matterdraft-portal-e2e/server.log 2>&1
```

In another terminal, ran the opt-in [verification harness](../scripts/verify-portal.mjs). Playwright was already available in the machine's Codex runtime; no application dependency was added. On another machine, set `PLAYWRIGHT_MODULE_PATH` and `CHROME_EXECUTABLE` to its installed equivalents, or let the harness import an available `playwright` package and launch its Chromium. The harness deliberately accepts only loopback URLs and a `/private/tmp/*.db` database. Start the isolated server above first: it creates synthetic users and temporarily renames a support table to test a real query failure, then restores it in `finally`.

```sh
PORTAL_CHECK_DATABASE=file:/private/tmp/matterdraft-portal-e2e/check.db PORTAL_CHECK_LOG=/private/tmp/matterdraft-portal-e2e/server.log PLAYWRIGHT_MODULE_PATH=/Users/vishnu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs CHROME_EXECUTABLE='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node scripts/verify-portal.mjs > /private/tmp/matterdraft-portal-e2e/results.log 2>&1
```

### Confirmed defects and changes

- Recovery and verification-resend forms ignored returned auth failures and could show false success; reset and sign-out paths also lacked consistent failure cleanup. They now check results, show accessible safe errors and clear busy state in `finally`. Successful sign-out clears cached Nuxt data; a failed sign-out does not claim the session ended.
- Failed `useFetch().refresh()` calls set an error ref rather than necessarily throwing. Ticket/reply, invitation and account reconciliation could therefore enable actions after a failed read. Actions now remain blocked until a successful read. An uncertain ticket/reply retains its submission key and payload; fields are locked while its result is uncertain. Ticket creation also captures its original account and avoids redirecting over a later navigation.
- Support POST/PATCH routes lacked the explicit origin check used by membership mutations. The shared support-input reader now rejects missing or foreign origins before reading JSON. Direct customer and staff mutation tests cover these denials.
- The members grid's minimum content width expanded the page beyond 390 px. A zero-minimum grid child now keeps the table's horizontal scrolling inside its container.
- Off-screen mobile navigation remained keyboard-focusable, and the hand-built member dialog lacked focus containment, Escape handling and focus return. Closed navigation is now inert, open mobile navigation traps focus and restores it on Escape, and the member dialog uses the existing Reka primitives. Dialog errors are visible and announced inside it.
- Locale-dependent date strings differed between SSR and the browser. Hydration warnings included invitation URLs in development logs. Portal dates now use Nuxt's hydration-aware `NuxtTime`, preserving local formatting without those warnings. Failed invitation loads also use the safe error parser instead of incorrectly claiming every failure means the wrong email.

No schema change or new migration was needed. Existing migrations and application-owned record names were preserved. Audit records remain in the database, separate from runtime logs.

### Verification evidence

The harness completed **13 verification groups** through real routes and rendered UI:

| Area | Local evidence |
| --- | --- |
| Login | Browser sign-up, local verification/resend, keyboard sign-in, password recovery/reset and single-use reset token, non-enumerating absent-user recovery, sign-out and subsequent 401. Unverified sign-in and an existing session whose user became unverified are denied. Failed recovery/resend/reset/sign-out responses show errors without false success. |
| Membership | Browser organisation creation, invitation, exact-email acceptance, role changes to billing manager/admin and ownership acceptance. Direct API tests cover wrong-email GET/POST, expired/revoked invitations, stale transfer initiator/recipient sessions, last-owner removal/demotion, member restrictions, forged owner/admin/billing-manager invitations and peer-admin changes. Removed members lose overview, member and ticket access. |
| Concurrency | Two pending invitation-creation requests leave one pending invitation; two concurrent acceptances of a pending invitation leave one membership. Ticket and reply requests with the same key return the same record ID; changed payload with the same key conflicts. These are concurrent HTTP requests to one local Nitro process, not proof of hosted multi-instance behavior. |
| Customer support | Browser create/read/reply; literal HTML is displayed as text. Another account, an unrelated user, a peer member and a removed member cannot read/reply to another creator's ticket; peer lists omit it. Invalid JSON, oversized input and missing/foreign mutation origins are rejected. |
| Staff support | Browser list/read/reply/status, all five statuses through the API, fixed-text read/write audit events, and closed-ticket reply denial. Every tested internal endpoint rejects absent/revoked super-admin access; an active support-operator role and an unverified staff user are also denied. Revocation is checked in an existing browser session and direct mutation requests. |
| Privacy and errors | Customer JSON omits staff metadata and staff submission keys. Peer/revoked-staff browser responses omit ticket text. Actual query failure returns safe 503; tested 400/401/403/404/409/422/429/503 responses have matching header, body and structured-log request IDs. Captured logs from the final run contain no synthetic ticket-text sentinel, credential, invitation/auth token, SQL or hydration mismatch. Unexpected 500 behavior is covered by the error-contract unit tests, not an injected production crash. |
| Uncertain results | Browser interception forwards a real ticket/reply write, then substitutes 503 for its response. A subsequent failed reconciliation keeps submission blocked; successful reconciliation/retry with the original key leaves exactly one row. Auth failure responses are also intercepted; these are browser failure simulations, not SMTP or platform-outage tests. |
| Keyboard/mobile | 390 × 844 CSS-pixel checks cover auth, accounts, members, activity, customer/staff ticket list/conversation and staff directories; 1280 × 844 checks cover account menus/switching. Tab/Enter/Escape checks cover navigation containment, member-dialog focus/return, form submission and account switching. Account changes clear ticket drafts. Page-width assertions and screenshots were checked; member tables scroll internally. No uncaught browser errors; `PRAGMA foreign_key_check` returned no violations. |

The final run printed `Completed 13 verification groups`; its screenshots are in `/private/tmp/matterdraft-portal-7f1e1898`, and its output is `/private/tmp/matterdraft-portal-e2e/results.log`. These are temporary local artifacts, not committed release evidence. This is Chrome viewport emulation, not physical-phone, touch, screen-reader, cross-browser, full WCAG, production-performance or complete visual-regression certification. Screenshots of the members/dialog and customer/staff conversations were visually inspected in addition to automated width/focus assertions.

Final required checks and exact commands:

```sh
npm run test > /private/tmp/matterdraft-portal-e2e/test.log 2>&1
npm run typecheck > /private/tmp/matterdraft-portal-e2e/typecheck.log 2>&1
TURSO_DATABASE_URL=https://127.0.0.1:9 TURSO_AUTH_TOKEN=local-only BETTER_AUTH_URL=http://127.0.0.1:3012 BETTER_AUTH_SECRET=local-disposable-verification-secret-20261118 SMTP_HOST= SMTP_USER= SMTP_PASSWORD= SMTP_FROM= CASEPACKET_EARLY_ACCESS_GOOGLE_SHEETS_URL= CASEPACKET_EARLY_ACCESS_GOOGLE_SHEETS_SECRET= npm run build > /private/tmp/matterdraft-portal-e2e/build.log 2>&1
```

`npm run test`: **36/36 passed**. `npm run typecheck`: **passed**. `npm run build`: **passed**, with Vite warnings about public font paths left for runtime resolution and Nuxt console-timer warnings during concurrent prerendering. The font files are present under `.output/public/fonts`; those build warnings were not counted as browser or hosted verification. The build used an unreachable loopback database endpoint to ensure it could not contact hosted data; the browser suite used the local development server, not the packaged production server with `file:` SQLite. The existing early-access test intentionally logs a mocked webhook failure; it does not send a request to the real webhook.

### Checks still required before release

| Environment | Outstanding work — not passed locally |
| --- | --- |
| Netlify deploy preview, isolated secrets/database | Repeat authenticated login/membership/support and revocation checks over HTTPS; verify secure HttpOnly cookies, origin/CSRF behavior and rate limits through the proxy; inspect SSR HTML/payloads and restricted function logs; correlate all safe error statuses including real dependency/time-out failures. Test static `/maintenance.html` while the function is unavailable and failures before Nitro starts. Check cache isolation, deployed font requests, browser back/forward after sign-out and platform log access/retention. |
| Hosted preview Turso/libSQL | Apply all unapplied migrations after checking target history, verify foreign keys/data preservation, concurrent writes across independent connections/function instances, transaction/rollback behavior under latency/outage, backup and restore. No hosted schema or data was inspected or changed in this task. |
| Controlled ZeptoMail delivery | Exercise verification and resend, reset and invitation delivery, expired links, provider failures and timeouts, sender configuration and delivery recovery. Check how the portal reports delivery failure after saving an invitation. |
| Separate native desktop app, supported operating systems | Register the public OAuth client; verify discovery metadata, external-browser Authorization Code + PKCE S256, state validation, exact private-scheme callback, code exchange/replay rejection, secure OS token storage and refresh/revocation. Portal sessions and local tests prove none of these native behaviors. |
| Product decisions plus provider/native sandboxes | Exercise test checkout and upgrades against the hosted provider. Confirm the merchant, tax and commercial terms, then verify the native entitlement, expiry, transfer and recovery contract before enabling paid use. |

## December release results

A verified payment starts the purchased term at payment time and ends an overlapping staff grant. A staff grant scheduled to begin within the paid window is revoked. Staff grants outside that window stay in place. Renewals start after overlapping purchased access, preserving its remaining days. If the purchase has fewer seats than are already assigned, overlapping staff access stays in place and the purchase is scheduled after it. Reconciliation records the purchase, its single term, staff revisions and audit events in one transaction. The signed synthetic webhook tests replace the provider call with a captured-payment fixture. The overlap update passed 91 portal tests, typecheck, formatting and the isolated build. A loopback Chrome run with synthetic test keys and a stub Razorpay response confirmed the checkout notice, the purchased term and ended staff access in Plans & billing, and purchased and ended rows on the internal customer and organisation screens.

### Results on macOS, 5 December 2026

- **Portal checks.** Typecheck, 90 tests, the isolated `.nuxt-verify` build and formatting passed. Signed webhook tests cover an accepted payment, replay, rejected signature, an overlapping staff term and v4 grant issuance.
- **Portal browser and HTTP.** Four release groups passed on a disposable database with migrations through `0050`. They cover both staff term screens, grant and extension, reduction refusal with occupied seats, revocation, the exact billing expiry shown in IST, and the contact action. Real OAuth and desktop routes exercised v3 trial compatibility, v4 term activation and refresh, seat reassignment, trial and paid computer limits, replacement, and failed refresh after revocation. The revoked term's previously issued grant still verified with its signature and unexpired deadline. The browser checks covered 390-pixel staff and billing views. An incidental development-homepage hydration mismatch in the early-access form was observed when fixture sign-ups redirected there. The release harness now uses the normal sign-in callback for verification.
- **Reporting.** The desktop notice browser test confirmed the bridge calls for a rendered notice and withdrawal. Rust tests confirmed that queued reports wait for the persisted notice, legacy and explicit settings can upload, and withdrawal and deletion bypass the gate. The portal accepted a synthetic job packet and showed one additional completed job and active account. Diagnostics did not increase real-use coverage. Intake rejected packets containing document or matter IDs, filename, path, prompt or output fields, and rejected a later upload after portal withdrawal. The fixture used only the protocol's synthetic account, installation, event and job IDs. The portal journey posted fixtures directly. A native AI job and capture of its own outgoing packet remain to be verified.
- **Desktop checks.** The reporting-enabled Tauri run passed 136 tests with 31 ignored. The frontend build and 90 unit tests passed. Three focused Chromium tests passed for reporting, read-only admission after offline expiry and the current Key Information entry point. The app compiled and launched via `./dev.sh --local-trial` against the separate loopback portal. A temporary local app wrapper made the debug window accessible and reached the native “Complete sign-in in your browser” state. The macOS authentication form was unavailable to automation. Sign-in completion, workspace choice, PIN entry, staff-term write access, Settings expiry and next online check, expired-session read access and clock rollback remain for the packaged staging round trip.
- **Known failures.** The preparation-draft browser test timed out looking for a dialog named **Key information**. The click took the document-inspector route, which has been the production behavior since desktop commit `1326cf2`, an ancestor of the first reporting integration commit. The failure snapshot showed the inspector action. The test still expects the earlier dialog, so it was left for the AI rebuild. The Rust core suite reproduced the pre-existing HEIC/TIFF primary-colour assertion, with 392 passed, one failed and eight ignored. The assertion was left as-is.

### Native reporting follow-up, 5 December 2026

A synthetic verified customer and staff account were prepared on the loopback portal. The staff-granted term went through the standard term service. The local staff analytics baseline showed zero active accounts and zero feature jobs. The smallest approved document model was Qwen3.5 2B Q8_0 (2.01 GB). A matching local copy passed the catalogue digest check and required no download.

The reporting-enabled desktop launched. The first visible workspace restored an expired offline session. A retry through a temporary loopback capture proxy did not present the macOS sign-in form. The owner reproduced that behavior with the plain `./dev.sh --local-trial` command, with reporting enabled and without the proxy. The portal had zero native refresh tokens, computer registrations and reporting installations for the synthetic customer. The capture contained no requests for that account.

The native job, queue behavior before the notice, exact packet inspection, dashboard changes and both withdrawal directions remain open. Repeat them after desktop browser sign-in works. The pre-existing local-trial database was preserved. The temporary services and credentials were removed.


The local macOS sign-in follow-up moved the debug flow to the default browser and the exact loopback callback. The browser form, OAuth consent, PKCE exchange and signed-in workspace claim passed in Chrome. The desktop suite passed 141 tests, including a real loopback connection and rejection of a stale callback. The portal passed 91 tests, typecheck, formatting and the isolated build. The resumed test started the portal and desktop with the plain `./dev.sh --local-trial` command. UI automation could not attach to that unbundled desktop. No desktop session or reporting packet was recorded for the synthetic customer, so the native AI job and opt-out round trip remain unverified.
