# CasePacket keyword and content strategy

The mapping is based on search intent and product scope. It contains no volume, competition or ranking estimates.

| Canonical route | Search intent and topic | Page focus |
| --- | --- | --- |
| `/` | CasePacket, court bundle software for advocates and law firms | Searchable bundles, local document processing, the interactive index and the free 7-day trial |
| `/court-bundle-software/` | Court bundle preparation software, electronic court bundle creator | Assemble documents, review the sequence and export one PDF or volumes |
| `/pdf-pagination-software/` | Legal PDF pagination, automatic page numbering for court bundles | Number ordered pages, rebuild after changes and check references |
| `/legal-document-ocr/` | Legal document OCR, make scanned legal PDFs searchable | Create and verify searchable PDF working copies |
| `/pdf-indexing-bookmarks/` | Linked PDF index, court bundle bookmarks | Create document navigation and verify page destinations |
| `/legal-document-management/` | Local legal document management, organise case papers by matter | Manage originals, working copies, references and encrypted matter backups |
| `/local-ai-legal-document-review/` | Local AI legal document review, PDF summaries with source pages | Check cited findings and decide which suggested events belong in a chronology |

Keep the homepage focused on the complete workflow and the court bundle feature page on the steps for assembling an export. Keep pagination copy focused on page order and reference changes. Keep indexing copy focused on navigation and verification. Both pages can link to the same sample rather than repeating its explanation.

Keep homepage answers and product facts in [content/site.json](content/site.json). The free 7-day trial starts when the user first opens the desktop app and signs in. No payment details are required. Use the homepage index for questions about changing page ranges, the six-page worked guide for document order and the five-page PDF for testing links and bookmarks.

Educational guides are published from the article portal. [Guide discovery](server/utils/guide-discovery.ts) adds eligible published guides at runtime. Build guides around fictional examples and review steps. Link each guide to its corresponding feature and give it a distinct canonical URL only when it answers a separate question.

After deployment, use Search Console page and query reports to check whether users reach the intended landing page for each topic. Compare query and page data across equivalent periods before updating copy or consolidating content.
