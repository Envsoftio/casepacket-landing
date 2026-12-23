# CasePacket homepage SEO, AEO and GEO audit

## Homepage content review · 22 December 2026

Compared the [live homepage](https://casepacket.legal/) with the local redesign at `139b109`. The live page describes court bundle preparation for advocates and law firms, then demonstrates the workflow with a fictional matter. The redesign presents the same product through a shorter tour, practice examples, a video and a downloadable bundle. The search themes below come from that comparison and the product guides. They carry no search volume or ranking estimates.

| Reader intent | Valuable live content | Treatment in the redesign |
| --- | --- | --- |
| Evaluate court bundle software for advocates and law firms | Desktop preparation, searchable scans and document privacy | Restored “Court Bundle Preparation Software for Advocates & Law Firms” as the single H1. The introduction describes pagination, the linked index and bookmarks, then links to local AI review on supported devices. |
| Make a court bundle from PDFs and scanned annexures | Organising a matter, preserving originals, OCR and review before filing | The five steps explain preparation and checks. The FAQs cover English and Hindi OCR, paper books and local conversion of DOCX and PPTX files in a protected workspace. |
| Renumber a bundle after adding a late annexure | Automatic PDF pagination, index destinations, bookmarks and volumes | The FAQ links to the interactive index. Adding two pages to the affidavit moves the agreement from page 43 to page 45. The law firm example explains volume targets and spreadsheet references. |
| Review evidence and prepare a List of Dates | Local AI, source pages and legal chronology | Separate answers explain optional model setup and how to record events by hand with supporting page references. |
| Reduce a PDF for filing | File size, legibility and separate submission through the court | A new answer explains checking stamps, signatures and small print after compression. The homepage links to all eight feature guides within the main content. |
| Decide when to start the trial | Eligibility, desktop activation and no payment details | When the mailing list is unavailable, the closing section explains the seven-day trial. The enabled form distinguishes joining the list from activation. The unsupported free-month claim was removed. |

The revised description covers local processing and the trial. The canonical URL, social image, public routes and four linked JSON-LD entities are unchanged. The SoftwareApplication now identifies its category more precisely and names the audience shown on the page. All 11 original FAQ topics remain, with three additions. The answers also appear in the generated Markdown and full text overview.

### Local validation

- Node 26.14.0 and Nuxt 4.7.0 passed type checking, 186 automated tests and the production server build. Nuxt reported the existing Vue package metadata warning (`NUXT_B7028`). The built server returned 200 for all 12 public page entries, 301 for 23 aliases with query parameters intact and 404 for three missing paths. Every linked destination and section fragment from the live homepage was accounted for in the server build.
- The normal static export passed `npm run generate && npm run verify` and the same 12 canonical, 23 redirect and three missing URL checks. Initial compressed JavaScript was 165,346 bytes and CSS was 24,210 bytes, both within the configured budgets. A deploy-preview export with a test early-access configuration passed verification, included noindex markup and generated an empty sitemap. The form tests intercepted submissions locally.
- Headless Chrome 155 on Linux at device scale factor 1 covered 320 × 640, 390 × 844, 768 × 1024, 901 × 700, 1024 × 768, 1061 × 760, 1280 × 800 and 1440 × 900. The full hero heading fit on three lines at 20 widths from 320 to 1920 pixels without horizontal scrolling. Short phone screens use a shallower photo crop to keep the trial button in view. Keyboard navigation, the tour, practice tabs, sample index and PDF, demo playback, motion preferences and all 14 FAQ disclosures passed. The initial HTML includes the questions and answers without JavaScript.

After release, check the deployed canonical and links, then compare Search Console queries, click-through rates and trial starts over comparable periods. These local checks cannot establish indexing, search traffic, conversions or field Core Web Vitals.

## Previous audit · 18 December 2026

The baseline for this pass is the uncommitted redesign and its verified static export at the start of the review. The requested metadata and most of the discovery work were already present. The earlier review at the end of this file uses a different baseline. All measurements here are local. No commit, push or deployment was made.

**Release blocker for a reproducible build.** Node 26.14.0 matches `.nvmrc`. The installed Nuxt 4.7.0 passed validation. The pre-existing lockfile selects Nuxt 4.5.2, which produced five type errors in an isolated copy using dependencies matching that lockfile. They involve fetch add-ons in `useDashboardFetch.ts`, the raw fetch response in `ai-gpu-checks.vue` and the prerender option in `nuxt.config.ts`. Package files and account code were preserved. Reconcile the Nuxt version before a clean CI install.

### Metadata and content

| Check | Before this pass | After this pass |
| --- | --- | --- |
| Title | Court Bundle Software for Advocates & Law Firms &#124; CasePacket | Same, once in the head |
| Description | Turn PDFs and scans into searchable court bundles with page numbers, linked indexes and bookmarks. Try CasePacket free for 7 days on Windows or macOS. | Same, once in the head |
| Canonical, language and robots | `https://casepacket.legal/`, `en-IN`, `index, follow, max-image-preview:large` | Same in the production build. Preview output uses `noindex, nofollow`. |
| Social previews | Open Graph website, `en_IN` and X `summary_large_image` | Same title, description and absolute [branded JPEG](https://casepacket.legal/og/casepacket-social.jpg). Chrome decoded it at 1200 × 630. Its alt text identifies CasePacket, the bundle workflow and both desktop platforms. |
| FAQ | 11 questions. The change-of-pages answer linked to a general guide. The encryption answer made a broad compatibility claim. | 11 questions. The page-change link opens the sample. Answers clarify OCR checks, local AI errors, filing, account connectivity, desktop sign-in and export encryption. Removed the unverified backup compatibility statement. |
| Text discovery | 1,683-byte directory and 7,878-byte overview | 1,983-byte directory and 8,603-byte overview. Both identify the publisher and distinguish three examples. The overview includes the trial start conditions and all visible FAQ answers. |
| Loading and video | The image preload followed the inlined entry CSS. Nuxt returned a whole MP4 for range requests, preventing Chrome from seeking. | The hero preload precedes that CSS. The tour reserves space before hydration so later images stay lazy. The Node server and static preview support byte ranges for the unchanged video. |

The single H1 remains “From case files to court bundles.” All six feature pages and three policies retain distinct metadata, canonical URLs and secondary breadcrumbs. Each section has a heading. Homepage links lead to all six feature guides and the worked example. The pagination FAQ now takes readers directly to the fictional index. Adding two pages to the affidavit moves the agreement from page 43 to 45 and the total from 196 to 198 pages. The worked guide has six pages. The separate downloadable PDF has five.

CasePacket processes documents on the user's computer. Account services and support need an internet connection. The seven-day trial starts on first opening the desktop app and signing in to a workspace, with no payment details required. Optional AI needs compatible hardware and a model. Users check its suggestions against the cited pages, review the exported PDF or volumes and handle filing.

### Structured data and discovery

- The single JSON-LD graph retains `#website`, `#webpage`, `#software` and `#publisher`. Verified the WebSite, WebPage, SoftwareApplication, Organization and linked ImageObject against the rendered output and shared facts. Envsoft Solutions LLP, Windows, macOS and the 11 capabilities are consistent. The fictional editing example stays out of the feature list.
- Kept FAQs in native HTML and Markdown. [Google retired FAQ rich results](https://developers.google.com/search/updates). The demo is supplementary and there is no verified first publication date for [VideoObject](https://developers.google.com/search/docs/appearance/structured-data/video). Neither type was added. The seven-day trial does not establish a permanent price. Without a verified offer and a rating or review, the app falls short of [Google's software rich-result requirements](https://developers.google.com/search/docs/appearance/structured-data/software-app).
- The homepage has one Markdown alternate and HTTP links to `/index.md` and `/llms.txt`. The directory keeps `X-Robots-Tag: noindex, follow`. Both `/index.md` and `/llms-full.txt` have HTTP canonical links to the homepage and identical base content. The server adds eligible guides at runtime. A synthetic CMS test checked local, excluded, invalid and foreign entries without altering the base Markdown. No static LLM files were added under `public/`.
- The robots file, base sitemap and explicit aliases stayed byte-identical. The sitemap has ten public URLs. No account, staff, API or utility pages were added. The wildcard and OAI-SearchBot rules stayed intact. [OpenAI distinguishes search and training controls](https://developers.openai.com/api/docs/bots). Local HTTP checks used OAI-SearchBot, ChatGPT-User, Googlebot, Bingbot and PerplexityBot identifiers. Actual crawler access through the CDN remains unverified. [Google's guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) explains why the public HTML remains essential even with these text formats.

### Validation

- `npm run content`, `npm run typecheck`, `npm test` (158 passed, zero skipped), `npm run build` and `npm run generate && npm run verify` passed on the installed dependencies. The production Netlify preset and deploy-preview export were built locally. Heading, analytics, CSP, discovery and budget checks passed. The preview disallows crawling and has zero sitemap entries. Tests cover branch and staging settings.
- Both local servers returned ten canonical 200s, 19 supported 301s preserving query strings and three real 404s. The two external homepage destinations resolved to HTTP 200. Signed-out portal access redirected to sign-in. Private route samples retained noindex.
- Chrome at 1440 × 900 and 390 × 844 tested all FAQ answers and links with JavaScript enabled and disabled. All eight tab panels remained readable without scripting. The review covered 168 direct fragment loads, 24 feature round trips, four worked-example visits, keyboard and touch navigation, reduced motion, reverse scrolling, resizing and 20 layout widths. Desktop and mobile screenshots of the hero, product, workflow, practice and resources matched the baseline byte for byte.
- Both demo buttons, all 41 English cues, seeking, resume, fullscreen, focus return, fallback and PDF downloads were exercised. No MP4 loaded on initial navigation. The sign-up links, trial event callback, sign-in and disabled early-access handler were tested locally. No real account, email, payment, analytics event or form submission was sent externally.

### Desktop and mobile performance

These are the medians of three cold Lighthouse 13.9.0 runs per device and version, using headless Chrome 155 on Linux. Both runs used the local static export without production analytics. Desktop used 1350 × 940, 40 ms simulated round-trip latency, 10,240 Kbps and 1× CPU. Mobile used 412 × 823, 150 ms, 1,638.4 Kbps and 4× CPU slowdown.

| Metric | Desktop before | Desktop after | Mobile before | Mobile after |
| --- | ---: | ---: | ---: | ---: |
| Performance, out of 100 | 100 | 100 | 96 | 98 |
| SEO, accessibility and best practices, each out of 100 | 100 | 100 | 100 | 100 |
| First contentful paint | 245 ms | 245 ms | 954 ms | 913 ms |
| Largest contentful paint (LCP) | 624 ms | 525 ms | 2,780 ms | 2,338 ms |
| Total blocking time | 0 ms | 0 ms | 19 ms | 9 ms |
| Cumulative layout shift | 0 | 0 | 0 | 0 |
| Speed Index | 389 ms | 316 ms | 1,118 ms | 986 ms |
| Initial transfer | 577,760 B | 356,389 B | 511,272 B | 356,389 B |

Initial transfer fell 38.3% on desktop and 30.3% on mobile. Only the hero photograph loaded from `/home/` during the updated runs. Previously the browser also requested the demo poster and advocate photograph, plus the sample index on desktop. Mobile LCP ranged from 2,706 to 2,853 ms before the changes and from 2,329 to 2,408 ms afterward.

Initial gzipped JavaScript grew from 108,909 to 109,020 bytes and CSS from 23,787 to 23,814 bytes. The respective budgets are 180 KiB and 24 KiB. All gzipped CSS reached 43,819 bytes against 48 KiB. Fonts stayed at 167,100 bytes against 180 KiB. Watch the initial CSS budget on future edits.

Local results do not measure field INP or establish a [Core Web Vitals](https://web.dev/articles/vitals) pass. The 12 raw Lighthouse reports, screenshots, metrics and check logs are in the ignored local directory `.seo-check/homepage-seo-review/`.

### Files changed during this pass

| Files | Purpose |
| --- | --- |
| `content/site.json`, `content/feature-copy.json`, `scripts/generate-content.mjs` | FAQ accuracy, sample destinations, publisher and text exports |
| `app/components/landing/LandingHero.vue`, `LandingFeatures.vue`, `app/assets/css/home.css` | Earlier preload, static example highlighting and space for the tour |
| `server/plugins/demo-video.ts`, `nuxt.config.ts`, `scripts/static-response.mjs`, `scripts/serve-static.mjs` | Reuse single-range handling on the buffered Nuxt demo response and streaming static preview |
| `tests/seo.test.mjs`, `tests/static-response.test.mjs`, `scripts/verify-build.mjs` | FAQ facts, discovery, headers, aliases, images, legacy fragments and video ranges |
| `README.md`, `SEO_KEYWORD_STRATEGY.md`, `docs/homepage-seo-audit.md` | Trial and hosting guidance, intent mapping and audit |
| `deploy/headers.json`, ignored `public/index.md` and `dist/` | Regenerated export, discovery resources and matching CSP hashes |

### Release follow-up

1. Align the dependency lock with the tested Nuxt version, then rerun a clean install and checks. Investigate the nonfatal NUXT_B7028 warning about Vue package metadata. The local Nuxt server passed smoke tests. Have the policy owner review the “early access” wording in the Terms against current trial availability. The legal text was preserved.
2. After an approved release, verify canonical hosting, redirects, 404s, headers, guide publication, crawler access and byte-range delivery through the real CDN. The Nuxt Node fallback reads the full MP4 before returning a requested range, so prefer CDN delivery. Check social previews and inspect the deployed URL in Search Console and structured-data validators. Confirm trial tracking and sign-up in the intended environment.
3. Review field LCP, INP and CLS at the 75th percentile by device, alongside search queries and conversions. Local checks cannot establish real-user performance, indexing, rankings or AI citations.

---

<details>
<summary>Earlier V6 audit, retained for its original baseline and measurements</summary>

18 December 2026 · Local verification of the V6 homepage

The baseline was the uncommitted V6 site in this workspace. The updated site retains the approved H1 “From case files to court bundles.”, photographs, motion, interactive tour, sample PDF, video, captions, public routes and conversion flow. The checks below cover generated output and local servers. No changes were committed, pushed or deployed.

**Release dependency.** Checks passed on Node 26.14.0 with Nuxt 4.7.0. The existing, locally edited lockfile selects Nuxt 4.5.2. An isolated check with that version failed in existing dashboard and prerender code. Resolve the version discrepancy before relying on a clean install in CI. The package files were preserved.

## Before and after

| Area | V6 baseline | Updated homepage |
| --- | --- | --- |
| Title | CasePacket &#124; Court Bundle Software for Advocates & Law Firms | Court Bundle Software for Advocates & Law Firms &#124; CasePacket |
| Description | Build court bundle PDFs with page numbers, linked indexes and bookmarks. CasePacket makes scans searchable and keeps case files on your computer. | Turn PDFs and scans into searchable court bundles with page numbers, linked indexes and bookmarks. Try CasePacket free for 7 days on Windows or macOS. |
| Canonical and language | `https://casepacket.legal/` and `en-IN` | Same, with checks for uniqueness, correct host and locale |
| Robots | `index, follow, max-image-preview:large` | Same production directive. Preview builds remain excluded. |
| Open Graph and X | Branded JPEG and large card with the previous title and description | Updated copy and alt text, explicit JPEG type, same URL, dimensions and large card |
| FAQs | 11 answers. Trial timing and late-document example lacked detail. | 11 distinct answers. The first app launch, account connection, filing responsibility, optional AI checks and page changes are explicit. |
| Tab content without JavaScript | Eight panels in the source, two readable | All eight panels and their ordinary links are readable. Inactive example controls remain disabled until hydration. |
| Discovery directory | 3,099 bytes, including an account link | 1,683 bytes with descriptive absolute links to public pages, answers, examples and text formats |
| Detailed overview | 9,132 bytes with account links and older feature descriptions | 7,878 bytes with current workflows, qualifications and the complete visible FAQ. No account links. |
| Schema | Four linked entities, broad capability descriptions | Same entity IDs, explicit page publisher, complete image reference, revised application description and 11 verified capabilities |

The Open Graph and X image is the existing [CasePacket social card](https://casepacket.legal/og/casepacket-social.jpg). Local Chrome decoded the JPEG at **1200 × 630**. The updated alt text reads “CasePacket court bundle software for advocates. Organise, index and export case papers on Windows and macOS.” Open Graph uses `en_IN` and the X card uses `summary_large_image`. The canonical, title and description occur once in HTML and remain correct after navigating to a feature page and back.

## Content and structured data

- The homepage addresses advocates, chambers and law firms. The six feature pages retain their own titles, descriptions and trailing-slash URLs for assembly, pagination, OCR, indexing and bookmarks, document management and local AI review. The homepage links to all six and to the [worked court bundle example](https://casepacket.legal/court-bundle-software/#worked-example).
- The FAQ explains how to order PDFs and scanned annexures, run OCR, check recognised text, rebuild references, navigate a linked index and bookmarks, and export one PDF or indexed volumes. Adding two pages to the fictional affidavit moves the agreement from page 43 to 45 and increases the total from 196 to 198. The downloadable five-page PDF is a separate example.
- Case documents are processed locally. Account services and support need an internet connection. Optional local AI requires a compatible model on supported hardware. The user checks suggestions against the cited pages, reviews the final bundle and files it separately. The free seven-day trial starts on first opening the desktop app and requires no payment details.
- The JSON-LD graph connects WebSite, WebPage, SoftwareApplication and Organization. Envsoft Solutions LLP is the publisher. Windows and macOS, the description, the social ImageObject and the capability list match the shared facts. The fictional agreement example is excluded from the software feature list. Secondary pages retain BreadcrumbList.
- **FAQPage** was omitted. The questions and answers are available in native HTML and Markdown. [Google retired FAQ rich results](https://developers.google.com/search/updates). **VideoObject** was omitted because the on-demand demo is supplementary and its original publication date could not be verified. [Google requires an upload date](https://developers.google.com/search/docs/appearance/structured-data/video). The application entity carries no fabricated price, ratings or reviews, so [Google’s software rich-result requirements](https://developers.google.com/search/docs/appearance/structured-data/software-app) are unmet. The seven-day trial is time-limited.
- The generator produces a concise directory and one detailed overview. Google [describes the limited role of llms.txt](https://developers.google.com/search/updates). These formats provide consistent text for readers and systems that use them. Local validation establishes no search ranking, indexing outcome or AI citation.

## Discovery and HTTP checks

| Destination | Verified behavior |
| --- | --- |
| `/` | One absolute HTML Markdown alternate plus HTTP links to `/index.md` as alternate and `/llms.txt` as describedby |
| `/llms.txt` | Plain text, `X-Robots-Tag: noindex, follow`. Public homepage, workflow, worked example, FAQ, six features, policies and both complete text formats |
| `/index.md` | Generated Markdown with an HTTP canonical to `https://casepacket.legal/` |
| `/llms-full.txt` | Plain text with the same canonical. Matches the Markdown base, with eligible published guides appended at runtime |
| `/robots.txt` and `/sitemap.xml` | Byte-identical to the indexable V6 baseline. Ten public URLs in the base sitemap. No account, staff, API or utility listings |
| Private routes | Sign-up and sign-in return 200 with noindex. Signed-out portal access redirects to sign-in. Staff, account and API samples retain noindex. |

Nuxt and the static server each returned **10 canonical 200s, 19 supported 301s with query strings preserved, and three real 404s**. Missing HTML documents carried noindex. Nuxt also returns a plain JSON 404 for generic requests. The visible trial CTA still opens `/sign-up`. Static output alone cannot serve authentication.

The deploy-preview export disallowed all crawling, served noindex and contained zero sitemap URLs. Tests also cover branch and staging configuration. Local requests with OAI-SearchBot, Googlebot, Bingbot, PerplexityBot and ChatGPT-User identifiers reached public resources. These checks exercised server responses and robots rules. Access from the crawlers’ own networks still needs verification after deployment. The existing OAI-SearchBot group and wildcard restrictions are unchanged. [OpenAI documents separate search and training controls](https://developers.openai.com/api/docs/bots). No additional training permission was granted.

The server build kept the three dynamic discovery routes. A local synthetic CMS test confirmed that eligible guide URLs were appended, excluded and foreign entries stayed out of the LLM responses, and the base Markdown stayed unchanged. No duplicate static LLM files were added to `public/`.

## Local performance

Median of three cold Lighthouse 13.9.0 runs per device and build, using headless Chrome 155 on Linux against the loopback static export. Both builds used the same simulated throttling profiles and excluded production analytics traffic. The separate production-context build verified analytics placement. Desktop used 1350 × 940, 40 ms RTT, 10,240 Kbps and 1× CPU. Mobile used 412 × 823, 150 ms RTT, 1,638.4 Kbps and 4× CPU slowdown.

| Metric | Desktop before | Desktop after | Mobile before | Mobile after |
| --- | ---: | ---: | ---: | ---: |
| Performance / 100 | 100 | 100 | 95 | 96 |
| SEO / 100 | 100 | 100 | 100 | 100 |
| Accessibility / 100 | 100 | 100 | 100 | 100 |
| Best Practices / 100 | 100 | 100 | 100 | 100 |
| First Contentful Paint | 248 ms | 244 ms | 963 ms | 954 ms |
| Largest Contentful Paint | 648 ms | 605 ms | 2,931 ms | 2,779 ms |
| Total Blocking Time | 0 ms | 0 ms | 87 ms | 0 ms |
| Cumulative Layout Shift | 0 | 0 | 0 | 0 |
| Page transfer | 624,396 B | 577,760 B | 557,908 B | 511,272 B |

The hero photograph now has a high-priority preload and loaded once. Existing SVG wordmarks replaced the PNG renditions in the homepage header and footer. Below-the-fold images keep their dimensions and lazy loading. Editorial images have descriptive alt text. Decorative previews within already labelled controls use empty alt text. No MP4 was requested on initial load.

The homepage stayed within all existing budgets. Initial JavaScript grew from 108,609 to 108,909 gzip bytes against 180 KiB. Initial CSS grew from 23,502 to 23,787 gzip bytes against 24 KiB. All CSS totalled 43,792 gzip bytes against 48 KiB. The landing font inventory remained 167,100 bytes against 180 KiB.

**Mobile loading remains worth monitoring.** Median simulated mobile LCP exceeded the [2.5-second good-experience threshold](https://web.dev/articles/vitals). These small samples are lab observations. Total Blocking Time does not measure field INP. Use real-user data at the 75th percentile after release to assess LCP, INP and CLS. If field LCP is slow, test responsive encodings of the approved photograph and compare mobile rendering before release.

## Validation and files

- `npm run content`, `npm run typecheck`, `npm test` (156 passed, zero skipped), `npm run build`, and `npm run generate && npm run verify` passed on the installed Nuxt 4.7.0. Heading, analytics, CSP, discovery, link, schema and size checks passed. The production Netlify preset was also built locally with analytics enabled. Prettier checks for changed source files and `git diff --check` passed.
- In Chrome at 1440 × 900 and 390 × 844 with scripting both enabled and disabled, 168 fresh fragment loads, 24 feature-page round trips, four worked-example visits and all FAQ checks passed. Practice-panel deep links now select the correct tab. All eight panels and the sample document labels were available in the accessibility tree with scripting disabled.
- The tour passed six viewport tests, including reverse scrolling, keyboard navigation, resize and focus restoration. Twenty breakpoint checks passed from 320 to 1920 pixels. The screenshot comparisons showed changes confined to wordmark rendering and FAQ copy. The two video triggers, 41 English cues, seeking, resume, fullscreen, close, focus return, fallback and PDF downloads passed. The existing external survey and publisher links resolved successfully.
- Sign-up links, the trial analytics callback, account navigation and disabled early-access response passed locally. No live signup, email, payment or spreadsheet submission was made. Analytics checks validated scoping and local events. No production collection was measured.

| Files | Change |
| --- | --- |
| `content/site.json`, `app/composables/useSiteSeo.ts`, `app/pages/index.vue` | Metadata, image information, FAQs, capabilities and linked schema |
| `app/components/landing/LandingHero.vue`, `LandingHomeHeader.vue`, `LandingHomeFooter.vue` | Hero priority and the existing vector wordmarks |
| `app/assets/css/home.css`, `app/composables/useHomeNavigation.ts`, `LandingFeatures.vue`, `LandingPractice.vue`, `LandingSampleIndex.vue` | Scripting-disabled layout, enabled state and direct panel navigation |
| `scripts/generate-content.mjs`, `scripts/verify-build.mjs`, `tests/seo.test.mjs` | Shared discovery generators, build checks and regression coverage |
| `README.md`, `SEO_KEYWORD_STRATEGY.md`, `docs/homepage-seo-audit.md` | Current trial workflow, content maintenance and audit |
| `deploy/headers.json`, generated `public/index.md` and static export | Regenerated CSP hashes and discovery output. The Markdown file and export are ignored by Git. |

Local measurements, screenshots and check logs are in `.seo-check/homepage-seo/` in this workspace. Backend, authentication, analytics implementation, crawler policy and package manifests were left intact.

## Release follow-up

1. Reconcile the existing lockfile with the intended Nuxt version, then repeat a clean install and the validation commands. Nuxt 4.5.2 produced five type errors in `useDashboardFetch.ts`, `ai-gpu-checks.vue` and `nuxt.config.ts`. Nuxt 4.7.0 also warned about Vue package metadata in the server bundle (NUXT_B7028). The local server and build checks passed on that version.
2. After an approved deployment, check the canonical host, redirects, response headers, robots, sitemap, actual published guides, social preview caches and crawler access through the CDN. Inspect the deployed homepage with Search Console and the structured-data validators. Verify trial event delivery and the sign-up flow in the intended environment.
3. Monitor real-user performance and search queries separately from local testing. Revisit video markup if there is a verified publication date and a suitable watch page.

</details>
