# Delivery validation archive

These records describe the builds, configurations and environments used in each run. Use the [current validation checklist](VALIDATION.md) for new release checks.

## Live CasePacket verification, 3 December 2026

The public homepage and web manifest use CasePacket branding. The homepage canonical is
`https://casepacket.legal/`. The eight retired asset URLs return HTTP 404. The hosted portal uses the
CasePacket Turso hostname, and the original database is retained read-only for rollback. The current desktop
OAuth client proceeds to sign-in. Production OAuth retirement remains on hold pending the signed installer
and installed upgrade verification. [Hosted homepage](https://casepacket.legal/) · [Production deploy](https://app.netlify.com/projects/casepacket/deploys/6b115b044763a1b0e2fde2f2)

## CasePacket desktop sign-in cutover, 1 December 2026

Migration `0039` passed on fresh and upgraded databases, including a fixture with the earlier callback bridge applied.
Both local SQLite databases were backed up and migrated. They passed integrity and foreign-key checks and retained
their account, consent and OAuth grant row counts. The disposable loopback portal completed CasePacket sign-in with
PKCE, rejected the retired URI and client, rotated refresh tokens, issued a signed version 3 trial grant and served the
protected updater and vault recovery. All 71 Nuxt tests, type checking, Drizzle's migration check and the isolated Node
production build passed.

The configured Turso development database applied `0035` and `0039` after a scoped snapshot of the affected OAuth
settings and migration history. The remote ledger hashes matched and foreign-key checks passed. The running dev portal
completed browser sign-in, consent, the CasePacket PKCE callback, workspace lookup and refresh rotation against Turso.
It rejected the retired client and callback. The synthetic test account and sessions were removed.

The rebuilt Apple Silicon app also completed browser sign-in against the Turso-backed dev portal. Chrome handed
`legal.casepacket.studio:/oauth/callback` back to CasePacket, and the app opened the disposable Personal workspace.
Turso recorded consent, a refresh grant, the workspace and an active trial. The synthetic test records were removed.
Public deployment checks are pending.

## CasePacket rebrand, 30 November 2026

The production default is now `https://casepacket.legal`. A disposable database and packaged Node server were used to
issue desktop credentials under the previous OAuth origin, restart with the CasePacket origin, and refresh those
credentials against the same user and account. Browser sign-in validation and both desktop release checks passed on the
CasePacket host with both callbacks registered. The test used loopback transport. All 70 Nuxt tests passed.

On Node 24.22.1, the locked dependency install and Nuxt preparation, formatting, typecheck and all 65 tests passed.
Builds for the Node server, static export and Netlify preset passed. The Node production server and static preview
served the expected titles, canonicals, policy pages, manifest and eight permanent asset redirects. Chrome verified the
visible wordmark and theme migration at 390 and 1440 pixels.

The CLI migrated a disposable libSQL database. A separate pre-rebrand upgrade fixture preserved OAuth grants, consent,
client settings, disabled state and audit entries. A second run retained the same rows. The portal browser harness
passed 19 groups. Desktop OAuth passed PKCE, callback, replay and refresh checks, trial signature and retry, vault
recovery, AI reporting and authorized update delivery using local mail previews and a mocked release provider.

`npm run verify` passed its content, branding, redirects and size checks. The static export totals 252,136 bytes of
gzipped JavaScript across all routes, under the existing 256,000-byte limit. Client chunking consolidates shared
runtime, Reka UI and icon code. Chrome verified that the public homepage skipped the private route chunks and that
signed-in customers and staff could load their pages and navigate on the packaged Node server. The older delivery
results below describe their original builds.

On 1 December 2026, two public DNS resolvers returned NXDOMAIN for `matterdraft.legal`, and the authoritative `.legal`
registry returned HTTP 404 for its RDAP lookup. The same registry returned a registration and nameservers for
`casepacket.legal`. Control of the previous domain, hosted HTTPS, OAuth, updater delivery and the hosted migration
remain release checks. [Registry lookup](https://rdap.identitydigital.services/rdap/domain/matterdraft.legal) · [Google Public DNS](https://dns.google/resolve?name=matterdraft.legal&type=A)

In the 1 December hosted snapshot, the homepage and web manifest still used the previous branding and the
canonical still pointed to the old domain. The stable update route returned `SIGN_IN_REQUIRED`. The portal
validated the previous callback and sent the CasePacket callback to the authorization error route. Desktop
installations from the earlier release used the old hostname for portal access.

The hosted browser sign-in page loaded, and the sign-in API returned HTTP 403 `INVALID_ORIGIN` to a request from
`https://casepacket.legal`. With the updated source and the existing production auth base URL, a disposable account
signed in and read a secure, host-only session on both domains. An unrelated origin was rejected. A disposable preview
configuration accepted only its own origin. All 65 Nuxt tests passed after the change.

The signed trial grant cutover passed all 65 Nuxt tests and a disposable OAuth HTTP run. The same account first
received version 2 and then received CasePacket version 3 with the same expiry and signing key. The verifier
checked both signatures, an unsupported version, both native callbacks, and refresh across callback retirement.

A disposable Nuxt HTTP run simulated both production hostnames with the installed auth issuer. CasePacket sign-in,
organisation creation, invitation email links and support ticket submission passed. A cross-origin membership
write was rejected. Both hosts completed native PKCE. A refresh credential issued on the previous host rotated on
CasePacket, and each authenticated updater manifest returned matching download URLs and fixture signatures for
its own host. The release provider was mocked. Nuxt type checking and all 66 tests passed.

A later loopback run completed account sign-up, email verification, one welcome email per account, password reset,
and sign-in with the new password on both hostnames. Verification and reset links and new checkout returns used
the originating host. The HTTP run used local mail previews and a mocked Razorpay endpoint. The checkout regression
test also recovered an existing payment link on retry. Nuxt type checking and all 67 tests passed.

An isolated Nuxt run generated and rendered the homepage and all three policy pages with a disposable
`CASEPACKET_SUPPORT_EMAIL`. Their footers, visible policy contact links and downloadable Markdown used that address.
Clearing the setting and regenerating restored the previous address in each output. The generator rejected
malformed recipient settings. Nuxt type checking, all 68 tests, static generation and its verifier passed. The
static run used a disposable HTTPS database configuration and totalled 252,176 bytes of gzipped JavaScript.
Cloudflare and Google Public DNS returned no MX record for `casepacket.legal` and NXDOMAIN for the previous domain identified above.
Receipt at a replacement mailbox remains a hosted rollout check.

The current Node and Netlify production presets also built in an isolated checkout with the replacement support
setting and a disposable HTTPS database configuration. The packaged Node server returned the CasePacket manifest,
rendered the privacy contact and canonical, accepted both portal origins through auth input validation, and
required sign-in for stable update requests on both simulated hosts.

The callback retirement command opened streams for all four installers in a published CasePacket fixture and
rejected draft, incomplete, previous-brand and mismatched releases. A failed CDN response also stopped the
check. The live configured GitHub release lookup returned HTTP 404. Nuxt type checking and all 69 tests passed.

The installer availability check also rejects successful responses that advertise a shorter file than the release
metadata, for both direct GitHub downloads and CDN range responses.

The local development database had already applied `0037`, which retired the previous callback. Migration `0038`
restored both callbacks in the local database after a private backup. Its migration history, record counts and
integrity checks passed. A fresh database skipped the archived `0037` and the pending `0039`. The disposable upgrade
fixture preserved OAuth grants, consent, disabled state and audit rows through both the repair and the later retirement.
Against the packaged portal on loopback, both release channels verified both callbacks on the simulated production
hosts. Enabling the retirement flag during the bridge failed the publication check. Fresh PKCE sign-in passed on
both callbacks during the bridge. After testing `0039` on the fixture, the previous callback was rejected and a refresh
grant issued through it still worked. All 69 tests, Nuxt type checking and Drizzle's migration check passed.

A fresh source build passed for the Node server, Netlify and static export. The newly built Node server passed the
loopback callback checks again. Static verification passed for all four public routes, with 252,166 bytes of gzipped
JavaScript across all routes.

The updated source defaults public canonicals, structured data and discovery files to `casepacket.legal`. All 65
tests, type checking, formatting and the Node, Netlify and static builds passed. The static verifier checked the
generated canonical headers, policy and homepage metadata and sitemap. All-route JavaScript totalled 252,127 bytes
gzipped. The hosted deployment still needs the updated site and callback bridge.

Read-only GitHub requests using the configured release credential returned HTTP 404 for the release repository,
release list, a previously published tag and the unsigned update manifest. Hosted installer and updater delivery
still require verification with a credential that can read the release repository.

The same published tag returned HTTP 200 through the Git credential helper and HTTP 404 through the portal's
configured credential. With the working read access, the portal's selector returned the four pre-rebrand installers
from `v0.1.1-unsigned.11`. The retirement check rejected that set. The hosted portal still needs its own working
release credential and a published CasePacket installer set.

The rebuilt Node server served the real `v0.1.1-unsigned.11` update manifest to a disposable account that signed in
through the previous desktop callback. All four updater downloads matched the published SHA-256 checksums, and the
manifest signatures matched the release feed. The signed-in portal also delivered all four legacy installers,
verified their SHA-256 checksums, and recorded the exact release tag for each download. Unauthenticated requests
were denied. The run used a disposable database, loopback transport and working Git read access for the release
requests.

In an earlier read-only check, the checkout's configured remote libSQL database had 35 applied migrations and no
ledger entries for the current `0035`, `0036` or `0038` migration timestamps and hashes. The built-in OAuth client
accepted only the previous callback, and the web manifest still used the earlier branding at that time.
A disposable compatibility run registered both callbacks, completed fresh PKCE sign-in with each callback, and rejected a
callback mismatch on token exchange. All 19 portal browser groups passed. That fixture migrated through `0036`.
Exercising the pending retirement SQL on that disposable portal blocked fresh sign-in through the previous
callback, preserved access through a refresh grant issued before retirement, and allowed fresh CasePacket sign-in.

The 1 December follow-up on the current worktree passed all 65 Nuxt tests, type checking and the full formatting check.

Validated on 29 October 2026 UTC (30 October in India). This report describes the delivered source and generated static export, not a deployed production domain.

## Build and automated checks

The project was installed and built with Node.js **24.22.1** and npm **11.9.0**. The recommended Node release in `.nvmrc` is **26.13.0**. Exact dependency versions are recorded in `package-lock.json`; the TypeScript compatibility decision is in `README.md`.

| Check | Result |
| --- | --- |
| Dependency installation | Completed successfully with the pinned dependency tree and lockfile. |
| `npm run typecheck` | Passed. |
| `npm test` | Both test files passed: 11 configuration/content cases and 7 encoding/cache cases. |
| `npm run generate` | Completed successfully; generated the homepage, all three policy routes, fallback pages, payloads and static assets. |
| `npm run verify` | Passed; its size report is printed to the terminal. |
| Component compilation | All 20 landing Vue components passed client and SSR compilation checks. |
| Controller lifecycle | Listener/timer cleanup and repeat disposal were checked; an in-flight mock request was cancelled on cleanup. |

The exported-page verifier checks canonicals, descriptions, social images, one H1 per content route, unique element IDs, draft-policy noindex settings, structured data, required discovery/assets and size budgets. It also checks that the HTML CSP precedes scripts and includes the expected hashes. Policy publication tests confirm that unresolved business fields prevent publication mode from generating a misleading published result.

The preview-server tests cover `Accept-Encoding` quality values, forbidden encodings, identity fallback, unavailable sidecars, rejection when no acceptable representation exists, no-cache handling for missing assets and the mutable Nuxt build manifest.

## Production browser checks

The generated static site was opened in Chromium. Responsive checks used actual CSS viewport widths of **1440, 1280, 768, 640, 390 and 320 pixels** in an internal same-origin test frame. The frame was scaled only for inspection; the page's layout viewport retained the selected width. These checks are browser simulations, not a physical-device test matrix.

At each width, the document's scroll width stayed within its available client width. Mobile and tablet heading, paragraph, link and button width checks found no text overflow. The hero and workflow layouts were also inspected visually.

| Flow | Observed result |
| --- | --- |
| Hero and product illustration | Rendered at desktop, tablet and mobile widths; the illustrative sequence initialized. |
| Mobile navigation | Menu opened, followed its Automation link and closed. |
| Demo dialog | Opened and closed, supported Escape, and fitted the mobile viewport without horizontal overflow. |
| Default request mode | Fictional test details produced the selectable copy fallback; no booking request was sent. |
| Enlarged workspace | Opened the current product view in its dialog and closed successfully. |
| OCR example | Finished its illustrative recognition step and made the sample text editable. |
| Collation and pagination | Adding two affidavit pages changed 196 to 198; Agreement moved to pages 45–83 and its index reference became 45. |
| Manual bookmark | A keyboard-activated Add action created a sample bookmark at page 196. |
| Template generation | Selecting Affidavit exposed Deponent; submission populated Supporting Affidavit and the entered fictional deponent in the preview. |
| Volume splitting | Default allocation showed 296/295/273 pages; a 450-page target produced 421/443. A 150-page target retained oversized documents and displayed their review warnings. |
| Validation | Resolving all three example findings changed the count from 3 to 0. |
| Policy navigation | Privacy loaded through the Nuxt link with `noindex, follow`; returning to the landing page restored functioning controls. One pagination toggle after return produced 198 pages. |
| Scroll reveals | All 12 workflow steps acquired their visible state when the section was reached. |
| Missing page | An unknown route rendered the branded 404 page and return action. |

No hydration errors or refused-content CSP errors were observed during these checks. The browser environment emitted its own extension-metadata messages; those did not originate from the application.

### JavaScript-disabled rendering

A copy of the exported homepage was checked with scripts removed and iframe script execution disabled. It retained all **28 headings**, visible hero/product content and the explanatory noscript notice. No scroll-reveal hiding classes or hero initialization flag were present. Interactive examples and the request form correctly remain JavaScript features.

The responsive/no-JS test harness is excluded from the delivery. Production frame restrictions remain in the delivered headers. Reduced-motion CSS and controller branches were reviewed; the browser's operating-system preference was not changed or physically device-tested.

## Size checks

The numbers below were recorded by the verifier for this historical validation. Gzip values are computed from the generated files for comparison and budgeting; they are not a network-timing benchmark. The export also includes gzip and Brotli sidecars.

| Resource | Measured size |
| --- | ---: |
| Homepage HTML | 115,612 bytes uncompressed; 22,279 bytes gzip |
| All route JavaScript chunks combined | 407,393 bytes uncompressed; 129,609 bytes gzip |
| All generated CSS combined | 167,330 bytes uncompressed; 33,422 bytes gzip |
| Self-hosted variable WOFF2 font | 71,200 bytes |

The all-route JavaScript total includes policy chunks; it is not the initial homepage transfer size. The font was reduced from 352,240 to 71,200 bytes, approximately **80% smaller**, while retaining the variable font axes and the characters required by this design. The page does not need external font or animation services.

No Lighthouse score, Core Web Vitals field result or guaranteed loading time is claimed. Hosting, network conditions, cache state and visitor devices will affect real performance.

## Before a public launch

- Set a verified demo email or endpoint if requests should leave the visitor's browser. No real submission service was configured or contacted during validation.
- Complete and review the policy Markdown before enabling publication mode. The supplied pages visibly remain drafts and are excluded from discovery exports.
- Regenerate after changing the domain, public configuration, source content or assets, then deploy the matching HTML, compressed assets and headers together.
- Verify the selected host's response headers and clean URLs after deployment. This delivery was not published to a hosting provider.

The dependency audit records one remaining upstream low-severity deepmerge advisory affecting seven package entries, with no current patched upstream release. It is documented with the inspected build-tool usage and is not represented as a clean audit.
