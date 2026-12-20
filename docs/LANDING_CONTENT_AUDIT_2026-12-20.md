# CasePacket landing page audit · 20 December 2026

## Recommendation

Keep [Guides](https://casepacket.legal/guides/) as the editorial section. An advocate should be able to complete the task using the example or checklist before deciding whether to try the product. Reserve product pages for a demonstration of a specific capability, its limits and a trial. Reserve installation and account instructions for support.

The five published articles cover a High Court paper book, PDF bookmarks, an offline AI workflow, choosing local bundle software and a Supreme Court filing checklist. Each presents a practical question and a short CasePacket section. A second archive repeating these topics would give readers competing destinations. [Google’s SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) recommends clear site organisation, useful content and avoiding duplicate URLs for the same content.

## What was checked

Compared the public sitemap, homepage, six original feature pages, guide index and five published guides with the local website based on `afbcfe3`. Checked product behaviour against the `Envsoftio/advocate_app` checkout at `05dfa04` in `casepacket_app`. Desktop references below are relative to its `frontend/src/components/` directory unless otherwise stated. The findings describe source behaviour. Version parity with each distributed desktop installer and legal accuracy of individual court rules were outside this check.

| Page | Findings and changes | Evidence |
| --- | --- | --- |
| Home and trial | An eligible workspace starts its trial at desktop activation. Opening the app alone is insufficient. Account and licence services need connectivity. The download list depends on available installers. | Site `server/utils/desktop-licence.ts`, `server/utils/licence-trials.ts`, `app/pages/a/[accountId]/download.vue` |
| Home and file tools | The protected desktop workspace converts DOCX and PPTX files locally. Check fonts and breaks. Completed builds can provide text drafts and a spreadsheet index. Use a separate option for a password protected PDF. | `ImportWorkspace.vue`, `BuildWorkspace.vue`, `../App.vue`, desktop README and `rust-backend/src/matters/generated_exports.rs` |
| `/court-bundle-software/` | Added paper book terminology, optional output settings and Preflight checks. The volume demo counts source pages only. An actual plan includes front matter. Splitting one document requires review. | `PreflightWorkspace.vue`, `VolumePlanning.vue`, `rust-backend/src/planner.rs` |
| `/pdf-pagination-software/` | Explained start number, Roman and Arabic numerals, separate front matter, separators, continuity and restarts by part or volume. | `NumberingSettings.vue`, `../lib/bundleSettings.ts` |
| `/legal-document-ocr/` | Explained English, Hindi and combined recognition, possible blank pages, imperfect recognition and a two-invoice verification exercise. | `../lib/ocrLanguage.ts`, `PreflightWorkspace.vue`, desktop README under OCR |
| `/pdf-indexing-bookmarks/` | Distinguished document entry points from manual page targets. An unresolved manual target is omitted from the generated outline. Check non-Latin printed titles separately. | Desktop README on manual bookmarks and printed index fonts, `rust-backend/src/planner.rs` |
| `/legal-document-management/` | Described Office conversion, originals, working copies, encrypted vault and backup files, ordinary exports and account requirements for restoration. | `ImportWorkspace.vue`, `../App.vue`, desktop `docs/LOCAL_SECURITY_AND_RETENTION.md` |
| `/local-ai-legal-document-review/` | Clarified compatible model setup, manual chronology and the need to check cited pages. The invoice example separates an amount billed from the amount received. | `ChronologyWorkspace.vue`, `ChronologySuggestions.vue`, desktop README and `docs/AI_P0_01_RELEASE_CONTRACT.md` |
| `/legal-chronology-software/` · new | Record and verify events, repair obsolete references and copy or export a List of Dates. The example distinguishes the date of an order from a listed hearing. | `MatterOverview.vue`, `ChronologyWorkspace.vue`, `ai/ListOfDates.vue`, `../lib/listOfDates.ts` |
| `/pdf-compression/` · new | Compare lossless and lossy settings and check size and legibility. The page tool retains a new revision only if smaller. Sample MB figures illustrate a decision and are fictional. | `PageTools.vue`, `OutputOptions.vue`, `rust-backend/src/matters/compression.rs` lines 90–94 and 522–554 |

## Links and publishing

The guide service uses tag slugs derived from labels. In particular, `pdf-indexing-and-bookmarks` and `pdf-pagination` differ from their product URLs. The site now recognises both forms. The High Court guide links to bundling, pagination and indexing. Five feature pages link directly to published articles. Pages without a selected article use the guide index. Recheck curated links when an article moves.

The SEO pipeline reads the feature registry. Seven chronology questions now target the chronology feature. The two new routes address separate tasks supported in the desktop app. Neither has established search demand in the available page data. No increase in the paid question set was made.

Publish the site through the normal Nuxt server release so the dynamic guide pages are available. The standalone static build omits dynamic guides. Verify both new URLs in the live sitemap and in the next website scan. Where the last scan found the homepage but missed a feature, new social drafts use the homepage. Existing campaign revisions keep their original destinations.

## Checks and measurement

The local production server rendered the eight canonical feature pages, 16 redirect variants and a missing URL with the expected 200, 301 and 404 statuses. The server sitemap contained 18 distinct entries including the five published articles and their index. Verified matching links on those articles, the product Markdown and both AI discovery files. Checked the site in headless Chrome 159 on macOS at widths of 320, 390 and 1440 CSS pixels with reduced motion. Used keyboard navigation for examples and the trial link. The test stopped at account creation. These checks do not measure real visitor performance.

Search Console page totals for 3–18 December showed 358 impressions and one click. Court bundles had 118 impressions, OCR 109 and local AI review 62. No guide URL appeared in that short reporting window. This is an early baseline. Compare the first complete 28 days after release with the following 28 days. Separate query groups by task, inspect the landing URL for each, and check guide visits, feature clicks, activated trials and first purchases wherever attribution is available. A click on the trial button alone does not establish activation or purchase.
