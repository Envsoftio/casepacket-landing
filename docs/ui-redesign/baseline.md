# UI redesign baseline

Source: `main` at `cd6b4f0`. Browser captures used headless Google Chrome with reduced motion, fresh browser contexts, and synthetic data. The static preview served public pages. Authenticated pages used the disposable portal on `127.0.0.1:3012`.

## Build budgets

The initial asset totals use `verify-build.mjs` and cover all ten public SEO routes. CSS includes the inlined entry style on the homepage. Figures are bytes.

| Route | Initial JS gzip | Initial CSS gzip |
| --- | ---: | ---: |
| `/` | 155,623 | 18,432 |
| `/privacy/` | 102,761 | 18,905 |
| `/terms/` | 101,308 | 18,905 |
| `/refund-policy/` | 99,406 | 18,905 |
| `/court-bundle-software/` | 102,505 | 18,432 |
| `/pdf-pagination-software/` | 102,505 | 18,432 |
| `/legal-document-ocr/` | 102,505 | 18,432 |
| `/pdf-indexing-bookmarks/` | 102,505 | 18,432 |
| `/legal-document-management/` | 102,505 | 18,432 |
| `/local-ai-legal-document-review/` | 102,505 | 18,432 |

| Build-wide metric | Bytes |
| --- | ---: |
| Total CSS gzip | 29,245 |
| Homepage inlined entry CSS gzip | 18,432 |
| Homepage inlined entry CSS raw | 87,767 |
| Fonts counted by the verifier (Manrope and JetBrains Mono) | 119,596 |
| All three referenced fonts (also includes Plus Jakarta Sans) | 146,944 |
| All shipped font files | 1,406,912 |

## Checks

- Typecheck, 116 Node tests, production build, static generation and SEO verification passed. Node 24.22.1 met the package engines. The local installation lacks the `.nvmrc` pin (26.13.0). The build used `NODE_PATH` pointing to the isolated dependencies to resolve Nitro’s external packages.
- The tracked portal verifier timed out at sign-up. It omits the required account type and expects a query-string verification URL and a “Resend verification link” button from the previous flow. The current app uses a confirmation code. A disposable copy advanced through sign-up but stalled on the obsolete resend control.
- The local auth service rejected `example.test` at DNS validation. The disposable process used a fixture MX response for that domain, SMTP stayed unset, and the current email flow produced local previews. The verified synthetic staff capability was granted using the project command with an empty local `.env`. A synthetic firm signup, support ticket, pending invitation and active staff-granted licence supplied the screenshot data after the full verifier stopped.
- Installer catalogue requests initially returned HTTP 503 (`release_token_missing`). The repo’s documented mock release supplied dummy installer assets for the final Download captures and keyboard check.
- The keyboard pass verified focus on both primary hero actions and a customer table link, and Escape and focus return for the marketing mobile menu, sidebar, members review, new-plan dialog and installer dialog. The hero preview “Bundle checks” link failed the visible focus check.

## Lighthouse mobile lab results

Lighthouse 12.8.2 with simulated throttling on the loopback static preview. These are lab measurements.

| Route | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `/` | 92 | 96 | 100 | 100 | 2.98s | 0.000 | 1.5ms |
| `/court-bundle-software/` | 99 | 100 | 100 | 100 | 2.10s | 0.000 | 0ms |

## Screenshots and underline counts

The [before folder](before/) contains 104 PNGs, covering 26 routes in both themes at 375px and 1440px. Underline counts use the section 7 visible-link query.

| Screenshot filename stem | Light 375 | Light 1440 | Dark 375 | Dark 1440 |
| --- | ---: | ---: | ---: | ---: |
| home | 17 | 18 | 17 | 18 |
| court-bundle-software | 7 | 7 | 7 | 7 |
| pdf-pagination-software | 5 | 5 | 5 | 5 |
| legal-document-ocr | 5 | 5 | 5 | 5 |
| pdf-indexing-bookmarks | 5 | 5 | 5 | 5 |
| legal-document-management | 6 | 6 | 6 | 6 |
| local-ai-legal-document-review | 5 | 5 | 5 | 5 |
| privacy | 4 | 4 | 4 | 4 |
| terms | 6 | 6 | 6 | 6 |
| refund-policy | 5 | 5 | 5 | 5 |
| sign-in | 0 | 0 | 0 | 0 |
| sign-up | 3 | 3 | 3 | 3 |
| forgot-password | 1 | 1 | 1 | 1 |
| customer-overview | 3 | 2 | 3 | 2 |
| customer-download | 4 | 3 | 4 | 3 |
| customer-billing | 1 | 1 | 1 | 1 |
| customer-members | 4 | 4 | 4 | 4 |
| customer-tickets | 0 | 0 | 0 | 0 |
| staff-overview | 5 | 5 | 5 | 5 |
| staff-customers | 4 | 4 | 4 | 4 |
| staff-customer-detail | 2 | 2 | 2 | 2 |
| staff-organisations | 1 | 1 | 1 | 1 |
| staff-organisation-detail | 2 | 2 | 2 | 2 |
| staff-plans | 0 | 0 | 0 | 0 |
| staff-tickets | 1 | 1 | 1 | 1 |
| staff-ai-models | 15 | 15 | 15 | 15 |

## Stage 1 comparison

The emitted JS and CSS files matched byte for byte, and every route’s initial asset budgets matched the baseline. The homepage inlined CSS and the referenced fonts were identical. The static export’s font files dropped from 1,406,912 to 146,944 bytes after six unused font files were removed. The five unused stylesheets accounted for 13,707 source lines.

Both builds regenerated and verified their CSP. The inline scripts differed only in Nuxt’s generated build ID and prerender timestamp, so the cleanup carries no CSP source change.

Typecheck, 116 tests, build, generate and SEO verification passed again. The portal verifier timed out at the same sign-up step. The repeat keyboard pass produced the same results, including the missing visible focus on the hero preview link.

| Stage 1 Lighthouse route | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `/` | 92 | 96 | 100 | 100 | 2.98s | 0.000 | 1ms |
| `/court-bundle-software/` | 95 | 100 | 100 | 100 | 2.78s | 0.000 | 0ms |

These lab reruns used the same simulated mobile settings. Timing differences reflect run-to-run variation with identical emitted JS and CSS.
