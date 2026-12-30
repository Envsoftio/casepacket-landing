# CasePacket desktop and portal integration plan

Updated 25 November 2026. The first checkpoint is a verified test account completing browser sign-in from a locally packaged Apple Silicon build against the local Nuxt backend. Developer ID signing and notarization are deferred to broader distribution. The pilot opens after a separate clean-Mac run from landing page to first synthetic export.

[Trial policy](https://github.com/Envsoftio/advocate_app/blob/main/PRD.md#accounts-and-devices) · [Portal setup](docs/portal-setup.md#desktop-authorization-contract) · [Desktop acceptance log](https://github.com/Envsoftio/advocate_app/blob/main/docs/ACCEPTANCE_TESTS.md#desktop-application-verification--22-november-2026)

## What exists today

| Area | Verified in the checked-out code or recorded evidence |
| --- | --- |
| Environment | Local configuration uses `http://localhost:3000` and the agreed callback URI. The portal sends account email from the server through ZeptoMail when configured. Use mail previews for disposable local accounts. Confirm the target test database, applied migrations and active client registration before testing. [Portal setup](docs/portal-setup.md#account-email) |
| Portal identity | Verified signup, sign-in, consent and an admin endpoint that registers a public native OAuth client already exist. The provider is mounted under `/api/auth`. The pinned provider uses `/oauth2/*` endpoints. The landing CTA still points to the early-access form. [Auth configuration](lib/auth.ts) · [Client registration](server/api/internal/desktop-client.post.ts) · [Landing CTA](app/components/landing/LandingHero.vue) |
| Desktop connection | The Vue scaffold expects `get_portal_config` and `get_oauth_callback`, which Tauri does not register. It hardcodes the client ID and mismatched OAuth paths, keeps pending PKCE state in WebView storage, and calls a missing activation endpoint with an email from the WebView. Its first-launch view is hidden while onboarding is idle and requires an unlocked vault. Treat its local onboarding state as untrusted when replacing the scaffold. [Onboarding service](https://github.com/Envsoftio/advocate_app/blob/main/frontend/src/lib/onboarding.ts) · [App startup view](https://github.com/Envsoftio/advocate_app/blob/main/frontend/src/App.vue) · [Tauri registration](https://github.com/Envsoftio/advocate_app/blob/main/frontend/src-tauri/src/lib.rs) |
| Trial and distribution | The portal already stores one trial per account and can start it from Plans & billing. Desktop registration, signed grant issuance and a gated installer are open. The desktop acceptance log covers an ad hoc–signed app on one Apple Silicon development Mac. Clean-device browser download and install are open. [Trial persistence](server/utils/licence-trials.ts) · [Billing screen](app/pages/a/%5BaccountId%5D/billing.vue) · [Desktop acceptance log](https://github.com/Envsoftio/advocate_app/blob/main/docs/ACCEPTANCE_TESTS.md#desktop-application-verification--22-november-2026) |

## Delivery order

| ID | Owner | Work and acceptance | Depends on |
| --- | --- | --- | --- |
| ONB-01 | Portal | **Local foundation.** Confirm the test database, applied migrations, mail previews and active public client registration. Record the local origin, issuer, callback and discovered OAuth endpoints. Use disposable test users for preview checks and verify ZeptoMail delivery separately with an address you control. 
| ONB-03 | Desktop and portal | **First integration checkpoint.** Replace the scaffold's OAuth logic with the native flow below. Prove sign-in from an ad hoc–signed Apple Silicon app against the local portal and back, including relaunch, cancellation, account switching, token refresh, revocation and rejected callbacks. | ONB-01 |
| ONB-04 | Desktop release | **Existing development package evidence.** Version an ad hoc–signed Apple Silicon installer and test the actual browser-downloaded artifact on a clean Mac with normal protections enabled. Record checksum, exact launch prompts and tested macOS versions. Repeat with the final pilot candidate in ONB-08. | — |
| ONB-05 | Portal and release | **Open.** Serve the pilot artifact privately. Check eligibility at the point of delivery and use a short-lived URL if redirecting to object storage. Publish the download page and standalone installation guide from one source. Validate the instructions against ONB-04 and check that signed-out or ineligible requests cannot fetch the underlying artifact directly. |  ONB-04 |
| ONB-06 | Portal | **Trial persistence reusable.** Issue account-bound grants through bearer-authenticated, transactional activation. Preserve existing trial records and verify ownership, concurrency, retries and expiry. | ONB-01 local,  ONB-03 bearer contract |
| ONB-07 | Desktop | **Open.** Connect native activation and offline grant enforcement to first-run vault setup. Classify and verify every IPC path that can begin protected work. Prove that expiry, disconnect and network loss preserve permitted access to existing vault contents. | ONB-03, ONB-06 contract to build, runnable activation service to pass |
| ONB-08 | QA and support | **Open.** Run the release acceptance matrix with the exact candidate downloaded through the portal testers will use. Record the guide, tested macOS versions, package checksum, support contact and blockers. | ONB-05, ONB-07 |
| ONB-09 | Pilot owner | **Open.** Open access to invited testers after ONB-08 passes. Record onboarding issues through the agreed support channel and resolve or assign them before expanding invitations. | ONB-08 |
| ONB-11 | Desktop and QA | **Open.** Qualify Windows x64 and Linux x64 account access, computer-bound grants, offline use and reporting in installed candidates. Keep the production read-only guard and portal installer restrictions until each platform passes. | ONB-03, ONB-06, ONB-07 |

Start ONB-01 and ONB-03 together using the local portal. ONB-04 can progress independently. Agree the contract for ONB-06 early so portal activation and native entitlement work can proceed in parallel. The trial pilot covers Apple Silicon. Paid checkout, paid and firm seat management, public distribution, automatic updates, Windows and Intel runtime have separate backlogs.

### Windows and Linux account qualification

Use Tauri's deep-link and single-instance plugins to deliver the browser callback to the running Rust OAuth attempt. The shared account logic validates the exact callback, one-time state and PKCE exchange. The portable portal client uses reqwest with redirects disabled. Windows stores credentials in DPAPI-protected app-data files for the current user. Linux uses Secret Service when available on first use and private mode `0600` app-data files otherwise. The selected Linux backend persists across launches.

Use a Windows or Linux debug or verification build. Use a disposable portal, verified synthetic users and the local trial PIN. For each installed platform, check browser callback delivery into the original instance, rejection of duplicate or mismatched callbacks, relaunch and refresh, workspace isolation, protected writes under a valid grant, trial and paid computer limits, offline read access after expiry, and clock rollback recovery. Verify that reporting starts after sign-in with portal intake enabled and respects both opt-outs. On Windows, test login after a restart and inability to read the DPAPI file as a different user. On Linux, test both a real Secret Service session and a fresh private-file fallback, including unavailable or locked service after restart. [Tauri deep linking](https://v2.tauri.app/plugin/deep-linking/)

Record installer checksums and OS versions. Production release builds stay read-only with the qualification variable set. Review the platform guard and portal installer allowlist together after installed acceptance.

## Native sign-in contract

- Put browser launch, callback validation, token handling and credential storage in a dedicated Tauri/Rust account module. Vue renders status and triggers actions through narrow commands. Use build-specific portal origin, issuer and the actual registered public client ID. Pin the expected issuer and restrict discovered endpoints to the configured origin. Pilot builds require HTTPS and valid config at startup. Loopback HTTP is a development option.
- Confirm deployed discovery metadata during ONB-01. In the checked-out provider the expected authorization and token paths are `/api/auth/oauth2/authorize` and `/api/auth/oauth2/token`. Use the system browser, Authorization Code with PKCE S256, the exact `legal.casepacket.studio:/oauth/callback` redirect and a form-encoded token exchange. Request only needed scopes, including `offline_access` if required for refresh. Use the existing consent flow to show the connected identity and allow account switching.
- Keep one short-lived, single-use pending attempt in native memory with a fresh verifier and unpredictable state. Handle callbacks on cold and warm app launch. Match the callback scheme and path exactly. Reject expired or invalid attempts, duplicate parameters, mismatched state and replays. A cold launch without a live attempt gives a restart-sign-in action. Return status to Vue without exposing the callback URL, authorization code, verifier or tokens.
- The macOS desktop stores refresh credentials, signed grants, the offline account record and the installation key in private mode `0600` files under app data. Refreshes serialize to avoid a concurrent credential rotation. Verify token lifetimes, refresh rotation, replay handling and revocation with the registered client. Server-side desktop APIs validate bearer tokens for the intended resource, client and scope. Resolve the verified user and current account permissions server-side. The portal cookie session, email in the request, and OIDC ID token carry no desktop API authority.
- **ONB-10 · Open.** Once Developer ID signing gives credential access a stable identity across updates, move the account credentials, signed grants, offline record and installation key to Keychain or Secure Enclave storage as appropriate. Qualify migration across two signed updates, confirm existing grants still match the installation key, and verify ad hoc builds keep using private app-data files without Keychain prompts.
- Separate account connection, trial status and vault state. A fresh install shows **Connect CasePacket** before vault
  setup. A returning user can unlock an existing vault and access permitted files during sign-in or activation failure.
  A valid signed grant continues offline across ordinary session expiry or browser sign-out. Explicit desktop disconnect
  clears the local session and active grant, attempts online token revocation when available, and leaves the vault
  available for permitted actions. Account switching needs fresh authorization and activation for the newly selected
  account.

## Activation and trial cutover

- Authenticate the desktop client and check current account ownership when issuing or resuming a trial. Installer approval and invitation gating are pilot distribution requirements.
- Open the selected workspace after sign-in and request trial activation when it needs a grant. Keep one `licence_trial` row per account and set its first expiry exactly 168 hours after activation. Reuse the recorded expiry across devices, reinstalls and retries.
- Issue a signed grant for the account and verified user, with the recorded expiry as its deadline. Keep the signing key server-side and configure the matching verification key in the app. Rust uses a valid cached grant for offline access.
- The retired portal trial endpoint returns 404. Account views continue to display existing trial dates.

## Rust enforcement and vault behavior

Apply a shared decision at operation admission in Tauri/Rust. Inventory the generic `rust_request` dispatcher and direct import, drop, replacement, restore, Save and print preparation commands. Classify by effect since some POSTs inspect existing files and some native Save commands generate new bytes. Preserve the existing single-writer model, worker dispatch, vault checks and deterministic page map. [Tauri command registry](https://github.com/Envsoftio/advocate_app/blob/main/frontend/src-tauri/src/lib.rs) · [Local dispatch and import tools](https://github.com/Envsoftio/advocate_app/blob/main/frontend/src-tauri/src/rust_backend.rs) · [Native Save](https://github.com/Envsoftio/advocate_app/blob/main/frontend/src-tauri/src/native_save.rs) · [Print preparation](https://github.com/Envsoftio/advocate_app/blob/main/frontend/src-tauri/src/native_print.rs)

| With an unlocked vault | Without a valid grant |
| --- | --- |
| Read matters, source and working revisions, open completed exports, save an already generated artifact, back up data and recover vault access | Allow within existing vault permissions |
| Create matters, import or replace files, mutate revisions or settings, submit or retry OCR and builds, generate protected PDFs, Office drafts or split/extract output | Require a valid grant before admitting new work |
| Observe or cancel admitted jobs, commit a completed result, and retrieve that result after expiry | Preserve safe completion and normal cancellation |

Confirm the behavior for restoring a portable backup into an existing vault and for print preparation before enforcing either path. For a queued job, define admission at successful queue acceptance and preserve its authorization across worker retry caused by an internal restart. A user-requested retry is a new admission. Verify expiry against protected server-time history and monotonic elapsed time where applicable. Clock rollback should require online verification for new work and preserve access to existing files. Onboarding and refresh send only account, licence and installation data. Local matter names, file contents, exports and vault credentials stay on the device.

## Release acceptance

| Check | Evidence required |
| --- | --- |
| Packaged sign-in | Local test results from the ad hoc–signed build for the browser round trip, account selection, credential persistence, invalid or replayed callbacks, revoked sessions, and interrupted refresh. Inspect the package, WebView storage, logs and IPC responses for credential exposure. |
| Activation | Verify denial for unverified users and users without account ownership. Check simultaneous activation, interrupted requests, existing and ended trials, and reinstall. Verify that one trial row and its original UTC expiry survive every retry. |
| Native access | Offline restart before expiry, service outage, expiry during queued and running work, clock rollback, sleep and reboot. Reject tampered grants, a wrong issuer, audience, account or user, an unsupported algorithm and an unknown signing key. Exercise direct IPC as well as Vue. Verify backup and saved-artifact retrieval and compare original and completed artifact hashes before and after expiry. |
| Clean Mac | An invited tester uses the real landing page, delivered verification email, gated installer and the published instructions without assistance, completes activation and vault setup, then saves a synthetic bundle using the real native Save dialog. Record exact macOS prompts, package version and checksum, support contact, and results for the tested macOS versions. |

Capture server and deployment evidence in [portal setup](docs/portal-setup.md) and packaged desktop evidence in the [desktop acceptance log](https://github.com/Envsoftio/advocate_app/blob/main/docs/ACCEPTANCE_TESTS.md). Keep pilot invitations closed until the release record has a named owner and all acceptance rows have passed.
