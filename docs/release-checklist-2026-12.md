# December 2026 release checklist

1. **Back up production and verify restore.** Confirm the migration journal is current through `0045`. Apply the following migrations in order, pausing after each to confirm its journal entry and the listed result. If a migration fails, stop before deploying.
   - `0046_ai_reporting_coverage`. Confirm the diagnostics and last-reported fields exist and existing reporting records are readable.
   - `0047_ai_reporting_defaults`. Confirm the enrollment-source field and opt-out table exist. Verify existing choices remain intact.
   - `0048_licence_terms_and_seats`. Confirm terms and seats are readable and verified historical purchases have matching terms.
   - `0049_licence_computers`. Confirm the computer, challenge and replacement approval tables and indexes exist.
   - `0050_signed_model_catalog`. Confirm the catalogue head and expected published variants exist. The desktop reads this catalogue over HTTPS.
2. **Review Netlify variables.** Use these defaults unless a pilot decision requires a change.

   | Variable | Default |
   | --- | --- |
   | `CASEPACKET_LICENCE_OFFLINE_DAYS` | `14` |
   | `CASEPACKET_LICENCE_REPLACEMENTS_PER_30_DAYS` | `3` |
   | `CASEPACKET_AI_AGGREGATE_RETENTION_DAYS` | `90` |
   | `CASEPACKET_DESKTOP_PLATFORMS` | `macos-arm64,windows-x64` |
   | `CASEPACKET_AI_CATALOG_CHANNEL` | `stable`, or `pilot` for a designated pilot environment |

   Leave `CASEPACKET_AI_CATALOG_SOLO_APPROVAL` unset. Keep organisation trials owner-only. Keep production Razorpay checkout off.
3. **Verify usage reporting.** Deploy the portal first and verify app and AI usage reports with the updated desktop package.
4. **Push and deploy the portal.** Check a designated test workspace against `/api/desktop/licence/challenge` and `/api/desktop/licence` with the supported desktop flow. Confirm an authenticated challenge and refresh succeed for an eligible seat and unauthorized calls are denied. Confirm `/api/ai/model-catalog?catalog=variants&version=3` returns the approved macOS catalogue.
5. **Push and build the desktop release.** Confirm the packaged macOS CI reporting check passed before distributing it.
6. **Run the packaged staging round trip.** Sign in through the browser and choose a workspace. Activate a trial and confirm a second computer is refused. Add a staff-granted term, confirm write access and check the next online check and expiry in Settings. Verify two paid computers are accepted and the third is refused. Run a synthetic AI job, verify reporting appears only after the notice, and check the dashboard counts. Turn reporting off in the portal and confirm uploads stop. Check read access with an expired session and new-work denial after a simulated rollback.
7. **Grant the first pilot terms.** Use **Internal → Customers** or **Internal → Organisations**. Enter the agreed dates and seats. Use reference `PILOT-2026-12-<approved pilot number>` and reason `Approved December 2026 pilot access`. Confirm each customer's Plans & billing details and assign organisation seats.
8. **Roll back if necessary.** Pause desktop distribution and disable reporting intake if reporting is the issue. If desktops with the new grants are already installed, keep the compatible licence and challenge routes available while returning to a known-good portal build or preparing a fix. A revoked term blocks online refresh, and an issued offline grant lasts through its signed expiry. Keep migrations `0046`–`0050` applied, including added columns, backfills and catalogue triggers. Restoring the pre-release backup would discard subsequent writes and is reserved for an approved database recovery.

See [portal setup](portal-setup.md) and [Razorpay readiness](razorpay-readiness.md).
