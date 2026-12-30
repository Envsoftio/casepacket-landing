# CasePacket keyword and content strategy

The mapping is based on search intent and product scope. It contains no volume, competition or ranking estimates.

| Canonical route | Search intent and topic | Page focus |
| --- | --- | --- |
| `/` | CasePacket, court bundle software for advocates and law firms | Product overview, desktop workflow, document privacy and free trial activation |
| `/court-bundle-software/` | Court bundle preparation software, electronic court bundle creator | Assemble documents, review the sequence and export one PDF or volumes |
| `/pdf-pagination-software/` | Legal PDF pagination, automatic page numbering for court bundles | Number ordered pages, rebuild after changes and check references |
| `/legal-document-ocr/` | Legal document OCR, make scanned legal PDFs searchable | Create and verify searchable PDF working copies |
| `/pdf-indexing-bookmarks/` | Linked PDF index, court bundle bookmarks | Create document navigation and verify page destinations |
| `/legal-document-management/` | Local legal document management, organise case papers by matter | Manage originals, working copies, references and encrypted matter backups |
| `/local-ai-legal-document-review/` | Local AI legal document review, PDF summaries with source pages | Verify a suggested finding against its cited PDF |
| `/legal-chronology-software/` | Legal chronology software, list of dates with sources | Record events manually or from reviewed suggestions and check references after a paper changes |
| `/pdf-compression/` | Compress a court PDF, reduce scanned annexure size | Compare quality settings, verify fine details and measure the finished file |
| `/guides/` | Practical questions and buying decisions for advocates | Answer the task using a worked example, a checklist or a comparison with an optional product section |

Keep the homepage focused on the complete workflow and the court bundle feature page on the steps for assembling an export. Keep pagination copy focused on page order and reference changes. Keep indexing copy focused on navigation and verification. Both pages can link to the same sample rather than repeating its explanation.

Educational guides are published from the article portal and chosen by the local SEO pipeline. Use the [consolidated product requirements](https://github.com/Envsoftio/advocate_app/blob/main/PRD.md#portal-operations) to check product scope before publishing. Build guides around fictional examples and review steps. Link each guide to its corresponding feature and give it a distinct canonical URL only when it answers a separate question.

Keep educational articles under `/guides/`. Reserve product pages for evaluating a feature. Publish installation, activation and troubleshooting instructions as support material if needed. Avoid creating a second article archive for the same questions. Use live guide slugs for links from features and check those links if a guide moves. The guide service derives tag slugs from their labels. Maintain label aliases in `shared/guides.ts`.

After deployment, use Search Console page and query reports to check whether users reach the intended landing page for each topic. Compare query and page data across equivalent periods before updating copy or consolidating content.
