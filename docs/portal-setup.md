# CasePacket portal setup

## Cloud AI production rollout

Use the existing portal database and the [server settings template](../.env.example). No separate database or scheduled credit job is needed.

1. Keep `CLOUD_AI_ENABLED` unset on the server, including previews. Preserve the current `BETTER_AUTH_SECRET`, database and signing keys. Prepare the Sarvam key in the production server's private runtime settings. Keep all credentials out of builds, Git and logs.
2. When production access is authorised, explicitly select the existing `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` for the release shell. From the landing project, run `node scripts/migrate-database.mjs --check` to read the migration journal. A database at 0067 should list exactly the five entries below. A partially upgraded database should list only the remaining suffix. Investigate unexpected entries, history gaps or an OAuth hold before proceeding. Never use a reset or the disposable override on the hosted database.
3. For the authorised migration window, pause portal writes and verify a restorable backup. Run `npm run db:migrate` once from the same release and target. This applies **all** pending entries. Repeat the read-only check and expect zero pending. Verify the seven tables, the four added columns, the unchanged existing prices and purchase history, and an empty `PRAGMA foreign_key_check` result.
4. Deploy the matching portal with the relay still disabled, then distribute the updated desktop. Verify the superadmin credit view and existing account access. Enable `CLOUD_AI_ENABLED=customer-v1` only for the approved release. Use a synthetic matter for the first authorised live check and reconcile the one request, response and credit charge. Publishing passes and taking live payments are separate actions.
5. To stop new requests, clear `CLOUD_AI_ENABLED` and apply the runtime change. Allow in-flight calls to settle and reconcile outstanding holds before retrying anything. Roll back the application if needed, retaining the additive tables and columns. If the upgrade fails, keep writes paused while checking the journal and backup. Preserve any newer billing records before restoring data.

Migration checks accept the same SQL with LF or CRLF line endings. The validator counts the historical copy of `0045` at `1796148600002` only once when its hash matches the verified official entry at `1796148600004`. Both rows stay in the database. A missing official entry, other duplicate, gap or unexpected hash still blocks the release.

| Order | Database change |
| --- | --- |
| 0068 | `cloud_request` and `cloud_call` |
| 0069 | `cloud_credit_grant`, `cloud_credit_use`, `licence_plan.cloud_pass`, `licence_purchase.cloud_pass`, `licence_purchase.monthly_cloud_credits` and `account_membership.cloud_cap_milli` |
| 0070 | `cloud_credit_purchase` |
| 0071 | `licence_adjustment` |
| 0072 | `cloud_credit_adjustment` |

### Existing customers before checkout goes live

Keep live checkout off. The portal uses the full migration sequence even while the payment gateway is deferred. Leave the live credentials unset and set `RAZORPAY_CHECKOUT_PAUSED=true` for this release. The schema upgrade preserves prices, dates, seats and payment records. Existing purchases start with no Cloud AI pass and zero included credits.

When read access to the target is authorised, run `node scripts/migrate-database.mjs --check-cloud-credits` from the landing project with the same explicitly selected database as above. This read-only command lists pending migrations and groups active and scheduled licence terms by account type, original plan ID, revision and unit price in paise. It works before and after the Cloud AI upgrade. Repeat the review after migration, before assigning credits.

| Review group | Action |
| --- | --- |
| `review_paid` | Verify the original purchase and plan revision. Count one allowance per personal account, regardless of devices. Chamber review units use the lower of purchased and current seats. Keep scheduled renewals separate until their start date. |
| `staff_grant` | No linked purchase. Verify any offline payment separately. A standalone staff licence currently has no monthly Cloud AI allowance or adjustable paid balance. |
| `already_configured` | The purchase already has a pass or credit amount. Skip it and investigate any inconsistent values. |
| `check_record` | Check the original payment and term dates before assigning anything. |

The report counts terms, not unique people. Expired, revoked and superseded terms are excluded. It follows revisions back to the original purchase. It does not prove that money was received or list orders without a term. Never infer a tier from price alone. An older Solo revision charged ₹499, the current Solo Plus price.

- **Current period only.** In **Superadmin → Cloud AI**, select the account, check the existing balance and adjustment history, then use **Add credits** with a reason. For a Chamber, add the total to the pool once. The adjustment expires at the next reset. The review still shows the purchase as unconfigured because an adjustment leaves the purchased pass unchanged.
- **Remaining paid months.** Review the original plan IDs and revisions against `shared/utils/prepaid-pricing.ts` before preparing a separate, audited assignment of `cloud_pass` and `monthly_cloud_credits` to confirmed purchases. Store the per-seat amount for Chambers. The existing balance code applies the seat count and monthly reset dates. An assignment gives the full current period allowance, so reconcile any temporary grants first. Editing **Licence plans** only affects future checkouts.

The migration and review command never assign credits. Verify one personal and one Chamber balance in the dashboard after any separate assignment.

### Provider notice

The [desktop relay](../server/api/desktop/cloud-ai.post.ts) supplies the built-in privacy notice for the approved Sarvam organisation. The desktop displays it alongside the CasePacket archive disclosure. Review the notice before changing provider terms or the organisation's zero retention or training settings.

## Cloud AI credits

Migration `0069_cloud_credits` follows `0068_cloud_ai` in the existing portal database. Review and apply it before deploying the updated plan editor or checkout. It leaves published prices and prior purchases unchanged. Each new purchase records its pass and monthly credits at checkout. Only a paid purchase with a current licence term activates that allowance. Keep the new passes unpublished until customer dispatch and eligibility checks are ready.

The **Licence plans** editor lets a superadmin choose a Cloud AI allowance. The server checks account type, price and the two-seat Chamber minimum. Monthly periods use the original purchase date in UTC. Personal devices share one allowance. Assigned Chamber seats share the paid pool. Trial access follows the existing participant records. No monthly job is required.

The account `cloud-credits` route returns the caller's balance. Its POST action lets a firm owner or admin set a member's `capMilli` using `userId`. Zero blocks spending and null removes the cap. One credit equals 1,000 units. A top-up requires an active paid term to spend. Only trusted verification code may call `recordCloudGrant` for a paid pack or student entitlement.

Customer release uses three Cloud AI settings. Set `CLOUD_AI_ENABLED=customer-v1`, use `CLOUD_AI_MODEL=glm5.3-flash` by default and store `CLOUD_AI_SARVAM_KEY` privately on the server. The relay reuses the portal's existing `BETTER_AUTH_SECRET`. An unset mode disables the relay. Customer mode uses the verified OAuth user, active desktop account and selected matter reference. It ignores internal account, actor and matter settings. Only enable it when ready to serve all eligible customers. The relay checks membership and entitlement on preview and again when reserving credits. The desktop validates local matter access and document revision. A change to the account, user, matter, model or privacy notice requires a new permit.

Leave `CLOUD_AI_MODEL` unset for GLM 5.3 Flash. Set it to `deepseekv4.1-flash-1017` for DeepSeek instead. The server selects one model and never retries on another. Customer access follows credit and licence rules. Only internal mode uses the call limit and expiry settings. Ship the updated desktop with this relay so it understands a null remaining call count.

The desktop calculates an estimate locally and shows the sum of the maximum charges before consent. Each approved batch is a separate request. The binding maximum in thousandths of a credit is the UTF-8 byte length of the validated input JSON plus 1,024 for message framing and instructions plus four times the output limit. The desktop sends `input.approvedMaximumMilli` separately from the case fields. The relay recomputes the maximum, rejects mismatches and omits the approval field from the provider payload.

The relay reserves credits and archives the pending request in one transaction. It saves the validated result and settles the charge together. The returned `result.chargedMilli` counts input plus four times output, capped at the reservation. Missing or inconsistent usage returns null and leaves a hold. Reconcile against the receipt using the account and original request ID from the archived submission before settling. Failed requests release the hold. A duplicate ID cannot dispatch again. Closing the desktop cannot recall a sent request.

The Netlify relay allows up to 45 seconds from handler entry for authentication, reservation and provider processing. A timeout releases the reservation through normal failure handling. If the function stops before cleanup, the next eligible balance check or new reservation after two minutes marks the interrupted request failed and releases its hold. This preserves any provider receipt and blocks repeat dispatch of that request ID. Completed answers with missing usage still require reconciliation.

### Credit top-ups

Migration `0070_cloud_credit_purchase` adds the payment records for credit packs to the same portal database. It follows `0069_cloud_credits`. Top-ups have their own pending payment per account so they can never create a licence term or block a renewal.

Owners and billing managers on an active paid pass can choose 750 credits for ₹49, 1,600 for ₹99 or 4,250 for ₹249 in Plans & billing. Prices include GST. Coupons and prepaid discounts do not apply. The return page checks payment status. A signed webhook also triggers a provider lookup. Only a matching captured payment can record a grant, its purchase and audit event together. Credits expire 90 days after payment. A lapse pauses spending without moving the expiry.

### Pass upgrades and Chamber seats

Migration `0071_licence_adjustment` follows `0070_cloud_credit_purchase` in the same database. Apply it before deploying this checkout. Owners and billing managers can preview changes to a paid pass in **Plans & billing**. Upgrades require a published higher tier in the same family. Legacy purchases without a pass, staff grants and trials stay unchanged.

Upgrades charge the monthly difference for the current and remaining months of the active purchase, per seat for Chamber. The full credit increase applies immediately. Extra seats use the original contracted rate, including any paid tier increase, prorated over the remaining term to the nearest paise. Their first credit allocation uses the remaining monthly period rounded to 0.001 credit. Each prepaid renewal has a separate seat line at its own rate. Existing spend, reservations, seat assignments and reset dates carry forward.

The server rechecks the preview within five minutes. One change or renewal can be pending at a time. Payment links expire after at most 30 minutes or at the monthly boundary. New links need more than 16 minutes left to allow time for the provider’s [minimum expiry window](https://razorpay.com/docs/api/payments/payment-links/create-standard/). A verified capture updates the licence and allowance together. For a late payment or a replaced term, reconcile the payment reference in `licence_adjustment` before clearing the review hold. No automatic refunds or renewals run.

Offline checks use local test databases and simulated providers.

```sh
node scripts/test.mjs tests/migration-retirement-hold.test.mjs tests/cloud-credits.test.mjs tests/cloud-ai.test.mjs tests/licence-checkout.test.mjs tests/desktop-licence.test.mjs tests/desktop-trial-activation.test.mjs
```

## Internal Cloud AI

The authenticated `/api/desktop/cloud-ai` route defaults to off. It is separate from the eight-request provider benchmark. Do not attach the benchmark grant, use production matters, or enable customer billing here.

The standard portal migration `0068_cloud_ai` adds `cloud_request` and `cloud_call` in the existing Turso database. Apply the reviewed portal migrations through `npm run db:migrate` before using the dashboard or enabling the relay. Check all pending migrations and back up the portal first. The migration creates empty tables. It does not import records from a separate archive.

Both routes reuse the portal database client. No dedicated archive credentials or payload encryption keys are required. The internal relay uses the existing `BETTER_AUTH_SECRET` to sign the approved scope. Never store authentication secrets, permits, request headers or provider keys in the two tables.

In internal mode, restrict the service to one cleared `CLOUD_AI_ACTOR`, `CLOUD_AI_ACCOUNT` and `CLOUD_AI_MATTER`. The matter reference is the lower-case hex SHA-256 digest of the UTF-8 account ID, a single zero byte and the selected matter ID. Set the approved `CLOUD_AI_MODEL`. The server accepts only `glm5.3-flash` and `deepseekv4.1-flash-1017`. It uses `CLOUD_AI_SARVAM_KEY` on the server. Configure `CLOUD_AI_UNTIL_MS` as an absolute expiry in Unix milliseconds and `CLOUD_AI_MAX_CALLS` as the maximum cumulative calls for the account in the archive, including failed and uncertain attempts. Set a separate provider spend limit. A call count cannot enforce a rupee budget.

Only after clearance, the internal server setting is `CLOUD_AI_ENABLED=internal-v1`. The shared desktop client requires an HTTPS CasePacket portal. Set `CASEPACKET_CLOUD_AI=0` at build time to disable the relay on an offline-only installation. Neither opening a draft nor viewing a summary sends case text. The server checks membership and binds its permit to the configured scope. A policy change invalidates the previous permit.

The portal saves the approved input, sent payload, visible model response and delivered answer as readable JSON with no scheduled expiry. Anyone who can read these tables or a readable backup can inspect that content. Restrict database and backup access, exclude payloads from logs and analytics, and propagate required deletions to restores. Preserve any old encrypted archive and its keys separately until a transfer or disposal decision is made.

### Cloud AI requests and archive

Ship the desktop and relay together. Relay settings use the `CLOUD_AI_` prefix. Clients obtain a permit with action `policy` and submit an approved action `run` with the account ID, matter reference, request ID, permit and input. The server selects the model and prompt.

- `bail`, `notice` and `reply` accept the selected record, format and instructions and return an editable draft.
- `judgment`, `summary`, `facts`, `chronology`, `brief`, `question` and `verification` accept numbered pages. Supply the `question` field for a question or claim check. Each response contains up to six points with page and exact quotation checks. An empty list indicates no supported points. Existing desktop screens submit judgment and draft requests. Each approved document batch is a separate request with one call. The archive schema also supports multiple numbered calls per request.

Active superadmins can open **Cloud AI** under Operations at `/internal/cloud-ai`. They have direct access across accounts to usage, estimated costs and each saved input, provider request, visible reply and delivered answer. Viewing records works independently of inference settings. The portal logs the reader and request ID in `audit_event` without the payload. Reading an exchange grants no permission to replay it.

Search by account, member name, email or ID, including members with no requests. Choose an account for the current pool or a member for their personal spending limit and remaining access. Balances include spendable top-ups and exclude holds. Time, model and status filters affect usage and cost totals and the request archive. Balances always reflect current access. An unpriced call has no provider estimate and a completed answer can still have a credit hold pending usage reconciliation. Costs use stored pre-tax benchmark estimates.

### Manual credit adjustments and refunds

Apply migration `0072_cloud_credit_adjustment` after `0071_licence_adjustment` before deploying these changes. In **Cloud AI**, select an account and confirm **Add credits** or **Deduct credits** with a reason or ticket reference. Use up to three decimal places. Changes affect the whole account, including a Chamber's shared pool. Additions expire with the current allowance. Deductions use available credits in expiry order and leave holds intact.

Use **Refund credits** on a completed request to restore the full settled debit once. All charged sources must still be active. Restoring the original sources also reverses that request's contribution to a member's period cap. The archived answer, original charge and estimated provider cost stay unchanged. No payment provider is contacted and no money moves.

Each change records the superadmin, account, reason, time, signed change, before and after balances and applicable request reference in `audit_event`. Its source allocations commit in the same transaction. The account shows the latest 20 changes. If a submission is interrupted, refresh and check this history before retrying.

Estimates use the local benchmark rates before tax, count reasoning within output and assume uncached input if cache details are missing. Unpriced calls are counted separately. No customer credits are debited.

<a name="casepacket-portal-foundation"></a>

- [Local setup](#local-setup)
- [Deployment and migration hold](#casepacket-rollout)
- [Portal smoke checks](#portal-smoke-checks)
- [Installer and updater setup](#desktop-installers)
- [Licence catalogue and Razorpay checkout](#licence-catalogue-and-razorpay-checkout)
- [Historical verification](portal-setup-archive.md)

## Local setup

Install with the Node version pinned in [the Nuxt checkout](../.nvmrc) and `npm ci`. For routine development, run `./dev.sh` from the desktop checkout, or `npm run dev` from this checkout for browser-only development. Both use port 3000 and `.data/local-trial/portal.db`. Open `http://localhost:3000/internal/overview` for staff administration.

To make a synthetic local user a super admin, sign up at `http://localhost:3000/sign-up`, verify the account via its preview in `.data/mail-preview/`, then run `npm run staff:grant-access -- user@example.test "Local development"` from this checkout. The command defaults to the same local database. For any other target, pass `TURSO_DATABASE_URL` and any required `TURSO_AUTH_TOKEN` explicitly.

For a separate disposable verification database, run the following from the Nuxt checkout.

```sh
portal_fixture_dir=$(mktemp -d /private/tmp/casepacket-portal.XXXXXX)
export TURSO_DATABASE_URL="file:$portal_fixture_dir/portal.db"
export TURSO_AUTH_TOKEN=
export BETTER_AUTH_URL=http://127.0.0.1:3012
export BETTER_AUTH_SECRET="$(openssl rand -hex 32)"
export ZEPTOMAIL_SMTP_PASSWORD= ZEPTOMAIL_FROM=
touch "$portal_fixture_dir/empty.env"
npm run db:migrate -- --allow-disposable-oauth-retirement
printf '%s\n' "$TURSO_DATABASE_URL"
npm run content
node node_modules/nuxt/bin/nuxt.mjs dev --no-fork --no-tui --no-takeover --strictPort \
  --host 127.0.0.1 --port 3012 --dotenv "$portal_fixture_dir/empty.env"
```

Open `http://127.0.0.1:3012/sign-up`. Account email previews are saved to `.data/mail-preview/` while SMTP is unset. Use a synthetic account. To grant a synthetic, verified user staff access, run `npm run staff:grant-access -- user@example.test "Local verification"` with the same disposable database URL and portal settings.

## Reset an existing portal database

After verifying a backup, pause portal writes and run `npm run db:migrate` against the selected database. Run `npm run db:reset -- --confirm <exact TURSO_DATABASE_URL>` to replace all application data with the current migration defaults in one transaction. This retains the migration journal and advances the AI catalogue sequence. The reset stops if the database is behind the current migrations, has unexpected tables, or contains catalogue revocations.

To seed a verified super admin during the reset, add `--super-admin <email>` and pass its password on standard input. Use hidden terminal input so the password stays out of shell history and command arguments. Before reopening the portal, verify staff sign-in and review AI download settings. Customers need to sign in again, and any old vault recovery keys are removed from the reset database.

## Portal smoke checks

For authenticated dashboard regression coverage, run `node scripts/verify-portal.mjs --dashboards` with the loopback and database variables below. Use a fresh disposable database with local email previews and SMTP disabled. The run signs up a chamber owner and staff user, verifies both via preview codes, signs in through the browser and checks a support ticket from both accounts. It exercises both themes, normal and reduced motion, keyboard navigation and viewport changes. If DNS rejects `example.test`, set `CASEPACKET_PORTAL_CHECK_EMAIL_DOMAIN` to a mail-capable domain you control for this local run.

On Windows use a new directory named `casepacket-portal-<random alphanumeric suffix>` under the system temporary directory. Use the local libSQL URL form `file:C:/.../casepacket-portal-<suffix>/portal.db` for both `TURSO_DATABASE_URL` and `CASEPACKET_PORTAL_CHECK_DATABASE`.

Point the smoke scripts at the same loopback server and disposable file URL. Run the following in another terminal, substituting the database URL printed during setup.

```sh
export CASEPACKET_PORTAL_CHECK_URL=http://127.0.0.1:3012
export CASEPACKET_PORTAL_CHECK_DATABASE="file:/private/tmp/<fixture-directory>/portal.db"
node scripts/verify-desktop-auth.mjs
```

Set `CASEPACKET_PORTAL_CHECK_VAULT_RECOVERY=true` to exercise backup authorization and PIN reset. Supply
`CASEPACKET_PORTAL_CHECK_BACKUP_DRIVER` with the path to the desktop's built `vault_contract` example to
create a real backup and restore it in a separate Rust workspace during the owner flow. Set
`CASEPACKET_PORTAL_CHECK_SEED_USERS=1` if local DNS rejects the reserved fixture email domain.

For interactive account, membership and support coverage, run `node scripts/verify-portal.mjs` with the same environment. Set `PLAYWRIGHT_MODULE_PATH` if Playwright is installed in a separate checkout, and set `CHROME_EXECUTABLE` if you want a specific local Chrome binary. The harness uses synthetic identities and local email previews. For packaged trial, licence and reporting journeys, see [release verification](#december-release-verification).

## CasePacket rollout

Deploy the portal at `https://casepacket.legal` for browser sign-in, desktop sign-in, installers and updates.

1. Set `BETTER_AUTH_URL=https://casepacket.legal` and use the CasePacket settings in [the example environment](../.env.example).
   Reuse the existing database, Better Auth secret, trial signing key and ID, vault recovery encryption key, Razorpay
   webhook secret, ZeptoMail credentials and Apps Script receiver. Point hosted billing integrations to the CasePacket routes.
2. Keep production OAuth retirement on hold. Stage the signed CasePacket release and stable download selector in a preview. From a verified customer session, run `npm run desktop:verify-installers -- <stable-tag>` with the preview release reader credential. Verify signatures, clean installation and any supported CasePacket-to-CasePacket update on the enabled platforms.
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

The dev launcher sets `TURSO_DATABASE_URL` to `.data/local-trial/portal.db`. When running Nuxt directly, set `TURSO_DATABASE_URL` explicitly. Nuxt’s development fallback is `.data/casepacket-dev.db`.

The product scope is user login, subscription management, device licensing and support tickets. Organisation membership and staff administration support those workflows. See [portal access and usage reporting](https://github.com/Envsoftio/advocate_app/blob/main/PRD.md#portal-operations) and [AI setup and privacy](https://github.com/Envsoftio/advocate_app/blob/main/PRD.md#ai).

The account download page offers CasePacket for Windows through the [Microsoft Store](https://apps.microsoft.com/detail/9p1xshmh49cg?hl=en-US). It lists published Mac disk images and Linux `.deb` and AppImage packages, and opens the selected guide when a customer chooses **Install**. The shared release availability check requires Apple Silicon, Windows x64, and both Linux x64 packages. Intel Mac installers appear when published.

Apply `0048_licence_terms_and_seats` after `0047_ai_reporting_defaults` before deploying the desktop licence endpoint. The migration carries verified paid purchases into licence terms. Staff can grant or revise terms from customer and organisation details. Organisation owners and administrators manage assignment from Members. The personal owner receives the seat on desktop activation. Set `CASEPACKET_LICENCE_OFFLINE_DAYS` to the approved duration in days. It defaults to 14, and a signed grant expires by the term's exclusive end. The desktop can use saved v3 trial grants and older portal trial endpoints during rollout. The trial service honours existing trials and issues a new one only once per verified person.

Apply `0049_licence_computers` after `0048_licence_terms_and_seats` before enabling computer-bound v4 grants. The desktop signs a five-minute challenge with a per-workspace Ed25519 installation key. It stores the key in the existing private desktop credential directory, outside matter backups. Copying the complete app-data directory can copy the binding. This fallback avoids introducing a Keychain prompt in ad hoc packages. An active trial supports one registered computer and a licence assignment supports two. `CASEPACKET_LICENCE_REPLACEMENTS_PER_30_DAYS` defaults to three replacements per 30 days. Staff can approve one further registration for 24 hours. The holder can remove a computer after recent portal sign-in. Organisation administrators and super admins must supply a reason when removing another member's computer. A removed computer can use its existing grant offline until expiry. The portal keeps the v3 trial route for installed older desktops.

An expired desktop session leaves the local workspace available through its verified grant deadline. Users can sign in again to restore reporting, downloads, recovery and grant refresh. The app records a protected last-seen time at work admission and once every ten minutes while a workspace is open. If the startup clock is more than five minutes behind that record, the app requires online verification for new work and allows reading existing files and saved bundles.

The current macOS desktop stores portal credentials, trial and licence grants, the offline account record and the installation signing key in private `0600` files under app data. They are outside workspace folders and backups. Ad hoc builds use these files without Keychain prompts. The Developer ID migration and signed-update qualification are tracked in ONB-10. [Desktop onboarding tasks](../TASKS_DESKTOP_ONBOARDING.md)

### Desktop model catalogue

Apply `0050_signed_model_catalog` after `0049_licence_computers`. The migration carries forward published Apple Silicon variants and their existing download controls. The version 2 response keeps its field names and Q8_0 compatibility filter.

The desktop uses the HTTPS variant catalogue at `/api/ai/model-catalog?catalog=variants&version=3`. Approved Q4_K_M and Q5_K_M variants are available through this endpoint. The portal uses `stable` by default. Pilot builds set `CASEPACKET_AI_CATALOG_CHANNEL=pilot`. Deploy the portal before distributing the matching desktop build. Desktops configured for the retired signed endpoint need an update and an online refresh. The v2 endpoint keeps its Q8_0 compatibility filter and honours retirements and revocations.

Super admins use **AI models → Catalogue variants** to draft, approve, publish, retire or revoke a model with a recorded reason. Document model approvals require an evaluation reference. `CASEPACKET_AI_CATALOG_SOLO_APPROVAL=true` permits the author to approve a pilot variant. Stable approval requires a second super admin. A retired variant still authorizes installed copies. Revocation withdraws that digest for every platform and channel at the next catalogue refresh. An approved replacement can be attached.

Apply `0057_consolidate_ai_tables`, `0058_consolidate_portal_tables` and `0059_merge_ai_model_releases` in order to a backed-up database during the same release as the portal code that reads the consolidated tables. The migrations preserve download controls, revocations, inventory snapshots, request limits, welcome email state and trial participation. They stop if an unused AI, trial or billing table contains rows, or if a firm trial participant lacks a matching membership. Desktop response formats and the catalogue sequence stay the same.

Publish corrections as new catalogue revisions. The desktop rejects any sequence lower than its cached one and any catalogue that omits an already observed revocation.

Apply `0046_ai_reporting_coverage` and `0047_ai_reporting_defaults` in order after `0045_remove_retired_desktop_callbacks` in a backed-up database before deploying the portal. Set `CASEPACKET_AI_AGGREGATE_RETENTION_DAYS` to the approved daily summary retention period from 1 to 365 days. The default is 90 days. Raw report retention is 90 days. Deploy the portal before distributing the updated desktop package so signed in workspaces can enroll and send usage reports.

## Account email

The Nuxt server uses Nodemailer to send verification, welcome, password reset, organisation invitation and ownership transfer emails. It connects to `smtp.zeptomail.com` on port 587, requires STARTTLS, and authenticates as `emailapikey`. Set these variables in the ignored local `.env` for a delivery check or in the hosting server environment for deployment. [ZeptoMail SMTP setup](https://www.zoho.com/cpaas/help/smtp-home.html)

Account emails use `server/assets/email/account-email.hbs`. With SMTP disabled in development, the preview JSON includes the rendered `html` and plain `text`. To see the design in a browser, save the `html` value as a local `.html` file and open it while the Nuxt server is running. Preview files contain private account links.

Successful email verification claims one welcome email per user. Delivery failure is logged after verification, and the account can still sign in.

Signed-in users can change their password from the profile menu. The portal checks the current password and ends other portal sessions. **Forgot password?** on the sign-in page sends a reset link.

| Variable | Value |
| --- | --- |
| `ZEPTOMAIL_SMTP_PASSWORD` | The password from the Agent’s SMTP tab. Enter the raw value without an HTTP authorization prefix. |
| `ZEPTOMAIL_FROM` | A sender address on a domain verified for that ZeptoMail Agent. Emails use the display name `CasePacket`. |

The server reads both values at runtime. Deployment requires both. For a delivered-email smoke test, set `BETTER_AUTH_URL` to the browser origin where you will open the verification and reset links. Open and click tracking are disabled for account emails.

## Super Admin Dashboard

The dashboard at `/internal/overview` shows solo and firm account activity, tickets needing a response, and the service checks. Apply `0005_service_failure_counts.sql` before deploying it. Failure counts include API responses observed by Nitro when Turso is reachable. Use production monitoring for hosting outages and database downtime.

## Licence plans and trials

See [Licence catalogue and Razorpay checkout](#licence-catalogue-and-razorpay-checkout) for setup and plan management.

Account owners and billing managers see the published plans for their selected account in **Plans & billing**. See [Desktop trial activation](#desktop-trial-activation) for when a trial starts and how offline grants are issued.

## Desktop installers

Home links to **Download and install** inside the signed-in workspace. The dashboard links to the Microsoft Store
for Windows and discovers direct installers in published GitHub releases in the private desktop repository.
[Desktop releases](https://github.com/Envsoftio/advocate_app/releases)

Configure `CASEPACKET_RELEASES_GITHUB_TOKEN` in Netlify with Functions scope. Use a fine-grained token restricted to
that repository with **Contents → Read-only**. For each installer, the server prefers the newest eligible stable release
and offers a self-signed release when a stable one is unavailable. Uploading an installer to a draft release keeps it out of the dashboard until the release is published. The server caches a complete installer list for
five minutes. A successful availability probe confirms the tag and download bytes.
Signature and installed-upgrade checks are separate release checks.

The installer list and transfer require a verified customer with access to the selected account. GitHub normally issues a short-lived download redirect, which goes straight to its release CDN. A recipient can reuse that URL until it expires. If GitHub returns the bytes directly, the portal streams the response within the hosting platform's response limits.

Signed-in desktop clients check `/api/desktop/updates/unsigned` or `/api/desktop/updates/stable` using their
portal OAuth session. On the unsigned channel, Apple Silicon clients that send `?platform=darwin-aarch64`
read `latest-darwin-aarch64.json` on `Envsoftio/advocate_app`'s `main` branch. A missing Apple Silicon
pointer falls back to `latest.json`. Windows x64 clients that send `?platform=windows-x86_64` read
`latest-windows-x86_64.json` on `main`. Linux x64 AppImage clients that send `?platform=linux-x86_64`
read `latest-linux-x86_64.json` on `main`. Debian clients that send `?platform=linux-x86_64-deb`
read `latest-linux-x86_64-deb.json` on `main`. A missing Windows or Linux pointer returns HTTP 204. Legacy requests
without a platform and requests for Intel Mac read the shared pointer. The stable channel
resolves GitHub's Latest designated release. The portal returns HTTP 204 when a requested platform has no
package. Tauri verifies each update using the channel's embedded public key.

Windows metadata uses the `windows-x86_64` key, the NSIS EXE's updater signature, and the authenticated
`/api/desktop/updates/unsigned/<tag>/windows-x86_64` download route. The route redirects to the private
release asset through the same flow as macOS. Windows users install the first updater-enabled build by hand.

Linux metadata uses the AppImage signature for `linux-x86_64` and the Debian signature for `linux-x86_64-deb`.
The authenticated `/api/desktop/updates/unsigned/<tag>/<platform>` route serves the corresponding package.
On the account download page, the AppImage and `.deb` use the same authenticated installer endpoint with
`format=AppImage` or `format=deb`. Existing Debian users install the first updater-enabled `.deb` with APT.
Later updates are available in **Settings → Software updates** and install through APT after system authorization.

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

Deploy the portal before advancing the platform feeds. The release tool checks for
`X-CasePacket-Update-Protocol: 2` on the protected metadata route for each selected updater platform.
For a Linux publication it also checks `X-CasePacket-Update-Linux-AppImage: 1` on that route.
Older Apple Silicon installations that use
the shared or direct GitHub feed need one manual installation to join the Apple Silicon feed.

Verify the Microsoft Store link, Mac installer, and both Linux downloads in a signed-in browser. For isolated installer and updater
checks, start the disposable Nuxt portal with `--import ./scripts/mock-github-release.mjs` immediately after `node`.
Run the portal or desktop auth harness with `CASEPACKET_PORTAL_CHECK_INSTALLERS=1`. The fixture provides synthetic
releases and dummy packages.

## Desktop authorization contract

Migration `0039_casepacket_only_desktop_client` provisions the public native client `casepacket-desktop`, its
authorization-code and refresh grants, its PKCE requirement and its audit record. The desktop app uses the same client ID.
The super-admin overview reports the registration's status. A missing or disabled registration requires administration
or deployment repair. CasePacket stores offline access under `casepacket-desktop` and the configured portal origin.

Ordinary desktop sign-in requests `prompt=consent`. A signed-in customer reviews **CasePacket Desktop**, their account email and the requested access. **Switch account** signs out the browser session and returns to the same review after sign-in. A signed-out customer signs in before review.

When vault recovery requires identity confirmation, the desktop app requests `prompt=login consent` even with an active browser session. The dashboard sign-in form explains that signing in will open the desktop app, completes the signed request and returns directly to the desktop callback.

The desktop app handles `legal.casepacket.studio:/oauth/callback` as a private-use URL scheme. It opens the system browser to the server's OAuth authorization endpoint and uses Authorization Code with PKCE `S256`. Generate a fresh verifier, challenge, and unpredictable `state` for each attempt. Use the built-in public client ID for token exchange without a client secret. On callback, verify `state`, exchange the code with the original verifier, and store tokens in the operating system's secure credential store. The portal does not receive local matter or document content.

CasePacket reads current personal and organisation memberships from `casepacket_accounts` and trial status from
`casepacket_trials` at UserInfo. These claims are scoped to the audited CasePacket desktop client.

The authorization server's public metadata and a full native round trip must be checked against the desktop application before release. The web portal alone cannot verify OS scheme registration or token storage.

See [Portal smoke checks](#portal-smoke-checks) for the current disposable-server workflow.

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

This is a disposable historical cutover rehearsal. The mock exercises the download routes. To test native first sign-in, append an unused path such as
`/private/tmp/native-sign-in.json` to the `after` command. Keep the loopback portal running and immediately run the
desktop's `casepacket_vault_reopens_after_online_sign_in` test with that fixture. It exercises sign-in with a
vault created by the current CasePacket build. This rehearsal does not clear the production OAuth retirement hold.

### Desktop trial activation

The portal signs both trial and paid desktop grants. Set `CASEPACKET_DESKTOP_LICENCE_SIGNING_KEY_ID` and provide
the Ed25519 PKCS#8 PEM in the server secret `CASEPACKET_DESKTOP_LICENCE_SIGNING_KEY`. When upgrading, set these
names in the portal environment before deploying and reuse the existing key and key ID. New trials are enabled by default.
Set `CASEPACKET_LICENCE_TRIALS_ENABLED=false` to pause new trials. Existing trials keep their original expiry.

Desktop licensing issues a signed grant bound to the installation. Trial activation requires an eligible account owner. Open the workspace online in CasePacket to renew offline trial access with the original trial expiry.

Build the desktop app with `CASEPACKET_DESKTOP_LICENCE_VERIFY_KEYS` set to the matching key ID and unpadded base64url encoding of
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
`CASEPACKET_DESKTOP_LICENCE_VERIFY_KEYS` before releasing the desktop package. Verify the staged portal and packaged app together
before distributing the enforced build. Roll out the desktop and portal together.

On macOS, the local-trial debug build opens the default browser and receives the authorization response at
`http://127.0.0.1:3018/oauth/callback`. The listener binds to loopback while sign-in is pending. The launcher registers
the exact callback in the local-trial database and enables local reporting. Packaged builds use the [private-use callback](#desktop-authorization-contract).

## Deployment prerequisites

- Netlify must receive `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `BETTER_AUTH_URL` (the exact HTTPS portal origin), `BETTER_AUTH_SECRET`, `ZEPTOMAIL_SMTP_PASSWORD` and `ZEPTOMAIL_FROM` as server environment variables. Use separate database and secrets for deploy previews. Never use the local development `.env` in Netlify.
- Netlify uses `npm run build` with the Nitro `netlify` preset. The preset writes public files to `dist` and generates the server function for the portal and its API routes.
- Back up each target database and verify restore. Use the [guarded migration procedure](#casepacket-rollout). Use a hosted or test HTTPS libSQL database for production-like deploy previews.
- The desktop app and portal use `legal.casepacket.studio:/oauth/callback`. Verify control of the private-use scheme's
  reverse-domain namespace before publication. [OAuth 2.0 for Native Apps](https://www.rfc-editor.org/rfc/rfc8252.html#section-7.1)
- Review dependency advisories and complete the [delivery validation checklist](../VALIDATION.md) and [release checklist](release-checklist-2026-12.md) for the candidate build.
- Rotate the existing early access Google Apps Script shared secret before deployment. Its old value was present in the tracked `.env.example`; the local value has been moved to ignored `.env`.

## Organisation membership slice (local verification)

The membership schema and its historical table rename are covered by migrations `0001` through `0003`. Apply schema changes through the [guarded rollout](#casepacket-rollout). Keep `BETTER_AUTH_URL` set to the browser origin so invitation links resolve to the intended portal.

Signed-in verified users can create an organisation from `/portal`. The organisation owner or admin can use `/a/:accountId/members` to invite, revoke, manage roles, or remove members according to their role. Owners can request transfer to an existing verified non-owner member. The recipient opens `/invite/:token`, signs in with the exact verified invited email, and accepts. The recipient must have a session created within ten minutes for ownership acceptance; the initiating owner also needs a recent session. The transfer makes the recipient owner and the initiator admin. Activity is visible at `/a/:accountId/activity`; super admins can see the organisation list at `/internal/organisations`.

Membership acceptance does not create a subscription, entitlement, device assignment, or document permission. Invitation links expire after seven days. Revoke an invitation and submit a new one to reissue it. If email delivery fails after the invitation is saved, the members screen reports that state. Revoke and reissue after delivery recovers.

## Application errors and runtime logs

Application-owned `/api/portal`, `/api/accounts`, `/api/membership`, and `/api/internal` failures use `{ "error": { "code", "message", "requestId", "retryable" } }` with the corresponding HTTP status and `X-Request-Id` response header. The request ID is generated by the handler, not accepted from a caller. Better Auth's `/api/auth/**` OAuth and session protocol responses remain vendor-owned. Structured runtime error entries go to function stdout/stderr; audit events remain in the database. Logs contain route templates, not request URLs, bodies, cookies, headers, tokens, SQL text, or account identifiers. Configure restricted access and retention for Netlify function logs before launch.

`/maintenance.html` is a static asset in the published Netlify directory. It is reachable when the CDN can serve static files even if the Nitro function or database fails. It is not an automatic replacement for failed SSR/API requests. A failure before the Nitro handler starts, a Netlify platform failure, or DNS/TLS/CDN outage may bypass both the application logger and this page. Monitor Netlify separately and check the published static path from a deploy preview. Application SSR errors rendered by `app/error.vue` show only safe text; a platform-generated error or a failure outside application-owned routes can still require provider-level handling.

Before release, check 401, 403/404, 409, 422, 429, 500, and database 503 responses against server logs in a deploy preview. Confirm the `X-Request-Id`, JSON `requestId`, and log `requestId` match, and inspect browser HTML/payloads for stack or secret leakage. Exercise a failed SSR request and a static `/maintenance.html` request with the function unavailable. Repeat the handler checks in a deploy preview. Netlify pre-handler and function-outage behavior requires that deployment; local checks cannot establish it.

## Internal customer directory

The internal Customers page lists registered users with bounded name/email search and 25-row pagination. A detail page shows verified-email status and current account memberships. Both API routes require a verified super admin; the directory and detail reads create fixed-text audit events. They do not expose auth credentials, payment details, device state, matter content, or invitation tokens. The UI does not imply that billing or licensing data exists.

`node --test tests/customer-directory.test.mjs` exercises filtering, parameter safety, membership counts and pagination against a disposable in-memory SQLite database. Before release, check the 401/403 boundary and audit entries through a signed-in browser against a deploy preview, including a user without staff access. The current search uses SQLite `lower` and `instr`; non-ASCII case folding may require a dedicated indexed search strategy if customer names need it. Large directories will also need indexed search before this table grows substantially.

## Internal organisation inspection

The Organisations page supports bounded name search and 25-row pagination. A detail page shows current members and the 100 most recent open invitations, including expired pending invitations and ownership-transfer purpose. No invitation token or token hash is returned. Member names link to the internal customer directory. Both API routes require a verified account with an active super-admin role and audit each successful read. The former unpaginated organisation route was removed.

`node --test tests/organisation-directory.test.mjs` checks query scoping, search, pagination, expired invitations and token omission against a disposable in-memory database. Before release, verify access denials, staff audit entries and mobile layout in a deploy preview.

<a name="support-conversations-18-november-2026"></a>

## Support conversations

The support routes use the account-scoped `support_ticket` and `support_message` records from migration `0004`. Use the [guarded rollout](#casepacket-rollout) for the target database.

Verified customers use `/a/:accountId/tickets` to create and view only tickets they created for that account. Every customer request checks current account membership; detail and reply queries also check the creator. Categories are question, bug, billing and feedback. JSON request bodies are capped at 48 KiB; subject length is at most 120 characters and message length is at most 10,000. Vue renders both as text. Ticket and reply submissions carry a client-generated UUID key so a retry after an uncertain response cannot create a second record. After an ambiguous response, the UI asks the user to check the ticket or conversation before retrying with the same key. Customers and staff can reply while a ticket is active; resolved and closed tickets have no reply form. Reopening policy and SLA targets remain undecided and are not promised in the UI.

Verified super admins use `/internal/tickets` to search by subject, account name or creator email, read conversations, reply and set any of the five PRD statuses: Open, Awaiting support, Awaiting customer, Resolved and Closed. Staff reads and writes create fixed-text audit events; runtime logs remain separate and contain no ticket text. Customer responses omit creator email, account name and staff submission keys. There are no staff notes, assignees, priority controls, email notifications or attachments in this slice.

Run `node --test tests/support.test.mjs` for access, idempotency, reply status, privacy and audit coverage. In a deploy preview, verify the customer and staff flows, 401/403/404 responses, redacted server errors, concurrent writes and mobile layout.

## Licence catalogue and Razorpay checkout

Apply the current billing schema through the [guarded rollout](#casepacket-rollout). Solo includes two devices for ₹499 per month including
GST. Chamber is ₹349 per device per month including GST with a three device minimum. The existing seven day trial is
enabled by default, including in hosted environments.

Super admins can add drafts, publish them, edit current plans, archive plans from sale and permanently delete unused plans in **Licence plans**. Purchase records retain the plan name, rate, device count, selected term, discount and total accepted at checkout.

Enter catalogue prices including GST. The portal calculates prepaid or coupon discounts from those prices and sends the displayed final total to Razorpay.

The same server settings cover prepaid subscriptions, renewals, credit packs, tier upgrades and additional Chamber seats. No new payment migration is needed beyond the billing migrations listed above.

- For a non-production environment, use `RAZORPAY_MODE=test`, an `rzp_test_` key ID and a separate test database. Never reuse a database between modes. Existing unprefixed purchase references are test orders.
- For an approved production release, set `NODE_ENV=production`, `BETTER_AUTH_URL=https://casepacket.legal`, `RAZORPAY_MODE=live` and initially `RAZORPAY_CHECKOUT_PAUSED=true`. When set, the deployment `CONTEXT` must be `production` for live checkout. Scope credentials to the production server runtime only.
- Store the matching [key pair](https://razorpay.com/docs/payments/dashboard/account-settings/api-keys/) in `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Live IDs start with `rzp_live_`. Configure `payment_link.paid` at `/api/webhooks/razorpay` on the matching HTTPS portal with a separate `RAZORPAY_WEBHOOK_SECRET`. A valid [raw-body signature](https://razorpay.com/docs/webhooks/validate-test/) triggers a server lookup. Access changes only after a matching captured payment.
- Set `RAZORPAY_CHECKOUT_PAUSED=false` to allow purchases after release approval. Set it back to `true` to stop issuing and reopening links while retaining status checks and webhook processing. Links already issued by Razorpay may still be payable. Retain the credentials and webhook until all outstanding orders settle or expire. Clearing credentials disables reconciliation too.

A customer account owner or billing manager can select 1 to 12 months of prepaid access in **Plans & billing**. The customer reviews the total and savings before paying once through Razorpay's hosted payment page.

Super admins manage the tiers under **Licence plans → Prepaid discounts**. The initial tiers are 5% from 4 months, 10% from 6 months and 15% from 12 months. The discount from the longest qualifying threshold applies to the full term on all plans. Updates take effect for new checkouts. A payment link already issued retains its accepted total.

The portal can recover the same payment link after an interrupted request. Confirmed payments appear in **Payment status** with the purchased term and expiry. Access runs for the selected number of calendar months. Customers can renew early and keep their remaining paid days.

See [Razorpay readiness](razorpay-readiness.md) for merchant activation, invoicing, refunds and live verification. The offline tests simulate provider responses and cannot verify the merchant account.

A verified payment starts the purchased term at payment time and ends an overlapping staff grant. A staff grant scheduled to begin within the paid window is revoked. Staff grants outside that window stay in place. Renewals start after overlapping purchased access, preserving its remaining days. If the purchase has fewer seats than are already assigned, overlapping staff access stays in place and the purchase is scheduled after it. Reconciliation records the purchase, its single term, staff revisions and audit events in one transaction.

### Coupon offers

Under **Licence plans → Coupon offers**, a super admin can save a draft, publish its code, edit its terms, or pause it. Each offer has a fixed rupee discount. Optional restrictions cover the plan, account type, exact access duration, first purchase or returning customers, dates and maximum redemptions.

Customers enter the code in **Plans & billing**. The portal applies the larger of the coupon and prepaid discounts to the term. The payable amount stays at or above ₹1. An accepted checkout reserves a redemption until its payment is confirmed or its payment link is reconciled as expired or cancelled. Pausing an offer blocks new applications and keeps the amounts on existing payment links.

## December release verification

Run the release journeys against a fresh loopback portal using a disposable SQLite database migrated with the current journal as described in [Local setup](#local-setup). Enable local reporting intake and trials. Leave checkout credentials unset. Use the same synthetic Ed25519 signing key as the loopback server. Browser verification uses Chrome and the desktop checkout's installed Playwright package.

```sh
CASEPACKET_PORTAL_CHECK_URL=http://127.0.0.1:3015 \
CASEPACKET_PORTAL_CHECK_DATABASE=file:/private/tmp/release-verification/portal.db \
CASEPACKET_DESKTOP_LICENCE_SIGNING_KEY="$(cat /private/tmp/release-verification/signing.pem)" \
PLAYWRIGHT_MODULE_PATH="$(pwd)/../casepacket_app/frontend/node_modules/playwright/index.mjs" \
CHROME_EXECUTABLE='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' \
node scripts/verify-portal.mjs --release
```

See the [December release checklist](release-checklist-2026-12.md) and [Razorpay readiness](razorpay-readiness.md) for owner actions.

## Earlier verification records

[Portal verification archive](portal-setup-archive.md) collects the dated platform, billing, reporting, member-management and browser runs.

<a name="navigation-loading-and-motion--26-november-2026"></a>

- [Navigation, loading and motion — 26 November 2026](portal-setup-archive.md#navigation-loading-and-motion--26-november-2026)

<a name="workspace-manager-sizing-and-hover--26-november-2026"></a>

- [Workspace manager sizing and hover — 26 November 2026](portal-setup-archive.md#workspace-manager-sizing-and-hover--26-november-2026)

<a name="local-browser-verification-18-november-2026"></a>

- [Local browser verification, 18 November 2026](portal-setup-archive.md#local-browser-verification-18-november-2026)

<a name="naming-migration-18-november-2026"></a>

- [Naming migration, 18 November 2026](portal-setup-archive.md#naming-migration-18-november-2026)

<a name="dependency-advisory-status-18-november-2026"></a>

- [Dependency advisory status, 18 November 2026](portal-setup-archive.md#dependency-advisory-status-18-november-2026)

<a name="dependency-refresh-18-november-2026"></a>

- [Dependency refresh, 18 November 2026](portal-setup-archive.md#dependency-refresh-18-november-2026)

<a name="local-error-check-18-november-2026"></a>

- [Local error check, 18 November 2026](portal-setup-archive.md#local-error-check-18-november-2026)

<a name="end-to-end-login-and-support-verification-18-november-2026"></a>

- [End-to-end login and support verification, 18 November 2026](portal-setup-archive.md#end-to-end-login-and-support-verification-18-november-2026)

<a name="environment-and-reproducible-commands"></a>

- [Environment and reproducible commands](portal-setup-archive.md#environment-and-reproducible-commands)

<a name="confirmed-defects-and-changes"></a>

- [Confirmed defects and changes](portal-setup-archive.md#confirmed-defects-and-changes)

<a name="verification-evidence"></a>

- [Verification evidence](portal-setup-archive.md#verification-evidence)

<a name="checks-still-required-before-release"></a>

- [Checks still required before release](portal-setup-archive.md#checks-still-required-before-release)

<a name="results-on-macos-5-december-2026"></a>

- [Results on macOS, 5 December 2026](portal-setup-archive.md#results-on-macos-5-december-2026)

<a name="native-reporting-follow-up-5-december-2026"></a>

- [Native reporting follow-up, 5 December 2026](portal-setup-archive.md#native-reporting-follow-up-5-december-2026)

### Connect SEOblog to CasePacket guides

1. In the SEOblog project settings, set the primary domain to `casepacket.legal` and the blog base path to `/guides`. Verify the canonical URLs of any guides already published.
2. In the CasePacket Netlify site's environment variables, set `NUXT_SEO_BLOG_API_BASE_URL` to `https://blog.proctorplus.io` and `NUXT_SEO_BLOG_API_KEY` to the existing CasePacket project key. Use the **Functions** scope and **Production** deploy context. The key needs `content:published:read`, `discovery:read`, and `redirects:read`.
3. Redeploy CasePacket to apply the environment settings. Approve and publish a guide in SEOblog. Check `/guides/`, its article URL, and `/sitemap.xml`. To link a guide to a CasePacket feature, tag it with that feature's path slug in SEOblog, such as `court-bundle-software`.

**Update the website first, then send new guides.** Until the update, the banner in a new guide would appear as ordinary text.

New guides carry the wording in an editable call to action. The website recognises the first matching block with a bold opening paragraph, a short explanation, an optional list of two or three papers and a link to a CasePacket feature. Keep it between top-level paragraphs or sections. It takes precedence over the entry for the guide slug in `content/guide-banners.json`. That file covers older guides without republishing them. The `before` field names the section above which the banner appears. If the heading disappears, the website looks for a suitable break near 45% of the text. With neither source, there is no banner.

To change the offer across all guides, edit `guideOffer.label`, `guideOffer.note` and `guideOffer.button` together in `content/site.json` and update the website. Check the sign-up page still matches the offer. Keep pricing and trial wording out of the guide itself. Reading time, downloads, the outline and discovery text use the article without the banner.

The Nuxt deployment renders guides, discovery files, and Markdown on request. The standalone static export contains the product and policy pages and their generated discovery files.

Successful public guide HTML and JSON responses use a 60-second Netlify cache keyed by query. A server process can reuse the published catalog and articles for 30 seconds, so allow about 90 seconds for an edit or unpublish to appear everywhere. Images use five minutes in the browser and an hour on Netlify. Publish replacements with a new media asset ID. Sitemap, Markdown and LLM endpoints read directly from SEOblog on each request.

The guide sitemap lists primary categories and selected topics when the publishing manifest includes an eligible article in that collection. To add a topic with a distinct reading list, add its slug and introduction to `topics` in `shared/guide-listings.ts`. Other tag filters point to their shared category or the guide index as canonical. Subsequent pages keep their own cursor URLs. If the post list is unavailable, the sitemap still uses the article URLs from the manifest.

After publishing, confirm that the canonical URL appears in `/sitemap.xml`, that `/llms.txt` links to the guide’s Markdown page and that `/llms-full.txt` contains its text. On a production deploy, request the same guide twice and inspect `Cache-Status` for a hit. Check that the guide and its listing use the same cover URL.

## Desktop usage release order

Apply migration 0065, deploy the portal, then release the desktop. Older portals permanently reject new actions. India dates use the beginning of each reported hour, so 18:00–18:59 UTC stays on the earlier day.

## Desktop workspace backup rollout

Deploy the portal before the matching desktop. The new desktop requires the updated vault-recovery handler, including for creator confirmation of a matter preview. Existing clients can still use the original PIN and matter operations. No additional database migration or configuration is needed. Preserve the existing recovery encryption secret and database.

Workspace registration and release use `save_workspace` and `recover_workspace`. The server derives a separate storage identity for the authenticated creator, account and vault. Member and password parameters are refused for workspace operations. The firm-owner recovery path remains limited to the original matter identity. Confirmation uses `check_workspace` or `check_restore` and rechecks membership and registration without returning another credential. A sign-in at least five minutes old requires sign-in again. The native preview expires after 15 minutes.

The desktop also calls `check_workspace_commit` after staging and before committing the workspace transaction, and before repairing missing files. This action requires an authenticated session. It compares `creatorUserId` with the authenticated subject and rechecks membership and the exact workspace registration in the database. It returns only an access decision. It cannot supply a recovery key, consume a recovery attempt or replace the recent sign-in required for key release and preview confirmation. A long restore can therefore finish after the five-minute window. A denied or unreachable final check rolls back a staged restore. An older portal will refuse this action, so deploy the portal first.

Before rollout, revoke a synthetic user's membership during staging. Confirm that the transaction rolls back, no second key release is recorded and the empty destination still accepts a restore after access is re-established. Test a synthetic account with both kinds of files. Verify expiry, revoked membership, unknown vaults, owner recovery for a departed member’s matter and denial for that member’s workspace. Recreate earlier development workspace files from the original vault with the new desktop.
