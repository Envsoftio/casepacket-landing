# UI follow-up verification

## Homepage CSS budget

Loading portal CSS only from the portal and account shells reduced the homepage's
initial CSS from 24,489 to 22,705 bytes gzip. That left 1,871 bytes under the
unchanged 24,576-byte limit after fix 1.
The final build measured 23,069 bytes gzip, leaving 1,507 bytes free.

## Mobile brand font

The font candidate used the existing Latin Plus Jakarta Sans variable font,
the existing preload, `font-display: swap` and the metric-adjusted Arial fallback.
The build and portal verifier passed. The candidate exceeded the 2.50 s homepage
LCP target on two runs, so mobile marketing retains the current local font.
The tests used Lighthouse 12.8.2 with simulated mobile throttling on loopback.

| Candidate route | LCP | CLS | Performance |
| --- | ---: | ---: | ---: |
| Homepage, run 1 | 2.64 s | 0.011 | 96 |
| Homepage, run 2 | 2.63 s | 0.011 | 96 |
| Homepage, run 3 | 2.40 s | 0.011 | 97 |
| Court bundle feature | 2.10 s | 0 | 99 |

All four candidate runs scored 100 for accessibility, best practices and SEO.

## Follow-up changes

- The six feature pages share the homepage navigation. Their product links lead
  back to the matching homepage anchors. The breadcrumbs, single H1s and
  existing feature links stayed in place.
- Portal dates use `en-IN` formatting. Timestamp displays use India time, with
  an IST label where a zone was already shown. Analytics day labels retain UTC
  because the API groups those reports by UTC day. Machine timestamps and
  date-entry values are unchanged.
- The staff Customers table keeps headings and date and number cells on one
  line. Mobile and Team size hide below 1280 and 1024 pixels respectively.
  Both fields remain visible in the customer profile. Trial metrics use the
  same font as the staff overview.
- The homepage preview keeps its searchable-text badge clear of the demo, with
  independently sized index and bookmark columns on phones. Customer Home
  shows its download action in the page header. The staff overview keeps its
  title and actions on the same row from 1280 pixels. The heading remains
  “Super Admin Dashboard” because the portal verifier expects that exact name.
- Native portal selects and date and time fields share control styling and
  focus rings. Their option values, events and validation stayed in place.
- Account entry uses the shared theme tokens. Forgot password, reset password,
  verify email, consent and invitation pages use the account-entry layout
  with their existing copy and controls.

## Final verification

The generated titles, descriptions, canonicals, robots directives, social
metadata, JSON-LD and main text matched the baseline on all ten public routes.
The generated CSS and CSP passed the unchanged build verifier.
Typecheck, all 129 Node tests, static generation, all 11 heading-outline checks,
and the production build passed on the final code.

The unchanged portal verifier passed all 19 groups on the guarded disposable
loopback, including four mock installer variants and runtime-log redaction.
The fix 7 native-control checks passed in both themes. Its development replay
timed out, and a compiled replay could not generate local verification mail.
The first fix 8 replay found a duplicate accessible match for the password
field. The final replay passed after the shared shell restored the recovery
pages’ original accessible structure.

[Before](before/) and [after](after/) contain 36 captures each. They cover the
homepage, court bundle feature, sign-in, forgot password, verify email, customer
Home, staff overview, Customers and customer detail at 375 and 1440 pixels in
light and dark. Portal accounts and data in the captures are synthetic.

### Mobile Lighthouse

All measured routes stayed under 2.50 s. The runs used Lighthouse 12.8.2 with
simulated mobile throttling on the generated loopback preview. Accessibility,
best practices and SEO scored 100 on each run.

| Route | LCP | CLS | Performance |
| --- | ---: | ---: | ---: |
| Homepage, run 1 | 2.23 s | 0.011 | 97 |
| Homepage, run 2 | 2.41 s | 0.011 | 97 |
| Homepage, run 3 | 2.29 s | 0.011 | 97 |
| Court bundle feature | 2.30 s | 0 | 97 |
