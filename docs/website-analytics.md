# Website analytics and signup attribution

## Release order

1. Check the target database and backup. Follow [Portal setup](portal-setup.md) to run `npm run db:migrate` before deploying the server. Migration [0067](../drizzle/0067_signup_attribution.sql) adds three nullable columns to the user table. Old signups remain unknown. A server running the new authentication schema needs those columns even for sign-in.
2. Deploy the normal Nuxt server build. Only production public documents load the Google tag. A public-only static export excludes staff pages and cannot process registrations.
3. Check the privacy notice and consent settings for the deployment. The first-party attribution feature uses tab session storage independently of Google cookies. The 30-minute limit applies to reading attribution at signup. Successful signup clears it. The server stores the validated categories with the account.
4. Test a new registration with a campaign URL, verify the email, then check **Administration → Where verified sign-ups came from**. Use a test account and workspace. Requesting an installer must leave the trial count unchanged. Starting the trial on desktop should add one. Subsequent sign-ins must leave the count unchanged.

## Google configuration

Keep one Google tag for `G-Y5THVMT0B0` in container `GTM-WBGFKLRK`. The site calls `gtag('event', …)` directly. Do not install a second tag, click trigger, custom HTML listener or the optional sample script from the SEO project.

In [GA4 custom definitions](https://support.google.com/analytics/answer/14239696?hl=en), add missing **Event** scope dimensions. The display names can be changed. Match parameter names exactly.

| Display name | Parameter | Values |
| --- | --- | --- |
| Trial button location | `cta_location` | header, hero, feature_hero, feature_closing, closing, faq, guide_banner |
| Website feature | `feature_name` | Fixed section ID shared by views and demo changes |
| FAQ position | `faq_id` | faq_1, faq_2 and so on in page order |

Use the existing page path, session source/medium, campaign, and manual ad content dimensions. If guide details are unavailable, check for existing content dimensions before registering `content_type` and `content_id` as event-scoped dimensions.

| Public event | Interpretation |
| --- | --- |
| `start_trial_click` | Interest in signup. Use the button position and page path. Optionally [mark as a key event](https://support.google.com/analytics/answer/13128484?hl=en) for marketing only. |
| `select_content` | Guide banner link to a public feature. Content type is guide_banner. Content ID is the destination path. |
| `sample_changed` | First completed demo interaction per section mount. Covers matter inspection, PDF tools, OCR, document generation, bundle collation, volume allocation and validation. |
| `feature_view` | Homepage section intersects the viewport for two continuous seconds in a visible tab. |
| `faq_view` | An answer was visible for two seconds. FAQs are always expanded. |
| `guide_read_complete` | The final article element was visible for two seconds. Scrolling to the end cannot establish that the visitor read the guide. |
| `workflow_click` | Followed a workflow anchor. |
| `contact_click` | Clicked an email link. This cannot establish mail delivery. |

Use [Tag Manager Preview](https://support.google.com/tagmanager/answer/6107056?hl=en) and [GA4 DebugView](https://support.google.com/analytics/answer/7201382?hl=en) to test a public page. Add two affidavit pages, reset, and add again. Expect one automation sample event. Change the volume target for a second sample event with feature name volumes. Use the hero button and check for one trial click with location hero. Confirm that signup, customer and staff documents send no Analytics requests. Allow 24–48 hours for new custom dimensions in regular reports.

## Campaigns and counts

For an external campaign, use the marketing planner's generated link. A synthetic example is
`https://casepacket.legal/?utm_source=linkedin&utm_medium=social&utm_campaign=cp_12&utm_content=cp_12_linkedin`.
Keep matching numeric campaign IDs and use the social medium for LinkedIn, Instagram and YouTube, or messaging for WhatsApp. The four original pilot placements are also supported. Keep campaign parameters off internal links. Never include names, contact details or client data in URLs.

The first public page in a 30-minute window supplies an entry category and source. A same-tab trial click supplies the button location. [Source rules](../shared/acquisition.ts) accept CasePacket-shaped campaign codes and map known referring domains to broad channels. Codes are reported by the browser and can be spoofed. Only email verification and subsequent account outcomes are confirmed by the server. Direct means no referrer was available. Unsupported campaigns, disabled storage, new tabs and cross-device journeys can leave gaps. No matching by IP, time, email or Google identifier takes place.

- **Sign-up progress** counts distinct non-staff people who registered in the selected period. Each row uses its own evidence. A trial belongs to its starter, a payment to its buyer. An app open requires an open timestamp or start event. Missing or deleted reports can lower observed usage. Clicking a row opens the same filter.
- **Where verified sign-ups came from** groups verified personal and firm registrations by source, entry category and trial button. It excludes invited and unclassified registrations. A trial or paid purchase on the original workspace counts once even when a different member took the action. The period selects the signup cohort. Later outcomes can change its totals.
- **GA4** measures public visits and intent. Compare sessions containing an event with sessions from the same source. Repeated clicks and multiple demos make raw event totals unsuitable as customer counts.

## Business reports

Open **Administration → Business → Analytics** at `/internal/analytics` with a super admin account. The server enforces this role, logs access to the customer report and sends private, no-store responses. This is a server feature. The public static export has no authenticated dashboard. Migration 0067 is required. These reports introduce no new migration.

Choose 7, 30 or 90 calendar days including today in India, then choose personal, organisation or all accounts. Each chart uses the selected period differently.

| Report | How to read it |
| --- | --- |
| Acquisition | Groups new registrations by channel, campaign placement, entry category or trial button. Invited members, staff and unclassified historical signups are excluded. Later outcomes are credited to the original signup date. |
| Conversion | Filters by source. A workspace qualifies when a reported bundle save falls within a trial hour. The desktop reports only whole hours so boundary hours are approximate. Conversion counts the first purchase at or after activation. Ended trials show the rate for workspaces that have already had their full trial window. Skipped steps and missing telemetry can make counts increase between rows. |
| Revenue | Gross INR test payments after discounts. Counts paid orders across all registration dates. Uses purchase term creation time for captures, falling back to the order date if the term is absent. Older migrated terms can use the access start date. First and repeat orders use all prior purchases for that workspace. Repeat orders can include returning customers. The current checkout supports test credentials only. |
| Retention | The cohort is workspaces starting a trial during the period. Day 1, 7 and 30 measure an app start or foreground use on that exact India calendar day across any computer. Only finished follow-up days enter the denominator. Use 90 days for day 30. The daily chart covers all active workspaces. The installation breakdown uses the latest known version and platform. |
| Customer health | Current upcoming deadlines and onboarding or failure signals, plus expired trials and paid terms in the period. Lists up to 25 workspaces nearest each deadline. Check reporting coverage and the individual workspace before contacting a customer. |

## Optional public traffic panel

The dashboard works without Google credentials. For **Acquisition → Public website traffic**, enable the [Google Analytics Data API](https://developers.google.com/analytics/devguides/reporting/data/v1/quickstart-client-libraries) in a Google Cloud project and grant a dedicated service account Viewer access on the CasePacket GA4 property. Supply these server-only values to the hosting environment and redeploy.

| Variable | Source |
| --- | --- |
| `CASEPACKET_GA4_PROPERTY_ID` | [Numeric GA4 property ID](https://developers.google.com/analytics/devguides/reporting/data/v1/property-id) |
| `CASEPACKET_GA4_CLIENT_EMAIL` | Service account `client_email` |
| `CASEPACKET_GA4_PRIVATE_KEY` | Service account `private_key`, PEM with real or escaped newlines |

Keep credentials out of client settings, source control and Google Tag Manager. No GTM changes are needed. The server requests the read-only scope and [five aggregate reports](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/batchRunReports). The property time zone applies. Traffic covers all account types, independent of the private account filter. Sessions with demo changes and trial clicks may overlap. The top entry pages and campaigns show up to 12 rows each. Check for limited data warnings. If Google cannot be reached or access is denied, the other reports remain usable.
