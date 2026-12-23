# CasePacket integration audit

23 December 2026 · Branch `feature/homepage-redesign`

## Comparison with current main

The earlier baseline below predates the merge of `main` at `c99a786`. This check used separate local Nuxt production builds of that commit and the combined redesign from `abd4b8c` and `603fca0`, including the link changes in this update. Both servers used temporary databases and the configured Guides CMS.

- **Page destinations.** Compared the rendered links on the homepage, eight feature pages, three policies, the Guides listing, all six articles and six account entry pages. Each page retained every distinct destination from its counterpart on main after resolving relative URLs. All 156 internal destinations passed, including 116 with fragments and the signed-out portal redirect. All 23 public aliases returned 301 and preserved a test campaign query.
- **Guides.** The six article bodies contain 24 CasePacket links across six feature pages. The renderer now keeps those links on the current deployment. All six article pages, detail API responses and Markdown versions returned 200. Each article included its feature banner, and the sitemap contained all six article URLs. All 11 distinct external citations returned HTTP 200 or 206 after one retry. This checks availability only. The standalone static export still excludes CMS routes and their navigation.
- **Backend.** All 39 page files remain. All 67 API handler files are byte-identical to main. The compiled routes match for 38 GET handlers, 23 POST handlers, six dispatchers and the additional early-access function. Early access adds Linux support and a development preview. These checks cover registration of the routes. They do not exercise every authenticated operation.
- **Browser.** Headless Chrome on loopback at 1440 × 850 and 390 × 850 with reduced motion followed a body link from every guide, exercised the product overview, grouping and bundle check shortcuts by keyboard and tested the early-access form with an intercepted response. Intercepted sign-in, personal signup and organisation signup requests matched main in URL, method, field names and applicable callback. The run created no real accounts or registrations.
- **Build.** Type checking, all 215 tests, the production build, static generation, 13 heading checks and static verification passed. Static generation warns about the two conditional Guides links because that build omits the server routes.

## Earlier audit

**The local development site now displays the published Guides.** The initial audit below found no local CMS connection on either revision and restored ten homepage link targets. The subsequent Guides work changed the listing and article layouts at the user's request. The original screenshots, build measurements and Lighthouse results below predate that work.

## Guides follow-up

Run `npm run dev` and open [Guides](http://localhost:3000/guides/) or [the OCR guide](http://localhost:3000/guides/legal-document-ocr-seals-signatures/). On loopback in development, when both private CMS settings are absent, Nuxt renders the pages from CasePacket’s published feed. A network connection is required. Article links load the local document, so the browser does not need cross-origin access to the feed. The published service also supplies images. Configured CMS connections and production builds retain their existing data source.

The frontend renders the published example at its original section boundary when one is present. The listing and articles share the redesigned header, typography and footer. The local server was offline at the start of the article check. Once restarted, it returned the OCR article. Chrome confirmed the article body, example, tables and links on direct load, card navigation and mobile dark-mode reload. Related guide suggestions can vary between requests because the service limits how long it waits for the catalogue.

The private CMS endpoints and local Markdown generator still require CMS configuration. The article metadata links to the published Markdown documents. The standalone static export excludes dynamic guide routes.

The final Chrome run passed 15 checks. All six articles opened from their cards and showed the published text, examples and downloads. Direct loads with JavaScript disabled also displayed all six articles. The listing and OCR article passed at 1440, 768, 390 and 320 pixels, and an unknown slug returned 404. Earlier runs with network interception recorded interrupted script and image transfers during network changes. The final run with normal browser caching recorded no failed requests or console errors. All 188 automated tests, type checking, production build, static generation, verification, formatting and Git whitespace checks passed.

## Baseline and scope

The local checkpoint `checkpoint/integration-audit-b5b1331` preserves the approved UI before this audit. The first redesign commit was `4f57468`, following `821a820`. The branch subsequently integrated the original site through `2952dcb`, the shared ancestor with the available `main`. I built that revision separately and compared it with `b5b1331` and the repaired working tree.

Local `main` at `c99a786` has 25 additional commits. They include guide banners, more detailed signup attribution and business analytics. In particular, `68b09b6` requires backend and database changes. These features were never present in the integrated baseline. They were excluded from this frontend repair.

## Guides investigation

| Evidence | Result |
| --- | --- |
| [Published listing](https://casepacket.legal/guides/) and [public JSON response](https://casepacket.legal/api/guides) | HTTP 200, connected and indexable, six records, six matching links, no next cursor |
| Published detail pages and their API responses | All six returned 200 with matching slugs, page headings, article text and canonical URLs |
| Published category and tag queries | Scanning and OCR returned 1, court bundles 3, court filing 2, and the seals-and-signatures tag 1. Rendered links matched the returned articles. |
| Chrome navigation | Opened an article through its card, returned to the list, selected a category, then restored all six entries through All guides |
| Local development and both local production revisions | `GET /api/guides` returned 200 with `{"guides":[],"connected":false,"indexable":false}` and `Cache-Control: no-store`. The page displayed the existing empty state. |
| Local detail and validation | The live slug `legal-document-ocr-seals-signatures` returned 404 locally for the API and document. A malformed category returned 400 on the local API. |

Direct loads use Nuxt server rendering. Following both header and footer links in Chrome also produced the expected client request. The redesign only changed breadcrumb prefetch timing on the two Guides pages.

The private runtime values `NUXT_SEO_BLOG_API_BASE_URL` and `NUXT_SEO_BLOG_API_KEY` were absent. [The connection helper](../server/utils/seoblog.ts#L98) returns null in that case. [The API handler](../server/api/guides/index.get.ts#L18) then exits before contacting the CMS, applying filters or mapping articles. [The development launcher](../scripts/dev-portal.mjs#L104) uses an empty dotenv file and inherits the launching process's environment.

The connected code path uses server-side Bearer authentication to read `/content/v1/posts` with a limit of 12 and optional category, tag and cursor, or to fetch a single slug. The initial list and article caches can reuse records for 30 seconds. This is a source review of the private connection. Only the public API was accessible. A real second page and private CMS authentication could not be exercised.

**Private CMS testing.** Exercising the authenticated CMS connection still requires both existing private settings at startup. The public development preview described above works without them.

## Frontend changes

The redesign used new tab IDs and broader destinations where the original site linked to specific workflow examples. The old targets still existed. Only link attributes and their validation changed.

| File | Restored behavior |
| --- | --- |
| `app/components/landing/LandingHomeHeader.vue` | PDF editing, automatic pagination and security now target `#pdf-engine`, `#automation` and `#local-processing`. |
| `app/components/landing/LandingWorkflow.vue` | Organise, paginate and export now target `#matter-workspace`, `#automation` and `#export`. The first step previously left the homepage and export stopped at the general resources section. |
| `app/components/landing/LandingHomeFooter.vue` | Restored `/#top`, `/#workflow`, `/#faq` and the document privacy target `#local-processing`. |
| `scripts/verify-build.mjs` | Checks the rendered link targets separately from interactive tab IDs, including the workflow order and footer paths. |
| `docs/integration-audit-2026-12-23.md` | Records the comparison, evidence and limitations. |

## Links and tracking

The comparison extracted 524 anchors from the original 12 public documents and 531 from each redesigned build. The 11 inner documents kept their link inventories. The repaired version passed 553 HTML checks, including 203 fragment references, 28 trial links to `/sign-up`, five feature-to-guide links and the expected canonicals. All 18 historical homepage anchor targets were reachable at three viewport sizes. All 23 supported aliases returned 301 and retained the tested campaign query. Eight signed-out account or staff redirects retained their return path. Three missing routes returned 404.

The footer URL remains `https://envsoft.io/?utm_source=casepacket&utm_medium=footer&utm_campaign=brand_attribution` on all 12 documents. The survey remains `https://forms.gle/oZ4ziNTZoQ3QWEoh6`. The support mailbox, Google opt-out URL, legal pages, Guides, sign-in and account portal destinations match. No other explicit campaign, affiliate or referral keys were found in the baseline public links. External hrefs were compared without submitting surveys or contacting recipients.

The redesigned homepage has fewer copies of some shortcuts, a Product menu and an interactive sample. Original deep links still resolve. The newer “Try the sample index” FAQ keeps its direct sample destination, while the original PDF pagination page remains linked in Resources and Features. Old layout-specific controls were not reintroduced. The standalone export intentionally excludes server-only guide links and contained 502 anchors.

The GTM identifier `GTM-WBGFKLRK` and trial event implementation match the baseline. Local instrumentation observed `start_trial_click`, the callback, 500 ms fallback and navigation to `/sign-up`. Automated tests covered production tag inclusion and private-page exclusion. Live vendor delivery, attribution reporting and conversions were not measured.

## API and journey coverage

The source inventory included all 38 Vue page files and 65 unchanged API handler files. These include 30 internal, 16 account, 8 desktop, 3 portal, 2 AI, 2 membership, 2 Guides, 1 Better Auth and 1 payment webhook handler. There are 36 GET files, 23 POST files and six dispatchers. Source comparison does not establish successful execution of every method.

- **Public routes.** Tested home, eight features covering bundles, pagination, OCR, indexing, document management, local AI, chronology and compression, three policies, Guides, sign-in, registration, password recovery, reset, verification and consent. Also checked an unavailable invitation and its 404 preview response. Sitemap, robots, Markdown and both LLM documents returned 200.
- **Authentication.** Chrome captured five form requests on both original and updated builds. Sign-in, personal and firm signup, password reset request and email OTP verification matched in method, endpoint, JSON content type, field names and applicable callback or redirect values. Firm registration included the optional mobile field. These POSTs were cancelled before transmission. Two real local sign-ins used disposable, preverified test users.
- **Customer and staff.** The isolated approved production build passed 25 page and role visits covering workspaces, security, overview, activity, usage, computers, billing, downloads, members, tickets, customer and firm details, staff analytics, GPU checks, AI models, domains and plans. The audit exercised ticket creation and replies, both cross-role denials, sign-out and session invalidation. The harness recorded 39 successful GETs, four successful POSTs and one 503. No existing database was used for test writes.
- **Installer limitation.** The isolated download route returned `503 release_token_missing`. The UI displayed the error. [The release helper](../server/utils/desktop-releases.ts#L34) requires release credentials. No installer or external payment was requested.
- **Early access.** Local development reported an enabled live preview. Invalid input stayed local. Chrome cancelled the outbound valid POST to `/.netlify/functions/early-access` after confirming the six request fields and tested the retry state. The unconfigured production build returned its trial fallback. The branch's earlier preview forwarding and Linux support differ from the baseline and remain untouched. No live registration, Sheets write, payment, real email, valid invitation acceptance or password replacement was attempted.
- **Other content.** The original implementation used local homepage copy and FAQs. No original webinar, testimonial feed, newsletter, booking form or public search API was found to reconnect. The demo, support email, survey and sample PDF remained available. Authenticated third-party services and all production permissions were not exhaustively exercised.

## Visual and build verification

All 15 pairs of full-page screenshots were pixel-identical. The captures covered home, the court bundle feature, the disconnected Guides listing, sign-in and signup at 1440 × 900, 768 × 1024 and 390 × 844 with reduced motion enabled. All 19 public and signed-out screens tested at those sizes had one H1 and no horizontal overflow, broken loaded images, hydration errors or unexpected network failures.

The motion toggle is intentionally hidden for reduced motion. An initial test waited for that hidden button. A corrected check verified both the hidden state and pause/resume with motion enabled at all three widths. Additional checks covered all 14 FAQs, keyboard navigation, tabs, sample pagination, PDF download, theme switching, conditional fields, video continuity and demo playback.

All 186 automated tests, type checking, production builds, static generation, build verification, formatting and Git whitespace checks passed. The project has no separate lint script. The build emitted Nuxt package metadata and bundler timing warnings. Existing deployment configuration was preserved. The static exporter generates build-specific CSP hashes, so run `npm run generate && npm run verify` together before using the standalone preview. Use the Nuxt server for Guides and accounts.

### Homepage Lighthouse lab results

Three runs per device and build, comparing the approved UI with the link repairs. Node 26.14.0, headless Chrome 155, Lighthouse 13.9.0, local production server, default simulated mobile and desktop settings. Mobile used a 412 × 823 viewport, 150 ms RTT and 4× CPU slowdown. Desktop used 1350 × 940, 40 ms RTT and 1× CPU. No live analytics traffic was included.

| Median metric | Mobile before → after | Desktop before → after |
| --- | ---: | ---: |
| Performance | 97 → 97 | 100 → 100 |
| Accessibility, best practices and SEO, each | 100 → 100 | 100 → 100 |
| FCP | 980 → 917 ms | 258 → 256 ms |
| LCP | 2,486 → 2,484 ms | 532 → 531 ms |
| Total blocking time | 102 → 119 ms | 0 → 0 ms |
| CLS | 0 → 0 | 0 → 0 |
| Requests | 21 → 21 | 21 → 21 |

Mobile performance ranged from 96–97 before and 93–97 after. The mobile blocking time increase warrants monitoring. The runs do not establish a change in real-user performance or INP.
