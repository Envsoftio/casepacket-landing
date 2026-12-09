# UI follow-up verification

## Homepage CSS budget

Loading portal CSS only from the portal and account shells reduced the homepage's
initial CSS from 24,489 to 22,705 bytes gzip. That left 1,871 bytes under the
unchanged 24,576-byte limit after fix 1.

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
