# CasePacket UI redesign final verification

## Final polish

All six feature pages have a closing headline and supporting line above the
trial link. Their hero cards summarize three facts from each page's existing
copy. The worked example, its table and the example links are intact. The staff
overview now displays `Overview` as its page heading.

Homepage initial CSS is **23,069 bytes gzip**, leaving **1,507 bytes** below
the 24,576-byte limit. Typecheck, static generation, all 129 tests (including 11
heading-outline checks), the build verifier and the production build passed.
The disposable loopback portal passed all 19 verification groups. The feature
page and staff overview were captured in both themes at 375 and 1440 px.
[Final captures](final/)

The single mobile font attempt used a 9,564-byte Latin Plus Jakarta Sans subset
at weight 800 for the marketing H1s. Body text kept its local font. Lighthouse
12.8.2 used the same simulated mobile profile as the follow-up audit.

| Candidate route | LCP | CLS |
| --- | ---: | ---: |
| Homepage, run 1 | 2.57 s | 0.011 |
| Homepage, run 2 | 2.33 s | 0.011 |
| Homepage, run 3 | 2.55 s | 0.011 |
| Court bundle feature | 2.25 s | 0 |

Two homepage runs missed 2.50 s, so mobile marketing retains its
metric-adjusted local font. The candidate also met the CSS and font budgets.

Each of these branches had zero commits outside `origin/main` after fetching
with prune. All seven remote branches and their three existing local
counterparts were deleted.

| Deleted branch | Last commit |
| --- | --- |
| `Ai_feature` | `ef821b660fe2a434969d6c02ba3ffe98e0770e93` |
| `backend` | `dd35a88c417b820d0587f1cbd935bdd43b54a3d1` |
| `docs/casepacket-repository-setup` | `31a9ae392c779d6db208a67818744ff99797420e` |
| `docs/production-ui-verification` | `f995f994b35e067bcd8aed6e229abce4e88b26d8` |
| `release/regular-desktop-builds` | `4a57570b370e97ee978c66f416087877b51355d1` |
| `ui-redesign` | `be99fe6ece31563021d33a4db57cf0fdde6c2cf5` |
| `ui-followup` | `27abe699fb5b955fe42d5b7b82f8b56ae28f9e14` |

Netlify published `97277e7` from `main` on 9 December 2026 at 15:34:30 UTC.
The homepage, all six feature pages, sign-in and sign-up returned HTTP 200.
Each page showed one visible main heading and its expected trial or account
action. The browser reported zero console or page errors. The check used GET
navigation without signing in or submitting forms.
[Netlify production deploy](https://app.netlify.com/projects/casepacket/deploys/6b1974dda0b2d1768047a5bc)

## Production deployment and verification

Netlify published merge commit `f4da5b6` from `main` to production on
9 December 2026 at 10:20:34 UTC. [Netlify deploy](https://app.netlify.com/projects/casepacket/deploys/6b192b4a9c7c6fdfe642406d)

All eight read-only smoke checks passed on `casepacket.legal`. The homepage and
all six feature pages returned HTTP 200, rendered a visible main heading and
trial link, and exposed the expected canonical URL. Sign-in returned HTTP 200
and displayed the email and password fields, sign-in button and password-reset
link. The page retained its `noindex` directive. The browser reported no console
errors or failed same-origin requests. The run used page navigation only.

All seven public routes met the 2.5 s LCP target in Lighthouse 12.8.2 with the
same simulated mobile throttling used for the loopback audit. The homepage row
lists all three runs in order. All observed production Lighthouse requests
used GET.

| Production route | Mobile LCP |
| --- | ---: |
| `/` | 2.08 s, 1.16 s, 1.58 s |
| `/court-bundle-software/` | 1.04 s |
| `/pdf-pagination-software/` | 1.04 s |
| `/legal-document-ocr/` | 1.03 s |
| `/pdf-indexing-bookmarks/` | 1.03 s |
| `/legal-document-management/` | 1.01 s |
| `/local-ai-legal-document-review/` | 1.04 s |

## Follow-up verification

The portal verifier passed all 19 groups on `127.0.0.1:3012` using the guarded
disposable SQLite file, synthetic users, local mail previews and mock installers.
It exercised public and invited sign-up, six-digit email confirmation, resend
cooldown and failures, password recovery, customer and staff access, ownership
transfer, support, desktop OAuth and four installer variants. Captured runtime logs
passed the request-ID and redaction assertions. Portal captures are under
`/private/tmp/casepacket-portal-92e04f52`.

The homepage and all six feature pages met the mobile LCP target in the final
loopback run. The table uses the same Lighthouse 12.8.2 simulated mobile profile
as the Stage 9 audit. All runs scored 100 for accessibility, best practices and
SEO, with 0 ms TBT. Homepage CLS was 0.011 and feature-page CLS was 0.

| Route | Mobile LCP | Performance |
| --- | ---: | ---: |
| `/` | 2.41 s, 2.25 s, 2.25 s | 97 in all three runs |
| `/court-bundle-software/` | 2.18 s | 98 |
| `/pdf-pagination-software/` | 2.10 s | 99 |
| `/legal-document-ocr/` | 2.10 s | 99 |
| `/pdf-indexing-bookmarks/` | 1.95 s | 99 |
| `/legal-document-management/` | 2.10 s | 99 |
| `/local-ai-legal-document-review/` | 2.10 s | 99 |

Mobile marketing pages use a metric-adjusted local font and show hero copy
without an entrance delay. Desktop keeps Plus Jakarta Sans and hero motion. The
static feature pages inline their compiled CSS. The homepage links its route
stylesheet so hydration can reuse it. The marketing motion bootstrap is deferred,
and homepage sign-up and sign-in links fetch their destination on demand.

The build verifier passed all asset budgets and validated the generated CSP.
Initial JS and CSS were 154,145 and 24,463 bytes gzip on the homepage and
106,646 and 21,731 bytes gzip per feature page. Total CSS was 37,926 bytes gzip
and counted fonts were 119,596 bytes. Metadata, canonicals, robots directives,
JSON-LD and main-page text matched the Stage 9 output across all ten public routes.
Typecheck, all 128 Node tests, the production build, static generation, all 11
heading-outline tests and the browser keyboard pass succeeded. The public browser
recheck covered disabled JavaScript, reduced motion and light and dark layouts.
Homepage captures are under
`/private/tmp/casepacket-portal.2V05hT/final-fixes-public-motion`.

## Stage 9 audit

The Stage 9 audit used the Stage 8 application revision `64b219b`, the static preview on
`127.0.0.1:3032` and the disposable portal on `127.0.0.1:3012`. Every data-writing
run printed and validated the `file:` database URL. The portal ran with an empty dotenv
file, SMTP unset, synthetic accounts and the existing mock installer release.

## Results and exceptions

- Typecheck, production build, static generation, all 128 Node tests, all 11 generated
  heading-outline checks, the build verifier, and the keyboard pass succeeded.
- Titles, descriptions, canonicals, robots directives, Open Graph, Twitter metadata
  and JSON-LD match the baseline on all ten public routes. The build verifier checked
  assets, anchors, sitemap, structured data, visible FAQ answers and generated CSP.
- The tracked portal verifier timed out in `person()` at line 175 waiting for
  `**/verify-email?**`. It skips the required account type and still expects the
  former query-string verification flow and resend-link control. The focused replays
  passed current code verification, password recovery, desktop consent, staff and
  customer workflows, and a synthetic staff licence grant, revision and revocation.
- The homepage missed the 2.5s LCP target in both final runs. The court bundle feature
  measured 2.93s on the first run and 2.25s on repeat. Both runs met the score, CLS
  and TBT targets. The homepage baseline also missed LCP, at 2.98s.
- The static-host 404 relies on client rendering. The server-rendered recovery page
  and standalone maintenance page were verified with JavaScript disabled in Stage 8.
- The follow-up above records the repaired end-to-end verifier and the repeated
  mobile LCP measurements.

## Asset budgets

Figures are bytes. The verifier limits are 180 KiB gzip for initial JavaScript,
24 KiB gzip for initial CSS, 48 KiB gzip for total CSS and 180 KiB for fonts.

| Public route | Initial JS gzip before | Initial JS gzip after | Initial CSS gzip before | Initial CSS gzip after |
| --- | ---: | ---: | ---: | ---: |
| `/` | 155,623 | 154,026 | 18,432 | 24,376 |
| `/privacy/` | 102,761 | 106,167 | 18,905 | 21,540 |
| `/terms/` | 101,308 | 104,730 | 18,905 | 21,540 |
| `/refund-policy/` | 99,406 | 102,656 | 18,905 | 21,540 |
| `/court-bundle-software/` | 102,505 | 106,541 | 18,432 | 21,569 |
| `/pdf-pagination-software/` | 102,505 | 106,541 | 18,432 | 21,569 |
| `/legal-document-ocr/` | 102,505 | 106,541 | 18,432 | 21,569 |
| `/pdf-indexing-bookmarks/` | 102,505 | 106,541 | 18,432 | 21,569 |
| `/legal-document-management/` | 102,505 | 106,541 | 18,432 | 21,569 |
| `/local-ai-legal-document-review/` | 102,505 | 106,541 | 18,432 | 21,569 |

| Build-wide metric | Before | After |
| --- | ---: | ---: |
| All-route JavaScript gzip | 298,961 | 314,553 |
| All CSS gzip | 29,245 | 37,836 |
| Fonts counted by the verifier | 119,596 | 119,596 |
| Homepage inlined entry CSS gzip | 18,432 | 20,241 |
| Homepage inlined entry CSS raw | 87,767 | 96,526 |
| All shipped font files | 1,406,912 | 146,944 |

The motion JavaScript estimate is **4,355 bytes gzip**, including the standalone
bootstrap, shared composable, demo animation helper, route middleware, theme
toggle and the identified component hooks, plus Nuxt’s native transition plugin.
The shared files alone measured 2,618 bytes gzip. This estimate minifies the JavaScript
pieces with esbuild and compresses their concatenation. The production route budgets
above are measured from the actual build and include its full code.

## Mobile Lighthouse

Lab results from Lighthouse 12.8.2, simulated mobile throttling and the loopback
static preview. Score targets are 90 performance and 100 in the other categories.
Timing targets are LCP at most 2.5s, CLS at most 0.05 and TBT at most 200ms.

| Page and run | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Homepage, Baseline | 92 | 96 | 100 | 100 | 2.98s | 0.000 | 1.5ms |
| Homepage, Final | 92 | 100 | 100 | 100 | 2.97s | 0.011 | 2ms |
| Homepage, Final repeat | 92 | 100 | 100 | 100 | 2.93s | 0.011 | 0ms |
| Court bundle feature, Baseline | 99 | 100 | 100 | 100 | 2.10s | 0.000 | 0ms |
| Court bundle feature, Final | 94 | 100 | 100 | 100 | 2.93s | 0.000 | 0ms |
| Court bundle feature, Final repeat | 98 | 100 | 100 | 100 | 2.25s | 0.000 | 0ms |

## Captures and underlines

The [after folder](after/) covers the required 26 routes at all four widths in both
themes, for 208 screenshots. It also includes Stage 8 error and maintenance
screens and the extra 1024px homepage captures. The final pass audited the 208
required views with no page overflow or runtime, hydration or CSP errors.
Every persistent underline belonged to a prose link.

Each pair below is 375px / 1440px. The final audit also checked the intermediate
768px and 1280px widths.

| Route | Light before | Light after | Dark before | Dark after |
| --- | ---: | ---: | ---: | ---: |
| home | 17 / 18 | 1 / 1 | 17 / 18 | 1 / 1 |
| court-bundle-software | 7 / 7 | 0 / 0 | 7 / 7 | 0 / 0 |
| pdf-pagination-software | 5 / 5 | 0 / 0 | 5 / 5 | 0 / 0 |
| legal-document-ocr | 5 / 5 | 0 / 0 | 5 / 5 | 0 / 0 |
| pdf-indexing-bookmarks | 5 / 5 | 0 / 0 | 5 / 5 | 0 / 0 |
| legal-document-management | 6 / 6 | 0 / 0 | 6 / 6 | 0 / 0 |
| local-ai-legal-document-review | 5 / 5 | 0 / 0 | 5 / 5 | 0 / 0 |
| privacy | 4 / 4 | 3 / 3 | 4 / 4 | 3 / 3 |
| terms | 6 / 6 | 5 / 5 | 6 / 6 | 5 / 5 |
| refund-policy | 5 / 5 | 4 / 4 | 5 / 5 | 4 / 4 |
| sign-in | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| sign-up | 3 / 3 | 2 / 2 | 3 / 3 | 2 / 2 |
| forgot-password | 1 / 1 | 0 / 0 | 1 / 1 | 0 / 0 |
| customer-overview | 3 / 2 | 0 / 0 | 3 / 2 | 0 / 0 |
| customer-download | 4 / 3 | 1 / 1 | 4 / 3 | 1 / 1 |
| customer-billing | 1 / 1 | 0 / 0 | 1 / 1 | 0 / 0 |
| customer-members | 4 / 4 | 0 / 0 | 4 / 4 | 0 / 0 |
| customer-tickets | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| staff-overview | 5 / 5 | 0 / 0 | 5 / 5 | 0 / 0 |
| staff-customers | 4 / 4 | 0 / 0 | 4 / 4 | 0 / 0 |
| staff-customer-detail | 2 / 2 | 0 / 0 | 2 / 2 | 0 / 0 |
| staff-organisations | 1 / 1 | 0 / 0 | 1 / 1 | 0 / 0 |
| staff-organisation-detail | 2 / 2 | 0 / 0 | 2 / 2 | 0 / 0 |
| staff-plans | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| staff-tickets | 1 / 1 | 0 / 0 | 1 / 1 | 0 / 0 |
| staff-ai-models | 15 / 15 | 0 / 0 | 15 / 15 | 0 / 0 |

## Motion

- The homepage stayed visible and static with JavaScript disabled. Reduced motion
  disabled entrance effects, autoplay and ambient loops. The preview and ambient
  effects paused offscreen and when the document was hidden. Choosing a sample
  document stopped the preview autoplay. The optional marquee is absent from the
  homepage and its reusable pause behavior was verified with a synthetic element.
- Both 4× CPU scroll traces reached the bottom with zero layout shift and zero
  explicit dropped-frame events. The first trace had three frame gaps over 34ms
  and three GPU tasks over 50ms (108–219ms wall time). The repeat had zero such
  gaps or tasks. Neither trace showed a main-thread task of 50ms or more.
  The traces contained 73 and 72 layout events respectively. They establish zero
  measured shift. Attribution of every layout or style event to a particular
  animated property was inconclusive.
- The implementation uses compositor motion for the headline and preview. The
  headline translates as one visible block to preserve its exact HTML. Ambient
  effects are gated by device capability, and preview autoplay animates the
  rendered sample while leaving the document selection under the user’s control.
- [Hero entrance and theme](motion/home-hero-and-theme.webm),
  [workflow and collation reveal](motion/home-workflow-and-collation.webm),
  [autoplay preview](motion/preview-autoplay.webm), and
  [sidebar collapse and member dialog](motion/sidebar-and-dialog.webm).

## Files removed

Compared with baseline `cd6b4f0`, 15 files were removed. The nine deleted text
files accounted for 14,361 lines. Six unused binary font assets were also removed.
The application, content, public files, scripts and root Nuxt config diff includes
17,113 deleted lines, including rewritten files.

| Deleted paths | Lines |
| --- | ---: |
| `app/assets/css/dark.css` | 379 |
| `app/assets/css/early-access.css` | 329 |
| `app/assets/css/hero-readability.css` | 258 |
| `app/assets/css/landing.css` | 12,246 |
| `app/assets/css/sign-in.css` | 444 |
| `app/assets/css/typography.css` | 495 |
| `app/composables/useLandingExperience.ts` | 25 |
| `public/fonts/OFL.txt` | 93 |
| `public/fonts/inter-latin-variable.woff2` | Binary |
| `public/fonts/portal/Inter-LICENSE.txt` | 92 |
| `public/fonts/portal/Inter-Medium.ttf` | Binary |
| `public/fonts/portal/Inter-Regular.ttf` | Binary |
| `public/fonts/portal/Inter-SemiBold.ttf` | Binary |
| `public/fonts/portal/Manrope-Bold.ttf` | Binary |
| `public/fonts/portal/Manrope-SemiBold.ttf` | Binary |

## Portal parity

The [page-by-page checklist](../ui-redesign-parity.md) records the evidence and
limits of runtime coverage. Checkout and external provider callbacks were reviewed
in source. The loopback used local mail previews and a mock installer release.
