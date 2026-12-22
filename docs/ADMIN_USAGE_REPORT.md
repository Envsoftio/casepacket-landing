# Customer usage review · 22 December 2026

## Release

Apply migration `0065_desktop_activity.sql`, deploy the portal, then release the desktop. An older portal permanently rejects the new actions. Changes are local to main in both repositories. No hosted database, push or deployment was involved.

The portal extends the existing reporting transaction with a sequenced computer snapshot, daily activity for 365 India days and lifetime counts and dates. Installer requests are recorded separately. A request does not establish that the app was installed. Deleting reports clears the account's stored usage, including its daily and lifetime rows. A later signed-in workspace can report its current contents again.

Super admins can follow a name from Home, Customers or a firm to a journey, chart, feature breakdown, timeline and computer list. The named endpoints require a super admin and log access. Analysts have aggregate App usage. AI models manages the registry. The existing reporting API remains available for compatibility.

Desktop changes use the existing account queue. Early actions wait for enrolment. The app records workspace, matter, job, save and editing outcomes, and checks workspace counts off the command path. A new data directory can supply the first open hour. Older directories report an unknown date.

## Evidence

- The portal passed type checking, 173 tests, formatting, production build, static generation and verification in an isolated checkout without the portal environment file. The standard browser harness passed 18 groups, the release harness passed four, and onboarding and GPU checks passed. Chrome used disposable SQLite databases, a local MX response for example.test, synthetic signing material for release tests and mock GitHub releases. An earlier reused database returned 503 during sign-in. A fresh run exposed a clipped sign-up filter, fixed by stacking the mobile controls.
- The release replay used 17 actual Rust-serialized action events and one state event through the portal reporting handler. Chrome found “Created 1 matter”, “Imported 1 document”, “Built 1 bundle” and “Saved 1 bundle” on the same customer. Both named endpoints returned 403 for a firm owner, member and product analyst, and 200 with no-store for a super admin. This exercised the wire format and presentation. It did not exercise the native dialogs or OAuth transport together.
- [36 screenshots](ui-redesign/usage/) show six screens at 390, 768 and 1440 pixels in both themes with 41 synthetic customers. Document width matched each viewport. Keyboard checks covered tab movement, the period menu and the portal harness's focus checks. There was no complete keyboard-only traversal of every control, screen reader run or independent contrast certification.
- See [the exact policy and account notice changes](USAGE_PRIVACY_REVIEW.md) and the desktop repository's `docs/ACCEPTANCE_TESTS.md` for native results.

## Local query performance

Run `node scripts/benchmark-usage.mjs` from the portal root. The in-memory SQLite fixture contains 5,000 people, each with one computer and one active-hour summary on each of 90 days. It has 450,000 daily rows. These are four local measurements in milliseconds, rounded to the nearest millisecond. Network, page rendering and production event distributions are outside this measurement.

| Query | Run 1 | Run 2 | Run 3 | Run 4 |
| --- | ---: | ---: | ---: | ---: |
| Customers | 66 | 66 | 60 | 60 |
| Needs attention | 60 | 60 | 60 | 59 |
| Home usage and funnel | 203 | 202 | 201 | 201 |
| Customer usage | 2 | 1 | 1 | 1 |
| Timeline | <1 | <1 | <1 | <1 |

The directory plan scans the computer population for the global sort. It uses the installation and action primary key for lifetime counts, the partial hour indexes for app and AI failures, and the person and daily indexes for activity lookups. SQLite still uses temporary trees for grouping and ordering.

## Interpretation and limits

- Legacy desktop reports and feature events have no minutes. Both 18:29 and 18:30 UTC arrive as 18:00 and map to the earlier India day. The first unambiguous hour on the next day is 19:00 UTC. A success and a failure in the same clock hour cannot reliably be ordered. The reminder requires a later hour to clear. AI feature summaries use UTC and cover at most 90 days.
- Customer foreground time sums measured seconds per computer, grouped by India day. Multiple computers can overlap. The timer includes idle reading while the main window has focus. It skips sampling gaps over three seconds. Legacy clock-hour observations remain in the timeline and contribute no duration. Deploy the portal before the new desktop so it accepts timed reports. Missing historical reports cannot establish exact first dates, and permanent deletions before the desktop counter was seeded cannot be reconstructed.
- The app checks state at most hourly for publication, including when the first snapshot was locked. Local creation counts depend on a successful store observation. Closing the app while the store remains busy can leave the lifetime counter behind. The desktop records a successful native print panel result on macOS. Browser print dialogs on other platforms do not provide reliable confirmation of a sent job.
- A paid person contributes to every prior funnel step for monotonicity. The customer's individual journey still shows only observed milestones. The older aggregate charts retain UTC. Report deletion operates within the selected account, preserving independent accounts and portal records such as installer requests.
