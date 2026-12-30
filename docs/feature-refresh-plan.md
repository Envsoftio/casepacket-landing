# CasePacket feature refresh

Planning baseline on 30 December 2026. The landing repository is at aa69d64 and the desktop repository at a46604d. Both have additional work in progress. This plan covers the public site and the desktop About screen. It does not change product behavior or publish a release.

## 1. Confirm what customers can use

Walk each proposed claim through the target desktop build with a synthetic matter. Record the entry point, any required downloads or account access and the result. Check the installed version against the public download before publishing. A component or commit alone does not establish availability. Keep the website on the currently available feature set if the desktop rollout lags.

| Workflow | Desktop evidence to check under frontend/src/components | Proposed placement and scope |
| --- | --- | --- |
| Legal drafting | LegalDrafts.vue, DraftLibrary.vue, DraftEvidence.vue | Lead with drafting from a saved format, checking facts against matter pages and adding a reviewed PDF to the matter. Distinguish this from plain text Office exports. |
| Research and dates | StatutoryResearch.vue, CriminalComparison.vue, HearingDiary.vue, DailyWork.vue | Explain offline Bare Acts lookup, hearing dates and tasks. Describe reminders as opt-in while CasePacket is running. Keep statutory comparisons and date calculators in detailed help with source and scope checks. |
| Reading and languages | PdfViewer.vue, OcrEvidenceReview.vue, TranslationDialog.vue, OfflineDictation.vue | Refresh OCR and search examples. Include translation and dictation only for confirmed language packs and supported configurations. Avoid performance or accuracy guarantees. |
| Review and filing | PreflightWorkspace.vue, ExportPdfReview.vue, AssistedFiling.vue | Show how to review findings and the exported PDF. Explain that the advocate signs and submits separately. Avoid any promise of court approval. |
| Backup and recovery | WorkspaceBackup.vue, BackupContents.vue, MatterStorage.vue | Distinguish a single matter export from a workspace backup. Explain scheduled backups and restore preview without promising recovery of every device setting. |
| Practice administration | ClientDirectory.vue, ClientInvoices.vue, ClientExpenses.vue, ClientRetainers.vue | Cover clients, invoices and expenses in the practice copy and About. Keep the primary message focused on court bundles. |

Exclude removed case monitoring, case discovery, court order imports, stamp duty estimates and land records. Keep benchmark results and experimental OCR changes out of product copy.

**AI and privacy decision.** Check the access policy and consent screen in ai/MatterWriting.vue against the cloud service before advertising drafting or judgment summaries. The working copy describes sending approved text and storing requests and replies. Do not promote internal access as generally available. Scope on-device claims to specific local operations. Before any public cloud rollout, reconcile the upload FAQ, Security tab, local AI page, privacy policy, desktop disclosures and generated text with the actual recipient, data sent, retention and access. Hold cloud-specific claims if these disagree.

## 2. Fit the new workflows into the existing homepage

Capture the current homepage and About screen before editing. Preserve the hero, trial offer, five feature tabs, five workflow steps, three practice tabs, demo, sample index, downloads and existing fragment IDs. Keep the sticky tour lengths, motion, analytics events and keyboard handlers unchanged.

- In app/components/landing/LandingPractice.vue, use one concrete task per audience. An advocate checks draft facts against a source page. A chamber tracks the next hearing and assigns follow-up work where supported. A firm reviews client expenses and invoices. Keep each action relevant to its destination.
- In LandingFeatures.vue, tighten OCR and Security copy to include source checks and recovery. In LandingWorkflow.vue, call the review step “Check the bundle with Preflight”. Preserve the existing validation target.
- Give drafting, research, hearing work and recovery a visible home using the existing FAQ disclosures in LandingFaq.vue. Supply concise answers through content/site.json. Add optional stable IDs to the relevant details elements for links from the product overview. Avoid duplicate IDs. Keep critical facts in visible summaries and server-rendered text.
- Expand the existing legal document management, court bundle, OCR and local AI guides in content/feature-copy.json. Pair each new claim with a useful example and link. Keep all eight existing feature URLs for the first pass. Consider a dedicated drafting page only if a distinct walkthrough warrants it.

### Proposed wording for review

**Homepage summary**  
CasePacket helps advocates prepare legal drafts, check facts against case papers and build searchable court bundles with a linked index and numbered pages.

**Can I check a draft against the papers in my matter?**  
Yes. Open Evidence review to compare a proposed detail with its source page. Resolve outstanding checks before adding the draft PDF to your matter.

**Will CasePacket remind me about a hearing?**  
Record the hearing in your diary and turn on desktop reminders. Keep CasePacket running to receive notifications.

**What should I back up?**  
Save a matter backup for one case. Use a workspace backup to recover work across matters. Review the contents before restoring.

## 3. Keep search and answer sources consistent

1. **SEO.** Retain court bundle intent in the homepage title and H1. Update the description, summary, relevant feature metadata in content/features.json and contextual links. Reuse useSiteSeo, canonical trailing slashes, the social image and guide breadcrumbs. Keep private and authentication routes out of discovery.
2. **AEO.** Put the direct answer first in each FAQ. State prerequisites, what the user reviews and what the application actually produces. Reuse existing questions when they cover the same intent. Verify the rendered answer with JavaScript disabled.
3. **GEO.** Use the same product name, workflow terms, examples and limitations across the homepage, guides, desktop and product overview. Add only visible, verified capabilities to site.capabilities. app/pages/index.vue derives SoftwareApplication.featureList from this list and excludes exampleOnly entries. Keep each anchor unique and reachable. Do not create a second hand-written schema list.
4. **Machine-readable files.** Update the source facts and scripts/generate-content.mjs where needed. The short /llms.txt uses the summary and guide links. The longer /llms-full.txt and /index.md include capability descriptions and FAQs. Separate practice tools from the five bundle steps in the full overview. Preserve the published guide additions from server/utils/guide-discovery.ts and static output from scripts/export-static.mjs. Keep /llms.txt as the existing discovery URL. If singular /llm.txt is required literally, redirect it to /llms.txt and test both deployment modes. Never maintain two copies.
5. Regenerate and compare the sitemap, robots directives, HTML, JSON-LD and Markdown. Check that all links resolve, private URLs stay excluded, published guides remain present and preview builds retain noindex.

## 4. Desktop About

Change advocate_app/frontend/src/components/AboutCasePacket.vue using the existing AppGuide and definition lists. Keep installed version, Copy version feedback, DesktopUpdate and Before filing intact. Use the same Vue markup on Windows, macOS and Linux. Add no settings, storage or IPC. Backup and restore data contracts remain unchanged.

- **Preparing a bundle** keeps working copies, OCR, ordering and export information. Add Preflight and final PDF review.
- **Drafting and research** covers reusable formats, checking evidence, Bare Acts and source-linked chronology. Explain that optional local AI suggestions require source review.
- **Daily practice and recovery** covers hearings, reminders, client billing and backup scope.

Keep guides collapsed initially. Reuse the single-column layout at 680 px and below. Extend the existing About test in frontend/e2e/appearance.spec.ts to expand each guide by keyboard, confirm content and check overflow with guides open. Recheck installed versus offered version and clipboard feedback.

## 5. Verification and rollout

- Capture comparable light and dark screenshots at 375, 768, 1024 and 1440 px for the site. Verify no clipped text or horizontal scrolling. Test reduced motion, keyboard tabs, skip links, direct hash loads, browser history, the sample index, demo focus return, PDF download and trial navigation. Compare page weight and layout shift under the same lab conditions.
- In casepacket-landing run npm run typecheck, npm test, npm run build, npm run generate and npm run verify. Use a shell supporting the package's inline environment assignment. Extend tests/seo.test.mjs, tests/home-tour.test.mjs and scripts/verify-build.mjs as needed. Verify production canonicals return 200, supported aliases 301 and missing routes 404. Compare live server and static discovery outputs with and without published guides.
- In advocate_app/frontend run npm run format:check, npm run build, npm run test and the focused About Playwright test. Compare 1440 × 900 light and 670 × 780 dark with the baseline. Check narrow viewports and the 680 px breakpoint. Record shared and native checks separately in the desktop PRD and acceptance log. Windows, macOS and Linux native checks are pending until run on each OS.
- Keep website and desktop changes independently reversible. Review only the intended diffs in each working tree. Release the About copy with its matching desktop build. Publish website copy and discovery output together after confirming availability. If a claim or interaction fails, revert the affected copy and regenerate from the same source version.
