# UI redesign parity checklist

Stage 0 inventory from the application templates, shared components and portal verifier. Each unchecked item is a behavior to recheck when its page is redesigned.

## Staff

### /internal/overview

- [x] Keep Browse accounts, Browse customers who used a trial, Refresh dashboard and the activity period selector. Preserve the KPI cards, sign-up split and funnel, firms-to-contact links and the empty firms state.
- [x] Keep the Needs support queue, ticket detail links, all-tickets link and empty queue. Preserve System health, the desktop client ready/missing/error indicators and the unavailable failure-metrics state.
- [x] Keep activity search by name, account-type filter, Search, previous/next and links to account activity. Preserve support flags, activity loading, retry and no matches, plus dashboard loading and failure.

### /internal/customers

- [x] Keep clickable trial metrics, name/email search, free-trial and sign-up filters, Search, pagination, linked customer rows, unverified badges and trial dates/status.
- [x] Keep Draft trial reminder for eligible trials. Preserve subject and message editing, Send, cancellation and focus return, sending state, send error, success and close.
- [x] Preserve initial loading, failed list and Try again, and empty results.

### /internal/customers/[userId]

- [x] Keep the Customers back link, profile and verification state, workspace memberships and trial history, including empty memberships and trials.
- [x] Keep staff licence term and computer tools where applicable, including review/confirmation, already purchased terms and inline feedback. Preserve loading and unavailable/refresh states.

### /internal/organisations

- [x] Keep name search, Search, pagination and organisation detail links. Preserve loading, failed list/retry and no matches.

### /internal/organisations/[accountId]

- [x] Keep the Organisations back link, organisation status and metadata, linked members and open invitations, including empty members and invitations.
- [x] Keep staff licence term and computer tools and their feedback. Preserve loading and organisation unavailable/retry.

### /internal/activity/[accountId]

- [x] Keep the account activity back link, customer/organisation profile links, activity dates and actors, ticket links and previous/next controls. Preserve loading, empty history, unavailable and Try again.

### /internal/tickets

- [x] Keep ticket search, Search, ticket detail links and previous/next controls. Preserve ticket statuses, loading, empty results, failed list and Try again.

### /internal/tickets/[ticketId]

- [x] Keep Support tickets back link, ticket metadata and account details, staff context, status select and update, replies and the conversation states listed below.

### /internal/plans

- [x] Keep New/Edit licence plan dialog and draft vs published save labels. Keep Publish, Archive and Delete with existing eligibility, confirmation/cancel and feedback.
- [x] Keep Add/Edit prepaid discount dialog and remove confirmation, and New/Edit coupon offer dialog plus publish/pause. Preserve all existing fields, defaults, client validation, eligibility, saving, success and failures. Preserve load/retry and empty catalogues.

### /internal/ai-models

- [x] Keep model registry editor, artifact metadata lookup, save/cancel, release variants and transition controls, including download pause/enable and OCR recovery download/execution controls.
- [x] Keep on-demand app/AI report, date range, feature/model/release/platform/reporting-state filters, account filter and clear, pagination, device detail and activity/attempts. Preserve never-reported, disabled, stale and empty inventory/activity states, loading and errors.

### /internal/ai-analytics

- [x] Keep 7/30/90-day selector, refresh, report tabs/chart controls, coverage and processing status, loading and error.

### /internal/downloads

- [x] Keep installer-request history, linked customers, newest/older cursor controls, loading, empty history, error and Try again.

### /internal/email-domains

- [x] Keep Domain, Action (Block, Allow, Remove rule), Reason and Save change. Preserve busy, validation, failure and saved feedback.
- [x] Keep domain rules and refusal counts, both empty states, and page load/error.

## Customer

### /a/[accountId]/overview

- [x] Keep workspace greeting and download action, firm setup with download/members links, optional personal workspace switch and switch error.
- [x] Keep Desktop access, Current licence and seat assignment, active/ended trial, capacity, join/activate instructions and billing link when allowed. Preserve firm participant summary, account management links and workspace details.
- [x] Keep loading, 404/workspace chooser and refresh on other failures.

### /a/[accountId]/download

- [x] Keep platform/installer selection, Download installer and Install CasePacket dialog, platform-specific installation, Close and focus return. Keep How to install region, Mac choice/compatibility help and link to support.
- [x] Keep installer request feedback, retry where allowed, loading, error and Try again, unavailable installers and support link, and return to overview.

### /a/[accountId]/computers

- [x] Keep Computers panel, current devices, eligible removal review and reason, confirm/cancel, no devices, loading, error and success.

### /a/[accountId]/ai-reporting

- [x] Keep reporting status per installation, how to turn off reporting, delete reports confirmation, confirm/cancel, busy, success and failure. Preserve initial loading, error/try again and no installations.

### /a/[accountId]/billing

- [x] Keep current licence and ended staff grant, payment status and coupon/paid-through detail, resume and check payment, trial active/ended status.
- [x] Keep plans, seat count where applicable, duration, coupon entry/apply/remove and feedback, price/discount quote, purchase review and checkout, seat conflicts, pending purchase guard and support link for unavailable checkout.
- [x] Preserve loading, retry, no plans, errors and notices, and read-only behavior for members without billing permission.

### /a/[accountId]/members

- [x] Keep firm rename form and cancel, current member table with permitted Review controls, pending invitations and revoke, the no-invites state and activity link.
- [x] Keep Invite member email/role form, review dialog, role update, removal, owner-only transfer, and cancel/close. Preserve allowed roles and owner restrictions, loading/unavailable, validation, operation errors/success and uncertain-result Check current state.

### /a/[accountId]/activity

- [x] Keep members link, event list, actor/action information, loading, empty history and Try again.

### /a/[accountId]/tickets

- [x] Keep tickets, linked details, pagination, loading, error/retry and No tickets yet.
- [x] Keep Contact support with Category, Subject, Description and submit. Preserve submitting, validation/failure and ambiguous submission check.

### /a/[accountId]/tickets/[ticketId]

- [x] Keep Your tickets back link, ticket metadata, replies and the conversation states below. Preserve closed/resolved reply restrictions.

## Account

### /portal

- [x] Keep Opening workspace/pending and routing to staff overview, the first customer workspace or Manage workspaces. Preserve the shared layout failure and sign-in recovery.

### /portal/accounts

- [x] Keep account links, names/roles and organisation badges, empty workspace list and staff isolation. Keep Chamber or firm name, Create workspace, busy, validation, error and uncertain Check workspaces; successful creation opens Members.

### /portal/security

- [x] Keep current, new and confirmation password fields, show-password controls, password change and forgotten-password link. Preserve loading, Try again, validation/failure, busy, success and workspace return.

## Authentication and standalone

### /sign-in

- [x] Keep email/password, show password, Sign in/busy/failure, password recovery, create account with return query, CasePacket/home, Terms and Privacy.

### /sign-up

- [x] Keep Just me / My chamber or firm, name and team size for firms, full name, email, password and optional mobile. Preserve missing choice, invitation lookup/inactive state, locked invitation email, typo suggestion, validation and submit failure. Keep Create account/busy, Terms, Privacy and sign-in with return query.

### /forgot-password

- [x] Keep Email address, submit/busy, mail-sent message and error, Back to sign in and shared home links.

### /reset-password

- [x] Keep New password/show password, save/busy, invalid or missing link, errors, success and Sign in, and request another reset link.

### /verify-email

- [x] Keep email and six-digit confirmation code, Confirm email, Resend code and cooldown, Use a different email, mail link, other-tab verification/Continue, success routing, expiry, retry/attempt errors and busy status.

### /consent

- [x] Keep request/client/scope review, allow and decline, loading, invalid/expired request and action failure.

### /invite/[token]

- [x] Keep checking, invalid/unavailable and pending/accepted/expired states, member vs ownership transfer content, signed-out sign-up/sign-in, unverified and wrong account handling, switch account, accept/open workspace and errors.

### app/error.vue

- [x] Keep status-based heading and copy, support reference where supplied, and home recovery.

### public/maintenance.html

- [x] Keep maintenance heading, explanatory copy and Back to CasePacket.

## Shared components

### Portal layout

- [x] Keep desktop/mobile navigation, active aria-current and Workspace accessible name, Open navigation, Escape/focus return, role-gated staff links, customer links, workspace switcher and Manage workspaces. Preserve profile dropdown links, password change, theme toggle, sign out/busy/error, footer legal links, opening skeleton and Workspace unavailable sign-in link.

### AsyncContent, AuthField, AuthShell and SignInWorkflow

- [x] Keep labelled skeleton/pending content, field labels/hints/errors and show-password toggle, logo/home links, auth slots and accessible workflow illustration.

### CatalogueFormDialog and LicencePlanForm

- [x] Keep dialog name/description, initial and restored focus, Escape/cancel, Plan name, Description, account eligibility and price/device fields, draft/published submit labels, errors and busy state.

### PrepaidDiscountEditor and CouponOfferEditor

- [x] Preserve minimum months, discount percentage, and delete/review controls. Preserve coupon code/discount, eligible plan/account/duration/purchase, start/end and redemption cap. Keep create/edit/cancel, publish/pause, empty lists, busy, errors and success.

### AiModelRegistry and AiCatalogVariants

- [x] Keep create/edit, registry name/mode/ID, artifact URL/metadata/revision/size/hash/licence, fetch/save/cancel, download pause/enable and notices/errors. Keep variant channel/tier/platform/backend/quantization, engine/evidence, CPU approval, minimum version, mirror origins and reason, submission and transition/replacement confirmation, gate results and empty variant/release states.

### EmailDesktopDownload, InstallationGuide and FirmTrialParticipants

- [x] Keep send desktop link, busy/sent/failure; Mac, Windows and Linux instructions, warnings for unsigned or unnotarized packages and support link; and trial remaining time, participants and empty/activation state.

### SupportConversation

- [x] Keep named conversation region, author/time/status, older-message indication, back link, loading and unavailable/retry. Staff can change status. Replies preserve pending, closed/resolved gating, error and ambiguous-result Check conversation.

### ComputersPanel and LicenceSeats

- [x] Keep embedded and standalone modes, loading/error/empty, review and confirm removal with reason where required, staff replacement approval, success/failure. Preserve seat state, assignment/revocation/transfer, over-allocation and no-licence states, and role restrictions.

### AiUsageReport and AiDailyChart

- [x] Keep report sections, feature filtering and sorting, metric selection, day navigation/comparison, model/release/runtime breakdowns, flagged spikes, operational signals, reporting coverage and empty/unavailable data indicators.

### StaffLicenceTerms

- [x] Keep grant/revise/revoke review, dates in device time zone, reason and reference, firm seat count, affected term, Back, confirm, busy, success and failure. Preserve history, revoked/ended by purchase, empty and loading/unavailable states.

### CasePacketField and CasePacketSelect

- [x] Keep associated labels/hints/error content, select trigger, options, placeholder, disabled/clearable behavior, keyboard actions and focus.

## Stage 3 verification

Review of the redesigned shell and auth templates confirmed that existing destinations, field
bindings, accessible names, permissions and error messages were preserved. Browser checks on the
guarded loopback portal covered the new sidebar widths, route-to-route collapse state, keyboard
focus and Escape, workspace switching, staff navigation, profile actions, sign-in and password
visibility, signup, email confirmation, password reset, invitation handoff and signed consent.
The mobile workspace switcher stays in the header, so customers can use it without opening
navigation first. Desktop places it in the sidebar.

The full portal verifier still stops at the baseline signup step. It omits the required account type
and expects the previous verification-link flow. Stage 3 used focused loopback checks for the
current flow. The remaining checklist entries are reserved for their page redesign stages.

## Stage 4 verification

Reviewed all staff templates and confirmed that their existing scripts differ only in
presentation imports. The review covered route targets, role gates, form bindings, request
parameters, confirmation steps and loading, empty, error and success branches. The model
registry keeps its existing inline editor. Catalogue archive and removal retain their existing
confirmation steps.

The guarded browser run exercised overview and directory filters, 30-day period selection,
activity and detail links, licence review, reminder focus and feedback, ticket replies and
status changes, plan lifecycle, discount and coupon changes, model editor focus, AI report
filters, installer history and email domain changes. It also verified that customer ticket
replies remain available without exposing staff controls. All 13 staff routes were captured
in both themes at 375px, 768px, 1280px and 1440px.

The reminder endpoint returned its expected service error with SMTP unset. The confirmation
state was exercised with a synthetic response. External artifact metadata lookup and rare
empty, pagination and permission branches were checked in source. The tracked portal verifier
still stops at its baseline signup step. Customer page redesign remains pending.

## Stage 5 verification

Reviewed the customer and account templates against the checklist. Their scripts are
unchanged apart from presentation imports. The review covered route targets, role
gates, form bindings, request parameters, confirmation steps, and loading, empty,
error and success states.

The guarded loopback browser run verified workspace routing, a synthetic macOS
installer download and dialog focus return, the granted licence view, computers and
usage reporting navigation, support ticket creation and replies, member invitation
and acceptance, member review and focus return, password validation and change, and
creation of a chamber or firm workspace. All 11 customer and account screens were
captured in light and dark mode at 375px, 768px, 1280px and 1440px. The browser
reported no hydration mismatches or runtime exceptions across those captures.

Home links to the activity log, and Billing shows the current licence and available
payment records. Recent activity and invoice history are unavailable in the existing
page responses. Members keeps the inline invite form and the existing review dialog
for role changes, removal and transfer. Payment checkout, less common permission
branches, and retry and error states were reviewed in source. The tracked portal
verifier still times out at its baseline sign-up step, which omits the required
account type and expects the earlier verification-link flow.

## Stage 6 verification

The shared motion bootstrap and composable keep server-rendered content visible.
Public navigation uses native view transitions where supported and a short content
fade otherwise. Dashboard navigation leaves the shell interactive while route data
loads. Sidebar, table, dialog, chart, report tab and conversation changes preserve
the existing controls, roles and focus behavior.

Chrome verified the homepage at 375px and 1440px with JavaScript disabled, and
confirmed that the bootstrap resets when hydration fails. The guarded loopback
browser run covered theme changes, route transitions, the sidebar, installer dialog
focus return, and reduced motion. The public scroll trace at 4× CPU throttling
recorded zero layout shift, no dropped-frame events and no tasks of 50ms or longer.
A synthetic marquee fixture paused on hover, when offscreen and when the document
was hidden, and stayed static under reduced motion.

The full portal verifier still times out at its baseline sign-up step, which omits
the required account-type selection. Focused browser checks covered the existing
dashboard interactions on the disposable file database.

## Stage 7 verification

The homepage keeps its original H1 markup, metadata, schema, required anchors,
step links, sample data and visible FAQ answers. The survey stays in the footer.
The six feature links now sit next to the related demos as well as in the footer.
Below-the-fold demos are rendered on the server and hydrate on first interaction.

Chrome checked JavaScript-disabled rendering, reduced motion, the preview pause
control, offscreen and hidden-tab pausing, and the end of autoplay after choosing
a document. It also checked the first click on OCR and the collation controls.
The homepage was captured in both themes at 375px, 768px, 1024px, 1280px and
1440px. The 4× CPU scroll trace reported zero layout shift, dropped-frame events
and tasks of 50ms or longer.

| Gzip budget | Stage 6 | Stage 7 |
| --- | ---: | ---: |
| Homepage initial JavaScript | 157,758 B | 153,321 B |
| Homepage initial CSS | 20,759 B | 23,844 B |
| Homepage inlined CSS | 20,666 B | 23,722 B |
| All CSS | 32,197 B | 35,282 B |

Mobile Lighthouse on loopback measured 92 performance, 100 accessibility,
100 best practices and 100 SEO on the homepage. LCP was 2.97s, above the
2.5s target. CLS was 0.011 and TBT was below 1ms. The feature page used as a
control scored 98 performance and 100 in the other categories, with 2.18s LCP.

The full portal verifier still timed out at the baseline sign-up step. It skips
the required account-type choice. The guarded loopback keyboard checks passed.

## Stage 8 verification

The six feature pages keep their original headings, introductions, example links,
answers and related destinations. Their answers are now all visible in the initial
HTML. Policy text matches Stage 7 and the contents links come from existing
headings. Public titles, descriptions, canonical URLs, robots metadata, social
metadata and JSON-LD match Stage 7.

Chrome checked native related-card transitions, sticky policy contents, keyboard
anchor navigation, reduced motion, and a synthetic account-area 503 with its
support reference. JavaScript-disabled checks covered the feature pages, policy
pages, maintenance and the server-rendered error page. The static-host 404 keeps
its existing client-rendered fallback. The 11 redesigned screens were captured
at 375px, 768px, 1280px and 1440px in both themes.

Mobile Lighthouse measured 98 performance, 100 accessibility, 100 best practices
and 100 SEO on the court bundle feature page, with 2.25s LCP and zero CLS or TBT.
The homepage scored 92 performance and 100 in the other categories, with 2.97s
LCP. Initial CSS gzip measured 24,376 B on the homepage, 21,569 B on the court
bundle page and 21,540 B on Privacy, within the 24 KiB limit.

The full portal verifier still stops at its baseline sign-up step because it
skips the required account-type choice. The guarded public and dashboard keyboard
checks passed.

## Stage 9 recheck

The [final report](ui-redesign/final-report.md) records the guarded browser runs,
production asset budgets, remaining captures and exceptions. The final replay
passed the current account-type and confirmation-code flow, password recovery,
desktop consent, staff actions, customer installer and membership flows, support
replies, workspace creation and password changes.

The shared licence component was checked against baseline source and exercised
through grant, review, edit, revision and revocation on an unused synthetic firm.
The report tabs, range controls, and device filtering were exercised in the
browser. Chart and report states that require populated production telemetry
were checked through the existing tests and component source. Field labels,
validation and select navigation were exercised in auth and staff forms,
including Escape and restored focus. Clearable and disabled select states were
checked in source.

Checked boxes record preservation verified by browser replay, source review or
existing tests. The payment and external-provider paths, rare empty or failure
states, and other branches without representative fixture data were checked
in source.

## Sign-up and mobile performance follow-up

The tracked verifier passed all 19 groups on the guarded loopback. It exercised
public and invited account creation, email confirmation, resend and recovery,
staff/customer access, installer handoff, ownership transfer and support.
The [final report](ui-redesign/final-report.md#follow-up-verification) records the
updated evidence and the matching public metadata and content.
