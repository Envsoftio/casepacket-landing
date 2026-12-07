# CasePacket portal foundation

## CasePacket rollout

Deploy the portal at `https://casepacket.legal` for browser sign-in, desktop sign-in, installers and updates.

1. Set `BETTER_AUTH_URL=https://casepacket.legal` and use the CasePacket settings in [the example environment](../.env.example).
   Reuse the existing database, Better Auth secret, trial signing key and ID, vault recovery encryption key, Razorpay
   webhook secret, ZeptoMail credentials and Apps Script receiver. Point hosted billing integrations to the CasePacket routes.
2. Keep production OAuth retirement on hold. Stage the signed CasePacket release and stable download selector in a preview. From a verified customer session, check the signed installer and run `npm run desktop:verify-installers -- <stable-tag>` with the preview release reader credential. Verify the platform's installer signature and run the installed upgrade from the published release.
3. `npm run db:migrate` refuses to apply pending OAuth retirement. It checks the journal for [0039](../drizzle/0039_casepacket_only_desktop_client.sql), [0042](../drizzle/0042_retire_matterdraft_desktop_client.sql) and [0045](../drizzle/0045_remove_retired_desktop_callbacks.sql) before migrating. Run the retirement sequence only against an explicitly selected disposable local file with `--allow-disposable-oauth-retirement` outside production. If the hosted database is behind one of those migrations, leave it at its current revision until the cutover is separately authorized.
4. The application accepts the CasePacket desktop authorization flow. The previous client cannot authorize or refresh through the current application. The production migration gate keeps existing database rows intact until the cutover is separately authorized.

`CASEPACKET_SITE_URL` defaults to `https://casepacket.legal` for public canonicals, structured data and discovery.
`BETTER_AUTH_URL` is the trusted portal origin for browser requests, authentication and account email. Set the matching
origin for each preview. Existing payment links keep the callback URLs they were issued with.

The current portal reads and writes CasePacket version 2 recovery records. Earlier records stay in their original format and require a portal release that supports their binding.

Apply [`0044_qwen_q8_only`](../drizzle/0044_qwen_q8_only.sql) and deploy the model catalog API before distributing
the Q8-only desktop. The migration moves Qwen download controls and tier-level reporting to the family IDs
`qwen3.5-2b`, `qwen3.5-4b`, `qwen3.5-9b` and `qwen3.5-27b`. Historical reports retain the SHA-256 and artifact
metadata of the release they used. Confirm the default and published catalogs deliver Q8_0 for all four tiers.

The footer, public policies and their Markdown exports use `hello@casepacket.legal`. If a deployment sets
`CASEPACKET_SUPPORT_EMAIL`, use the verified recipient for support, account security, billing and grievances.
`ZEPTOMAIL_FROM` controls the outbound sender for account email.

Local development defaults to `.data/casepacket-dev.db`. Set `TURSO_DATABASE_URL` to select another database.

The product scope is user login, subscription management, device licensing and support tickets. Organisation membership and staff administration support those workflows. Optional AI setup, diagnostics and feature reporting follows the CasePacket AI PRD §6D. See `PRD_CUSTOMER_AND_ADMIN_BACKEND.md`.

The account download list and installer transfer honor `CASEPACKET_DESKTOP_PLATFORMS`. Omit it to offer only `macos-arm64`. To change the list, use comma-separated platform IDs. The selected release must contain every enabled installer. An empty list disables account downloads. Keep Windows and Linux off the production list until their account and licensing support is qualified.

Apply `0048_licence_terms_and_seats` after `0047_ai_reporting_defaults` before deploying the desktop licence endpoint. The migration carries verified paid purchases into licence terms. Staff can grant or revise terms from customer and organisation details. Organisation owners and administrators manage assignment from Members. The personal owner receives the seat on desktop activation. Set `CASEPACKET_LICENCE_OFFLINE_DAYS` to the approved duration in days. It defaults to 14, and a signed grant expires by the term's exclusive end. The desktop can use saved v3 trial grants and older portal trial endpoints during rollout. The trial service honours existing trials and issues a new one only once per verified person.

Apply `0049_licence_computers` after `0048_licence_terms_and_seats` before enabling computer-bound v4 grants. The desktop signs a five-minute challenge with a per-workspace Ed25519 installation key. It stores the key in the existing private desktop credential directory, outside matter backups. Copying the complete app-data directory can copy the binding. This fallback avoids introducing a Keychain prompt in ad hoc packages. An active trial supports one registered computer and a licence assignment supports two. `CASEPACKET_LICENCE_REPLACEMENTS_PER_30_DAYS` defaults to three replacements per 30 days. Staff can approve one further registration for 24 hours. The holder can remove a computer after recent portal sign-in. Organisation administrators and super admins must supply a reason when removing another member's computer. A removed computer can use its existing grant offline until expiry. The portal keeps the v3 trial route for installed older desktops.

Computer registration verification, 5 December 2026. The portal suite passed 86 tests, including forged, expired and replayed challenges, concurrent registration of the last slot, the trial and paid limits, removal and staff-approved replacement. The desktop Tauri suite passed 127 tests, including wrong-computer rejection. The portal typecheck, production build and formatting passed. Packaged sign-in and production email delivery remain unverified.

An expired desktop session leaves the local workspace available through its verified grant deadline. Users can sign in again to restore reporting, downloads, recovery and grant refresh. The app records a protected last-seen time at work admission and once every ten minutes while a workspace is open. If the startup clock is more than five minutes behind that record, the app requires online verification for new work and allows reading existing files and saved bundles.

Offline verification, 5 December 2026. The macOS Tauri suite passed 129 tests, including saved workspace restore after removing an expired login, a restarted clock behind the protected record, the five-minute tolerance and a simulated sleep interval. The frontend build, 90 unit tests and three focused account and offline browser journeys passed. Physical sleep, reboot and timezone change on a packaged app remain unverified.

The current macOS desktop stores portal credentials, trial and licence grants, the offline account record and the installation signing key in private `0600` files under app data. They are outside workspace folders and backups. Ad hoc builds use these files without Keychain prompts. The Developer ID migration and signed-update qualification are tracked in ONB-10. [Desktop onboarding tasks](../TASKS_DESKTOP_ONBOARDING.md)

### Desktop model catalogue

Apply `0050_signed_model_catalog` after `0049_licence_computers`. The migration carries forward published Apple Silicon variants and their existing download controls. The version 2 response keeps its field names and Q8_0 compatibility filter.

The desktop uses the HTTPS variant catalogue at `/api/ai/model-catalog?catalog=variants&version=3`. Approved Q4_K_M and Q5_K_M variants are available through this endpoint. The portal uses `stable` by default. Pilot builds set `CASEPACKET_AI_CATALOG_CHANNEL=pilot`. Deploy the portal before distributing the matching desktop build. Desktops configured for the retired signed endpoint need an update and an online refresh. The v2 endpoint keeps its Q8_0 compatibility filter and honours retirements and revocations.

Super admins use **AI models → Catalogue variants** to draft, approve, publish, retire or revoke a model with a recorded reason. Document model approvals require an evaluation reference. `CASEPACKET_AI_CATALOG_SOLO_APPROVAL=true` permits the author to approve a pilot variant. Stable approval requires a second super admin. A retired variant still authorizes installed copies. Revocation withdraws that digest for every platform and channel at the next catalogue refresh. An approved replacement can be attached.

Publish corrections as new catalogue revisions. The desktop rejects any sequence lower than its cached one and any catalogue that omits an already observed revocation.

Variant catalogue verification, 5 December 2026. The portal's 87 tests, typecheck and production build passed. The built loopback portal delivered synthetic Q4 and Q5 variants, applied a revocation on refresh, kept the exact v2 response shape, and returned 404 for the retired signed endpoint. The macOS Tauri suite passed 133 tests, including checksum rejection, cache upgrades, and revocation across channel changes. Packaged desktop refresh and live worker cancellation remain open.

The earlier signed catalogue verification also exercised the staff publication form in Chrome at 390 pixels.

Windows and Linux account qualification, 5 December 2026. The portal accepts Vulkan model-attempt reports. The portal's 87 tests, typecheck and production build passed. The Linux x64 Rust check passed in an offline container and the Windows x64 Rust check passed using LLVM-MinGW. A loopback transport test confirmed that the portable HTTP client stops at a redirect without forwarding credentials. A fresh macOS local-trial profile launched and opened browser sign-in. Installed Windows and Linux callback delivery, credential storage, offline enforcement and reporting remain open. Use a loopback HTTP portal in debug builds or an HTTPS test portal in verification packages. [ONB-11 acceptance](../TASKS_DESKTOP_ONBOARDING.md#windows-and-linux-account-qualification)

Licence and seat verification, 5 December 2026. Portal typecheck, 83 tests, production build and formatting passed. Tests verified personal grants, firm seat assignment and reassignment, concurrent last-seat allocation, member removal, term revision and revocation, legacy trial grants and one new trial per person. The desktop passed 127 Tauri host tests, the frontend build and 90 unit tests, and four focused browser journeys. Paid activation through a packaged desktop against a deployed portal remains unverified.

Platform guard verification, 5 December 2026. The portal tests covered default, multi-platform, disabled, and direct installer lookup cases. Portal typecheck, production build and formatting passed. The macOS Tauri suite passed 124 tests, including the portable release channel and read-only admission rules. The desktop frontend build and 90 unit tests passed. The Rust core rerun reproduced the existing native HEIC/TIFF colour assertion. Native Windows and Linux packages and the local trial round trip remain unverified for this phase.

Apply `0046_ai_reporting_coverage` and `0047_ai_reporting_defaults` in order after `0045_remove_retired_desktop_callbacks` in a backed-up database before deploying the portal. Set `CASEPACKET_AI_AGGREGATE_RETENTION_DAYS` to the approved daily summary retention period from 1 to 365 days. The default is 90 days. Raw report retention is 90 days. Deploy the portal before distributing the updated desktop package so signed in workspaces can enroll and send usage reports.

Default reporting verification, 5 December 2026. Portal typecheck, 80 tests, production build, static generation, SEO verification and formatting passed. The migrated SQLite fixtures covered automatic enrollment, prior category preferences, a portal opt-out before the first installation, deletion, and rejection of stale uploads and legacy attempts to turn reporting back on. The desktop build and 90 frontend tests passed. The Tauri host suite passed 123 tests with 29 ignored, and all five reporting tests passed after the legacy preference migration change. Two focused desktop browser tests passed, covering the notice on a 390-pixel viewport, opt-out across relaunch, and local privacy controls. A packaged desktop and live portal round trip remain unverified.

The Rust core suite reproduced the known native HEIC/TIFF colour assertion. The all-targets rerun passed with that test excluded. The full desktop browser run passed 50 tests. The reporting settings fixture passed on rerun after its expectations were updated. The preparation draft scenario still failed in isolation while waiting for the Key information dialog.

## Navigation, loading and motion — 26 November 2026

Dashboard routes use non-blocking `useLazyFetch` on client navigation. The destination heading and shared loading placeholder render before API results; the layout's context request also runs without blocking client navigation. Server rendering still awaits data and checks redirects. Home, Download and Billing use Nuxt's distinct route keys instead of sharing an account-only key. Checkout-return handling waits for billing data before checking payment status.

`PortalAsyncContent` crossfades loading and results over 200–300 ms, preserves mounted content during refresh, and fades refresh feedback without resetting forms. Notices and menus use the same motion curve. Reduced-motion CSS disables these effects. Existing API authorization and mutation guards remain in place.

Verified locally in Chrome: Download and Billing headings appeared 21 and 25 ms after navigation while real API responses took 1.5–1.7 seconds. With an additional two-second response delay, loading placeholders appeared and the frame observer recorded no blank frames. Reviewed the 390 px loading layout, checked that it did not overflow, simulated a failed Download request, and verified inline error/retry recovery. Anonymous SSR checks for the account Download route, workspace management and `/portal` still redirect to sign-in. Type checking, production build, formatting and all 42 existing tests passed. Staff pages received the same loading implementation but were not interactively exercised with a staff account in this check; reduced motion was checked in CSS, not through an OS setting. API latency itself is not eliminated by this navigation change.

## Workspace manager sizing and hover — 26 November 2026

Manage workspaces uses one 640 px maximum-width column, 56 px minimum-height workspace rows, and a 48 px creation disclosure. The expanded form has 16 px padding and 44 px controls. Long workspace names wrap while the chevron retains its size. Hover feedback fades inside the rounded list border without changing row geometry; keyboard focus remains visible. Disclosure and hover animations respect reduced motion.

Verified in Chrome at desktop and 390 px mobile widths, including the expanded form and a temporary long-name preview with an organisation role. Neither mobile case overflowed. Forced hover in light and dark themes stayed inside the border; measured row bounds were identical with hover on and off. Keyboard disclosure activation and focus were checked. Temporary preview data was removed, and no organisation was created. Type checking, the production build and formatting passed.

## Local setup

1. Use Node from `package.json`, install with `npm ci`, and set the variables in `.env.example` in local `.env`. Keep `.env` out of Git.
2. For a disposable local portal, run `TURSO_DATABASE_URL=file:/private/tmp/casepacket-dev.db npm run db:migrate -- --allow-disposable-oauth-retirement`. Use that same database URL for the local server.
3. Run `npm run dev` and open `http://localhost:3000/sign-up`.
4. With both ZeptoMail variables unset, local account emails are saved as JSON in `.data/mail-preview/`. Open the verification URL from the latest preview. To test delivery, configure the server variables below and use an account whose email you control.
5. Sign in and verify the account email. Grant the initial super-admin capability with `npm run staff:grant-access -- user@example.com "Initial administrator bootstrap"`. This command changes the configured database and records an audit event; check its target before running it. Staff API routes check the active staff role on every request.

## Account email

The Nuxt server uses Nodemailer to send verification, welcome, password reset, organisation invitation and ownership transfer emails. It connects to `smtp.zeptomail.com` on port 587, requires STARTTLS, and authenticates as `emailapikey`. Set these variables in the ignored local `.env` for a delivery check or in the hosting server environment for deployment. [ZeptoMail SMTP setup](https://www.zoho.com/cpaas/help/smtp-home.html)

Account emails use `server/assets/email/account-email.hbs`. With SMTP disabled in development, the preview JSON includes the rendered `html` and plain `text`. To see the design in a browser, save the `html` value as a local `.html` file and open it while the Nuxt server is running. Preview files contain private account links.

Apply migration `0018_account_welcome_email.sql` before deploying. Successful email verification claims one welcome email per account. Delivery failure is logged after verification, and the account can still sign in.

Signed-in users can change their password from the profile menu. The portal checks the current password and ends other portal sessions. **Forgot password?** on the sign-in page sends a reset link.

| Variable | Value |
| --- | --- |
| `ZEPTOMAIL_SMTP_PASSWORD` | The password from the Agent’s SMTP tab. Enter the raw value without an HTTP authorization prefix. |
| `ZEPTOMAIL_FROM` | A sender address on a domain verified for that ZeptoMail Agent. Emails use the display name `CasePacket`. |

The server reads both values at runtime. Deployment requires both. For a delivered-email smoke test, set `BETTER_AUTH_URL` to the browser origin where you will open the verification and reset links. Open and click tracking are disabled for account emails.

## Super Admin Dashboard

The dashboard at `/internal/overview` shows solo and firm account activity, tickets needing a response, and the service checks. Apply `0005_service_failure_counts.sql` before deploying it. Failure counts include API responses observed by Nitro when Turso is reachable. Use production monitoring for hosting outages and database downtime.

## Licence plans and trials

See [Licence catalogue and test checkout](#licence-catalogue-and-test-checkout) for setup and plan management.

Account owners and billing managers see the published plans for their selected account in **Plans & billing**. Owners can start the trial from Home or Plans & billing. The server records a 168 hour trial and returns the original grant on retries. The trial requires no payment details and ends automatically. Device assignments, signed offline entitlements and feature enforcement require the separate desktop integration.

## Desktop installers

Home links to **Download and install** inside the signed-in workspace. The server reads the newest complete build from
private [`Envsoftio/advocate_app` GitHub Releases](https://github.com/Envsoftio/advocate_app/releases). Configure
`CASEPACKET_RELEASES_GITHUB_TOKEN` in Netlify with Functions scope. Use a fine-grained token restricted to that
repository with **Contents → Read-only**. The server requires the Apple Silicon installer and offers any other packages
in the selected release. It prefers the newest eligible stable release and offers a self-signed release when a stable one
is unavailable.
It caches the installer list for five minutes. A successful availability probe confirms the tag and download bytes.
Signature and installed-upgrade checks are separate release checks.

The installer list and transfer require a verified customer with access to the selected account. The transfer endpoint records the user, platform, exact release tag and request time in `desktop_download`. Super Admins can review requests under **Installer downloads**. GitHub normally issues a short-lived download redirect, which goes straight to its release CDN. A recipient can reuse that URL until it expires. If GitHub returns the bytes directly, the portal streams the response within the hosting platform's response limits.

Signed-in desktop clients check `/api/desktop/updates/unsigned` or `/api/desktop/updates/stable` using their
portal OAuth session. On the unsigned channel, Apple Silicon clients that send `?platform=darwin-aarch64`
read `latest-darwin-aarch64.json` on the private `desktop-unsigned-updates` branch. A missing Apple Silicon
pointer falls back to `latest.json`. Older clients and other platforms use that shared pointer. The stable
channel resolves GitHub's Latest designated release. The portal returns HTTP 204 when a requested platform
has no package. Tauri verifies each update using the channel's embedded public key.

The update routes use the same `CASEPACKET_RELEASES_GITHUB_TOKEN` as the installer routes. From the portal
repository run `npm run desktop:verify-updates` with the token set in the environment or in the local `.env`.
It reports the served version or “no update” for the unsigned and stable Apple Silicon channels. It exits
with status 1 if either check fails.

| Reason | What to check |
| --- | --- |
| `release_token_missing` | Set `CASEPACKET_RELEASES_GITHUB_TOKEN` in the portal environment. |
| `release_token_rejected` | GitHub returned 401. Check that the token is valid and unexpired. |
| `release_repo_inaccessible` | GitHub denied repository or release access. Grant the token **Contents → Read-only** on `Envsoftio/advocate_app`. |
| `github_unavailable` | The GitHub request failed, timed out, was rate limited, or returned a server error. Check network access and GitHub availability. |
| `release_feed_invalid` | Check the release pointer, manifest, version, signature field and required assets. |

Reason codes appear in the verifier and server error logs. Desktop clients continue to receive the existing
portal error response.

Deploy the portal before advancing the Apple Silicon feed. The release tool checks for
`X-CasePacket-Update-Protocol: 2` on the protected metadata route. Older Apple Silicon installations that use
the shared or direct GitHub feed need one manual installation to join the Apple Silicon feed.

If GitHub is unavailable, the page shows an error and retry action. When there is no complete release in the download
channel, the page shows an unavailable state. Verify a signed-in browser download and a clean-device installation for
each published build. For an isolated browser check, start the disposable Nuxt portal with
`--import ./scripts/mock-github-release.mjs` immediately after `node`, then run the harness with
`CASEPACKET_PORTAL_CHECK_INSTALLERS=1`. The fixture returns a synthetic release and dummy download bytes without
publishing them.

Local verification on 26 November 2026: the production build, type check, 43 unit tests, changed-file formatting and direct execution of the packaged release selector passed. The selector returned all four verified public `v0.1.1-unsigned.7` URLs and omitted the direct URLs from the list API response. The broader browser harness stopped during its production-mode account email setup before reaching downloads, so authenticated browser handoff and visual review of this change remain unverified.

## Desktop authorization contract

Migration `0039_casepacket_only_desktop_client` provisions the public native client `casepacket-desktop`, its
authorization-code and refresh grants, its PKCE requirement and its audit record. The desktop app uses the same client ID.
The super-admin overview reports the registration's status. A missing or disabled registration requires administration
or deployment repair. On macOS, sign in online with the same account after upgrading to reopen the existing vault.
CasePacket stores offline access under `casepacket-desktop` and the configured portal origin.

When the registered desktop app requests a fresh login, the dashboard sign-in form tells the user that signing in will open the desktop app. The form then completes the signed request and returns directly to the desktop callback. The regular consent page remains available for other OAuth requests.

The desktop app handles `legal.casepacket.studio:/oauth/callback` as a private-use URL scheme. It opens the system browser to the server's OAuth authorization endpoint and uses Authorization Code with PKCE `S256`. Generate a fresh verifier, challenge, and unpredictable `state` for each attempt. Use the built-in public client ID for token exchange without a client secret. On callback, verify `state`, exchange the code with the original verifier, and store tokens in the operating system's secure credential store. The portal does not receive local matter or document content.

CasePacket reads current personal and organisation memberships from `casepacket_accounts` and trial status from
`casepacket_trials` at UserInfo. These claims are scoped to the audited CasePacket desktop client.

The authorization server's public metadata and a full native round trip must be checked against the desktop application before release. The web portal alone cannot verify OS scheme registration or token storage.

For a focused regression run against an isolated local server, run
`CASEPACKET_PORTAL_CHECK_URL=http://127.0.0.1:3012 CASEPACKET_PORTAL_CHECK_DATABASE=file:/private/tmp/casepacket-portal-e2e/check.db node scripts/verify-desktop-auth.mjs`.
Use the disposable-server setup below, with ZeptoMail credentials unset. The check creates synthetic customers, verifies
sign-in and workspace claims without a registration call, exercises PKCE, rejection of unregistered callbacks and
code replay, and verifies refresh rotation and disabled-client rejection. `npm test` also covers fresh installs and
upgrades, including cleanup of both historical redirect encodings and preservation of grants and disabled state.

#### Rehearse the manual cutover

Build the last pre-rebrand Nuxt revision (`b387090`) and the candidate in separate disposable checkouts. Use the same
loopback origin, file-backed database, test auth secret, and Ed25519 trial signing key for both. Run the earlier
migrations and enable trials with that revision's environment names. While the earlier server is running, record the
published client's sign-in and its signed grant using the candidate's test script.

```sh
node scripts/verify-published-desktop-cutover.mjs before http://127.0.0.1:3012 \
  file:/private/tmp/disposable-cutover.db /private/tmp/disposable-profile.json /path/to/trial-public.pem
```

Stop the earlier server and run `npm run db:migrate -- --allow-disposable-oauth-retirement` twice with the same explicitly supplied disposable file URL. Start the candidate with its `CASEPACKET_*` trial settings. To serve the mock stable release, set
`CASEPACKET_PORTAL_CHECK_STABLE_INSTALLERS=1` and start it with `node --import ./scripts/mock-github-release.mjs
.output/server/index.mjs`. Use the same fixture and public key.

```sh
node scripts/verify-published-desktop-cutover.mjs after http://127.0.0.1:3012 \
  file:/private/tmp/disposable-cutover.db /private/tmp/disposable-profile.json /path/to/trial-public.pem v0.1.2
```

The mock exercises the download routes. To test native first sign-in, append an unused path such as
`/private/tmp/native-sign-in.json` to the `after` command. Keep the loopback portal running and immediately run the
desktop's `casepacket_vault_reopens_after_online_sign_in` test with that fixture. It exercises sign-in with a
vault created by the current CasePacket build. This rehearsal does not clear the production OAuth retirement hold.

### Desktop trial activation

Desktop activation uses the existing account trial records. Set `CASEPACKET_DESKTOP_TRIAL_SIGNING_KEY_ID` and provide
the Ed25519 PKCS#8 PEM in the server secret `CASEPACKET_DESKTOP_TRIAL_SIGNING_KEY`. New trials are enabled by default.
Set `CASEPACKET_LICENCE_TRIALS_ENABLED=false` to pause new trials. Existing trials keep their original expiry.

Desktop licensing issues a signed grant bound to the installation. Trial activation requires an eligible account owner. Open the workspace online in CasePacket to renew offline trial access with the original trial expiry.

Build the macOS app with `CASEPACKET_TRIAL_VERIFY_KEYS` set to the matching key ID and unpadded base64url encoding of
the raw 32-byte Ed25519 public key, in the form `key-id:public-key`. The build accepts a comma-separated list for
overlapping key rotations. Keep the private key on the server. For the isolated OAuth smoke test, set
`CASEPACKET_PORTAL_CHECK_TRIAL_PUBLIC_KEY` to the matching public PEM to exercise activation and verify that retries
keep the original expiry.

After sign-in, the desktop opens a sole workspace and starts or resumes its trial automatically. Owners with multiple
workspaces start or resume access when they choose a workspace. Web registration, browser sign-in and installer
downloads leave the trial unused. The database records the customer who started each trial and its start and expiry
times. In the Super Admin Dashboard, **Browse customers who used a trial** opens the filtered customer directory.
Open a customer to see their free trial history.

For local testing, run `./dev.sh --local-trial` from the desktop checkout to start a loopback portal with an isolated
database and matching signing and verification keys. Use a synthetic account and local mail previews. The former portal trial-start POST
returns 404, and the portal continues showing existing trial dates. Configure the matching GitHub repository variable
`CASEPACKET_TRIAL_VERIFY_KEYS` before releasing the macOS package. Verify the staged portal and packaged app together
before distributing the enforced build. Roll out the desktop and portal together.

On macOS, the local-trial debug build opens the default browser and receives the authorization response at
`http://127.0.0.1:3018/oauth/callback`. The listener binds to loopback while sign-in is pending. The launcher registers
the exact callback in the local-trial database and enables local reporting. Packaged builds use the private-use callback
described below.


## Deployment prerequisites

- Netlify must receive `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `BETTER_AUTH_URL` (the exact HTTPS portal origin), `BETTER_AUTH_SECRET`, `ZEPTOMAIL_SMTP_PASSWORD` and `ZEPTOMAIL_FROM` as server environment variables. Use separate database and secrets for deploy previews. Never use the local development `.env` in Netlify.
- Netlify uses `npm run build` with the Nitro `netlify` preset. The preset writes public files to `dist` and generates the server function for the portal and its API routes.
- Run migrations against each target database before its release. Arrange database backups and restore verification before accepting production accounts.
- The desktop app and portal use `legal.casepacket.studio:/oauth/callback`. Verify control of the private-use scheme's
  reverse-domain namespace before publication. [OAuth 2.0 for Native Apps](https://www.rfc-editor.org/rfc/rfc8252.html#section-7.1)
- Review dependency advisories and the remaining manual checks before production launch. Local query, error-contract and opt-in route/browser checks exist. The release still needs the deployment, ZeptoMail delivery and native desktop checks listed below.
- Rotate the existing early access Google Apps Script shared secret before deployment. Its old value was present in the tracked `.env.example`; the local value has been moved to ignored `.env`.

## Organisation membership slice (local verification)

Apply `drizzle/0001_eager_luke_cage.sql`, `drizzle/0002_known_eternity.sql` and `drizzle/0003_loose_mastermind.sql` with `npm run db:migrate` against the intended database before using these routes. The first adds invitations; the second renames application-owned records and columns without discarding existing accounts, memberships, invitations, or activity. The third removes the unused two-factor table and user flag after the product decision to use verified individual staff accounts without MFA. These migrations have not been applied to the hosted database by this change. Keep `BETTER_AUTH_URL` set to the browser origin so invitation links work. Production invitation delivery uses ZeptoMail. The local preview stores invitation emails under `.data/mail-preview/` with restricted file permissions.

Signed-in verified users can create an organisation from `/portal`. The organisation owner or admin can use `/a/:accountId/members` to invite, revoke, manage roles, or remove members according to their role. Owners can request transfer to an existing verified non-owner member. The recipient opens `/invite/:token`, signs in with the exact verified invited email, and accepts. The recipient must have a session created within ten minutes for ownership acceptance; the initiating owner also needs a recent session. The transfer makes the recipient owner and the initiator admin. Activity is visible at `/a/:accountId/activity`; super admins can see the organisation list at `/internal/organisations`.

Membership acceptance does not create a subscription, entitlement, device assignment, or document permission. Invitation links expire after seven days. Revoke an invitation and submit a new one to reissue it. If email delivery fails after the invitation is saved, the members screen reports that state. Revoke and reissue after delivery recovers.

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

## Application errors and runtime logs

Application-owned `/api/portal`, `/api/accounts`, `/api/membership`, and `/api/internal` failures use `{ "error": { "code", "message", "requestId", "retryable" } }` with the corresponding HTTP status and `X-Request-Id` response header. The request ID is generated by the handler, not accepted from a caller. Better Auth's `/api/auth/**` OAuth and session protocol responses remain vendor-owned. Structured runtime error entries go to function stdout/stderr; audit events remain in the database. Logs contain route templates, not request URLs, bodies, cookies, headers, tokens, SQL text, or account identifiers. Configure restricted access and retention for Netlify function logs before launch.

`/maintenance.html` is a static asset in the published Netlify directory. It is reachable when the CDN can serve static files even if the Nitro function or database fails. It is not an automatic replacement for failed SSR/API requests. A failure before the Nitro handler starts, a Netlify platform failure, or DNS/TLS/CDN outage may bypass both the application logger and this page. Monitor Netlify separately and check the published static path from a deploy preview. Application SSR errors rendered by `app/error.vue` show only safe text; a platform-generated error or a failure outside application-owned routes can still require provider-level handling.

Before release, check 401, 403/404, 409, 422, 429, 500, and database 503 responses against server logs in a deploy preview. Confirm the `X-Request-Id`, JSON `requestId`, and log `requestId` match, and inspect browser HTML/payloads for stack or secret leakage. Exercise a failed SSR request and a static `/maintenance.html` request with the function unavailable. Repeat the handler checks in a deploy preview. Netlify pre-handler and function-outage behavior requires that deployment; local checks cannot establish it.

### Local error check, 18 November 2026

`npm run typecheck`, `npm run build`, and `node --test tests/application-error.test.mjs` passed. A built Nitro server with a deliberately unreachable HTTPS database URL returned a 401 JSON envelope for `/api/portal/context`; its `X-Request-Id` matched the structured server log. An unknown public URL rendered the safe Nuxt 404 page, and `/maintenance.html` returned a static 200. The libSQL production path uses the web client and Drizzle's web driver so a remote Turso deployment does not load the local native SQLite binary before the handler. Local `file:` development still uses the native client. A production build run with a local `file:` URL is not supported by the packaged server; use a hosted or test HTTP/libSQL URL for deploy-preview checks.

Those earlier error checks alone did not complete membership or desktop verification. The end-to-end section below supplies additional local membership, support and browser evidence. Real SMTP, hosted Turso and the native OAuth round trip still require their own environments. Billing awaits provider, tax, and commercial choices; licensing follows its separately approved contract.

## Internal customer directory

The internal Customers page lists registered users with bounded name/email search and 25-row pagination. A detail page shows verified-email status and current account memberships. Both API routes require a verified super admin; the directory and detail reads create fixed-text audit events. They do not expose auth credentials, payment details, device state, matter content, or invitation tokens. The UI does not imply that billing or licensing data exists.

`node --test tests/customer-directory.test.mjs` exercises filtering, parameter safety, membership counts and pagination against a disposable in-memory SQLite database. Before release, check the 401/403 boundary and audit entries through a signed-in browser against a deploy preview, including a user without staff access. The current search uses SQLite `lower` and `instr`; non-ASCII case folding may require a dedicated indexed search strategy if customer names need it. Large directories will also need indexed search before this table grows substantially.

## Internal organisation inspection

The Organisations page supports bounded name search and 25-row pagination. A detail page shows current members and the 100 most recent open invitations, including expired pending invitations and ownership-transfer purpose. No invitation token or token hash is returned. Member names link to the internal customer directory. Both API routes require a verified account with an active super-admin role and audit each successful read. The former unpaginated organisation route was removed.

`node --test tests/organisation-directory.test.mjs` checks query scoping, search, pagination, expired invitations and token omission against a disposable in-memory database. Before release, verify 401/403 responses, staff audit entries and mobile layout in a browser against a deploy preview. The new `0003` migration was applied to a disposable copy of the local membership database: the two-factor table and user flag were removed, user/account/membership counts remained 6/8/10, and `PRAGMA foreign_key_check` returned no violations. The original local database was not changed.

## Support conversations, 18 November 2026

Apply `drizzle/0004_elite_preak.sql` to each target database before deploying the support routes. It adds account-scoped
`support_ticket` and `support_message` records without attachments or documents; the earlier migrations are unchanged.
The migration applied successfully to a disposable local database at
`/private/tmp/casepacket-support-check-20261118.db`. It has **not** been applied to the hosted database.

Verified customers use `/a/:accountId/tickets` to create and view only tickets they created for that account. Every customer request checks current account membership; detail and reply queries also check the creator. Categories are question, bug, billing and feedback. JSON request bodies are capped at 48 KiB; subject length is at most 120 characters and message length is at most 10,000. Vue renders both as text. Ticket and reply submissions carry a client-generated UUID key so a retry after an uncertain response cannot create a second record. After an ambiguous response, the UI asks the user to check the ticket or conversation before retrying with the same key. Customers and staff can reply while a ticket is active; resolved and closed tickets have no reply form. Reopening policy and SLA targets remain undecided and are not promised in the UI.

Verified super admins use `/internal/tickets` to search by subject, account name or creator email, read conversations, reply and set any of the five PRD statuses: Open, Awaiting support, Awaiting customer, Resolved and Closed. Staff reads and writes create fixed-text audit events; runtime logs remain separate and contain no ticket text. Customer responses omit creator email, account name and staff submission keys. There are no staff notes, assignees, priority controls, email notifications or attachments in this slice.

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

## Licence catalogue and test checkout

Apply `npm run db:migrate` before deploying the updated portal. Solo includes two devices for ₹499 per month including
GST. Chamber is ₹349 per device per month including GST with a three device minimum. The existing seven day trial is
enabled by default, including in hosted environments.

Super admins can add drafts, publish them, edit current plans, archive plans from sale and permanently delete unused plans in **Licence plans**. Purchase records retain the plan name, rate, device count, selected term, discount and total accepted at checkout.

Enter catalogue prices including GST. The portal calculates prepaid or coupon discounts from those prices and sends the displayed final total to Razorpay.

Set `RAZORPAY_KEY_ID` to a test key and supply its secret in `RAZORPAY_KEY_SECRET`. Register `/api/webhooks/razorpay` on the HTTPS portal for `payment_link.paid` in the Razorpay test dashboard and set the matching `RAZORPAY_WEBHOOK_SECRET`. Use the portal origin in `BETTER_AUTH_URL`. Use a separate database for payment testing and keep the same Razorpay test account while it has outstanding checkout links.

A customer account owner or billing manager can select 1 to 12 months of prepaid access in **Plans & billing**. The customer reviews the total and savings before paying once through Razorpay's hosted test page.

Super admins manage the tiers under **Licence plans → Prepaid discounts**. The initial tiers are 5% from 4 months, 10% from 6 months and 15% from 12 months. The discount from the longest qualifying threshold applies to the full term on all plans. Updates take effect for new checkouts. A payment link already issued retains its accepted total.

The portal can recover the same payment link after an interrupted request. Confirmed payments appear in **Payment status** with the purchased term and expiry. Access runs for the selected number of calendar months. Customers can renew early and keep their remaining paid days.

Checkout accepts test credentials only. Live collection requires desktop grant enforcement, the merchant invoice and tax configuration, refund handling and successful end to end provider verification.

### Coupon offers

Under **Licence plans → Coupon offers**, a super admin can save a draft, publish its code, edit its terms, or pause it. Each offer has a fixed rupee discount. Optional restrictions cover the plan, account type, exact access duration, first purchase or returning customers, dates and maximum redemptions.

Customers enter the code in **Plans & billing**. The portal applies the larger of the coupon and prepaid discounts to the term. The payable amount stays at or above ₹1. An accepted checkout reserves a redemption until its payment is confirmed or its payment link is reconciled as expired or cancelled. Pausing an offer blocks new applications and keeps the amounts on existing payment links.

## December release verification

Run the release journeys against a fresh loopback portal using a disposable SQLite database migrated through `0050`. Enable local reporting intake and trials. Leave checkout credentials unset. Use the same synthetic Ed25519 signing key as the loopback server. Browser verification uses Chrome and the desktop checkout's installed Playwright package.

```sh
CASEPACKET_PORTAL_CHECK_URL=http://127.0.0.1:3015 \
CASEPACKET_PORTAL_CHECK_DATABASE=file:/private/tmp/release-verification/portal.db \
CASEPACKET_DESKTOP_TRIAL_SIGNING_KEY="$(cat /private/tmp/release-verification/signing.pem)" \
PLAYWRIGHT_MODULE_PATH="$(pwd)/../casepacket_app/frontend/node_modules/playwright/index.mjs" \
CHROME_EXECUTABLE='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' \
node scripts/verify-portal.mjs --release
```

A verified payment starts the purchased term at payment time and ends an overlapping staff grant. A staff grant scheduled to begin within the paid window is revoked. Staff grants outside that window stay in place. Renewals start after overlapping purchased access, preserving its remaining days. If the purchase has fewer seats than are already assigned, overlapping staff access stays in place and the purchase is scheduled after it. Reconciliation records the purchase, its single term, staff revisions and audit events in one transaction. The signed synthetic webhook tests replace the provider call with a captured-payment fixture. The overlap update passed 91 portal tests, typecheck, formatting and the isolated build. A loopback Chrome run with synthetic test keys and a stub Razorpay response confirmed the checkout notice, the purchased term and ended staff access in Plans & billing, and purchased and ended rows on the internal customer and organisation screens.

See the [December release checklist](release-checklist-2026-12.md) and [Razorpay readiness](razorpay-readiness.md) for owner actions.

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
