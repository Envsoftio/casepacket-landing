# CasePacket: pricing, prepaid payments and referral proposal

**Proposal, 7 December 2026, brought in line with the Codex prompt on 11 December 2026.** The seat-limit fix (section 2, item 4) is committed. Everything else is built from the Codex prompt, `/Users/vishnu/Work/CasePacket/PROMPT_PRICING_PAYMENTS_REFERRALS.md`. This document explains the reasoning; the prompt has the exact build steps and wins where the two differ. It covers:

1. A review of the current checkout code, and what to change before live sales.
2. How firms are onboarded, and how team changes mid-term work.
3. Launch prices for the Indian advocate market, with junior, student and bar association offers.
4. A referral policy for advocates.
5. Ways to make CasePacket spread among advocates.

Owner decisions this builds on (7 December 2026):

- **No subscriptions or AutoPay.** Customers buy a one-time pass.
- **Keep any term from 1 to 12 months**, as the portal allows today.
- **Solo advocates can't add seats for now.** A solo who needs colleagues creates a separate firm account.
- **Launch with low prices**, because a new product is hard to sell at first. The launch, standard and junior price books in section 6 were approved as listed on 11 December 2026.
- **Run the junior, student and bar association offers from launch**, not later.
- **Development mode, no real users yet.** No backward compatibility with installed desktops or old API shapes is needed.
- **Payment happens on our website**, in Razorpay Standard Checkout opened from an order our backend creates. The backend verifies each payment and handles webhooks (section 2, item 5).
- **The business is GST-registered**, so the portal issues GST tax invoices and credit notes itself (section 2, item 5).
- **No refunds on purchases** (10 December 2026, confirmed 11 December 2026). Passes and seats can't be refunded once bought, for any reason. The free trial is the way to try first (section 5).
- **Billing details are shown on the customer dashboard**, with the payment history and invoices (section 2, item 5).
- **Razorpay keys come later.** The owner adds the Razorpay keys after the code is built; until then everything runs in test mode with recorded fixtures.
- **Admins control coupons and the referral programme.** Coupons support rupees off, percent off or bonus days, with plan, term, audience and first-or-renewal rules, per-account and total limits, batch single-use codes and reports. Referral values (days, trial length, release delay, yearly cap, review threshold) are admin settings, versioned per attribution. The Codex prompt (`/Users/vishnu/Work/CasePacket/PROMPT_PRICING_PAYMENTS_REFERRALS.md`, Phases 7 and 9) has the full list.

Tax and Bar Council points below are a product view, not legal or tax advice. Have a CA and an advocate confirm them before launch.

---

## 1. What exists today

The portal already sells one-time prepaid access, not a subscription. That fits the owner's decision well.

| Area | Current behaviour | Where |
|---|---|---|
| Checkout | A Razorpay **Payment Link** for the exact total. `accept_partial: false`. Expires after 30 minutes. Test keys only (`rzp_test_`). | `server/utils/razorpay-payment-links.ts` |
| Price | A plan's monthly price × months, minus a percentage from the `prepaid_discount` table: 5% at 4+ months, 10% at 6+, 15% at 12. | `shared/utils/prepaid-pricing.ts`, `drizzle/0012_managed_prepaid_discounts.sql` |
| Plans | Solo ₹499 a month (personal). Chamber ₹349 a month per device, minimum 3. | `drizzle/0009`, `0010`, `0014` |
| Terms offered | Any whole number of months from 1 to 12. | `licence-purchases.ts:90`, `billing.vue:30` |
| Coupons | Fixed-rupee codes with plan, term, audience, first-purchase or renewal, dates and a redemption cap. The better of coupon or prepaid discount wins. They don't stack. | `server/utils/coupon-offers.ts` |
| Confirmation | Webhook `payment_link.paid`, plus a check when the buyer returns to the billing page. Both re-read the link from Razorpay and check amount, currency and a captured payment. | `licence-purchases.ts:395-421` |
| Access | A verified payment creates a `licence_term` (source `purchase`). Paying early stacks the new term after the current paid-through date. After a lapse the term starts at payment. An overlapping staff grant is ended. | `licence-terms.ts:65-140` |
| Desktop | Signed grant, valid up to 14 days offline, capped at the term's end. | `desktop-licence.ts:96` |

**Already done well:** server-side quoting with a plan-revision check, one open purchase per account, idempotent term creation (`ON CONFLICT(purchase_id)`), raw-body webhook signature check, a coupon reservation held inside the purchase transaction, and early-renewal stacking.

---

## 2. Gaps and fixes in the payment system

### P0: before taking live payments

1. **Keep any term from 1 to 12 months.** No change to `licence-purchases.ts:90` or the dropdown in `billing.vue`.

2. **Replace percentage discounts with a 12-row price book.** Store an exact GST-inclusive price for each month count, 1 to 12, for each plan and each of two books (`launch` and `standard`), in a `licence_plan_price` table: `plan_id, price_book, access_months, total_paise`, unique on the first three. Editing prices bumps the plan revision, so open quotes fail. The full tables are in section 6.
   - The current percentage tiers give untidy totals, such as ₹5,089.80 for 12 months.
   - With a price book, the quote, the invoice and the public pricing page all show the same number.
   - When staff save prices, check that a longer term never costs more in total and never costs more per month.
   - Retire `prepaid_discount` and its editor.

3. **Fix Solo buying a 2-seat term.** Solo has `minimum_devices = 2` (meaning two computers), and personal checkout forces `quantity = minimum_devices`. `verifiedPurchaseTerm` copies that quantity into `licence_term.seat_quantity`, so a Solo purchase creates a 2-seat term. A staff grant for a personal account must have exactly 1 seat (`changeLicenceTerm`). Rename `minimum_devices` to `minimum_seats`: Solo 1, Chamber 2. Personal purchases get exactly 1 seat. The 2-computers-per-seat limit stays where it is today, in `licence-computers.ts`. Chamber is sold per advocate seat, not per device, as the licensing PRD already says.

4. **Stop firms using more seats than they paid for. Fixed on 7 December 2026 and committed.**

   The bug: the desktop checked only that a person had a seat assignment, never that the number of assignments fit the paid seat count. A firm with 5 people assigned could renew for 2 seats and all 5 kept working.

   What changed:
   - **Grant check.** A new helper, `seatWithinCapacity` in `licence-terms.ts`, is called from `issueDesktopLicence`. When more people hold seats than the current term pays for, the people assigned earliest keep access. Anyone beyond the paid count is refused with `no_seat` until an owner or admin removes the extra seats.
   - **Seat panel.** `LicenceSeats.vue` warns owners and admins when seats in use exceed the licence: "Remove N to choose who keeps access".
   - **Checkout.** `billing.vue` now warns about a smaller renewal for purchased terms and for lapsed accounts, not only for staff-granted terms. It says who will lose access, and when.
   - **Test.** `tests/desktop-licence.test.mjs` has a new test, "seats beyond the paid quantity lose desktop access". It fails on the old code and passes on the fix. The full suite (105 tests) and `nuxt typecheck` pass.

   Checkout is deliberately **not blocked**. A firm renewing early for fewer seats would otherwise have to remove people today, while its larger current term still has months to run. The grant check enforces the limit on the day the smaller term starts.

5. **Take payment on our website and issue our own GST invoices (owner decision, 7 December 2026).** Replace Payment Links with **Razorpay Standard Checkout**: the checkout window opens on the billing page, so the customer never leaves CasePacket.
   - **Order first.** The server creates the purchase and a Razorpay order (receipt = purchase ID) and gives the browser only the order ID, amount and public key.
   - **Verify on the server.** After payment, a verify route checks the signature against the stored order ID, fetches the payment from Razorpay, captures it if it's only authorised, and applies the term once. A signature alone never grants access.
   - **Webhooks as the safety net.** `order.paid`, `payment.captured`, `payment.authorized`, `payment.failed`, refund and dispute events, each stored once by `x-razorpay-event-id`. The handler replies within 5 seconds, because Razorpay retries for 24 hours and then disables the webhook.
   - **GST invoices from the portal.** The business is GST-registered, and Razorpay's docs say "You cannot create GST compliant invoices using APIs". So the portal issues them: consecutive numbers per financial year (at most 16 characters, for example `CP/26-27/000123`), seller GSTIN and SAC, buyer details and optional GSTIN, place of supply, CGST plus SGST or IGST back-calculated from the GST-inclusive price, a PDF on demand, and credit notes when money for an invoiced purchase goes back (a lost dispute).
   - **Billing details on the dashboard:** name, email, phone, address and state, plus an optional GSTIN and business name. Required before the first checkout. Owners and billing managers see and edit them on Plans & billing, in this order: current pass, buy or renew, billing details, payment history (date, pass, amount, status, payment method such as UPI or a card's last 4 digits, invoice link), then invoices. Edits apply to future invoices only.
   - **No-refund notice before Pay:** "Passes can't be refunded. Try the free trial first.", with an unticked box the buyer must tick. The acceptance time and policy version are stored on the purchase.
   - **CA check** before live payments: invoice format, SAC, rounding, and whether e-invoicing applies.

6. **Run a scheduled reconciler.** Today a payment is confirmed only by the webhook, by the buyer returning to the billing page, or by the buyer clicking Check. If the webhook fails and the buyer closes the tab, the purchase stays pending. Add a Netlify scheduled function every 10 minutes, like `netlify/functions/ai-reporting-retention.mts`. It should fetch each pending purchase's order payments from Razorpay, apply captured ones, capture authorised ones, retry webhook events that didn't finish, and expire purchases with no payment after 30 minutes.

7. **Hold orphan payments instead of ignoring them.** `reconcilePaymentWebhook` only looks up `status = 'pending'` (`licence-purchases.ts:413`). If Razorpay reports a paid link for a purchase already marked `expired`, the code returns `{received: true}` and nothing happens. The customer has paid and has no access. With orders this matters more, because a Razorpay order stays open after our purchase expires. Apply a late payment automatically when no later purchase for the account was paid; otherwise record it as `needs_review` and alert staff, who apply the term or return the payment. The billing architecture document already requires this.

8. **Handle disputes and return payments that bought nothing.** There are no purchase refunds.
   - **Return payment:** a staff action, only for a second capture on one order or a late payment that couldn't be applied. It refunds the full amount through Razorpay's refund API and never touches a term. A failed return alerts billing staff.
   - **A refund made from the Razorpay Dashboard** on an applied payment goes to staff review; access doesn't change automatically.
   - **Disputes:** flag the purchase and keep access. Give staff an evidence summary (purchase, no-refund acceptance, invoice, activation dates). A lost dispute revokes the term and issues a credit note.

   A dispute reverses any pending referral reward. Local matters stay readable, as the PRD requires.

9. **Show exact access dates before payment.** The quote has amounts but no dates. Return `startsAt` and `endsAt` from the server, using the same `preparePurchaseTerm` logic, and show them: "Access from 7 Mar 2027 to 7 Mar 2028". This matters most for early renewals, where the term starts in the future.

10. **Update the legal and public pages.** The refund policy (`content/legal/refund-policy.md`, updated 8 December 2026) no longer mentions subscriptions, but it still promises a refund of unused time when we end someone's access, and general refund remedies. Revise it into a no-refund policy for one-time passes at the same URL (section 5). Razorpay's live-mode review also needs pricing visible without signing in. Publish a public `/pricing` page with GST-inclusive prices; Consumer Protection rules expect the total, tax-inclusive price.

### P1: soon after launch

11. **Send renewal reminders.** With no AutoPay, every renewal depends on a reminder. Email at 7 days before expiry, 1 day before, on the expiry day, and 3 days after. `lib/mail.ts` already sends account email. Opt-in WhatsApp reminders are worth adding later; Indian advocates read WhatsApp far more than email.

12. **Add a 3-day renewal grace period.** Today the desktop grant ends exactly at the term's end (`desktop-licence.ts:96`). Locking an advocate out the night before a filing is the worst possible experience. Give 3 days of full access with a "Renew now" banner, then switch to read-only.
    - A renewal paid during the grace period starts at the old end date, so the grace days are paid for and can't be gamed.
    - A renewal paid after the grace period starts at payment, as now.

13. **Let buyers change plan.** An open purchase blocks a new one for up to 30 minutes. Add a "Change plan" action that marks the purchase abandoned and frees any coupon or referral reservation. Razorpay orders can't be cancelled, so a payment that still arrives on the old order is handled as a late payment (case 7).

14. **Keep trial days when buying during the trial.** At present a purchase during the trial starts at payment, and the rest of the trial is lost. Start the paid term at the later of payment or trial end, and say so: "Buy now and keep your remaining trial days". This encourages buying during the trial.

15. **Cap prepaid future access at 24 months.** Stacking is unlimited today. A cap limits dispute exposure and stops buyers stockpiling several annual passes just before a price rise.

16. **Firm seat changes.** Today a mid-term firm purchase stacks a whole new term after the current one (`licence-terms.ts:82`), so there's no way to add a seat now. Section 4 has the full design.

17. **Detect duplicate captures.** If two payments are captured on one order, for example from two tabs, only one can be applied. The second is the customer's money with no access. Flag any order with more than one captured payment for staff, who return the extra payment.

---

## 3. Payment flow cases and how to handle them

| # | Case | What the customer sees | What the system does |
|---|---|---|---|
| 1 | Pays in the checkout window | "Confirming payment…", then the new end date and **Download invoice** | Verify route checks the signature, fetches the payment from Razorpay, applies the term once and issues the GST invoice; the webhook does the same if it arrives first |
| 2 | Pays, closes the tab, webhook lost | Access appears within about 10 minutes | Scheduled reconciler confirms it (new) |
| 3 | Payment declined or failed | Razorpay's reason, and **Try again** in the same checkout | The order stays open and accepts another attempt. The failure is recorded. No access change |
| 4 | UPI or bank still pending | "We're confirming your payment. Don't pay again." | Webhook or reconciler applies it when it's captured. An authorised payment is captured by us, or Razorpay refunds it after 3 days |
| 5 | Closes the checkout window | **Resume payment** within 30 minutes, or **Change plan** | Purchase expires or is abandoned locally (orders can't be cancelled). Coupon and referral reservation released |
| 6 | Charged twice | The extra payment returned, with an email | Second capture on one order flagged; staff return it and it's audited. Not a purchase refund (new) |
| 7 | Paid, but our record had expired | "We received your payment. Activating…" or a support reference | Applied automatically if no later purchase was paid; otherwise held as `needs_review` for staff to apply or return (new) |
| 8 | Renews early | "Access from {current end} to {new end}" | Stacks after paid-through (already works) |
| 9 | Renews within the 3-day grace | Continuous access, no gap | Term starts at the old end (new) |
| 10 | Renews after lapse | Starts today | Term starts at payment (already works) |
| 11 | Buys during the trial | "Your trial days are kept" | Term starts at trial end (new) |
| 12 | Staff grant active when paying | Purchase dates shown | Staff grant ended, or purchase deferred (already works) |
| 13 | Plan price changes while checkout is open | Pays the quoted price | Purchase keeps its price snapshot (already works) |
| 14 | Firm adds a seat mid-term | "₹X today, ends on {current end}" | Prorated seat add-on ending with the current term (new, section 4) |
| 15 | Firm wants fewer seats | Applies at the next renewal | Checkout isn't blocked. On the day the smaller term starts, seats beyond the paid count lose desktop access, most recently assigned first, until the owner removes the extra seats (already works, section 2 item 4) |
| 16 | Solo wants a colleague on CasePacket | Create a firm account and buy firm seats there. The personal pass keeps running | No added seats on personal accounts for now (section 4) |
| 17 | Asks for a refund | "Passes can't be refunded", with help to get the app working | No refund. Support case opened; staff may add up to 30 goodwill days instead (Codex prompt Phase 4) |
| 18 | Chargeback or dispute | Access continues while it's open | Purchase flagged; staff submit the evidence summary. Term revoked and credit note issued if the dispute is lost (new) |
| 19 | Wrong account bought | Support moves it | Staff move the purchase to the right account, with an audit record. Only personal to personal or firm to firm; the invoice stays as issued (Codex prompt Phase 4) |
| 20 | Wrong billing details | Correct them for future invoices | Billing profile edit applies to future invoices. Issued invoices are never edited; staff handle any correction with the CA (new) |
| 21 | Expires during a bundle build | Build finishes, then read-only | Desktop checks at the start of each protected operation (PRD §7) |
| 22 | Foreign card | Not accepted at launch | Keep international payments off in Razorpay. India only |

---

## 4. Firm onboarding and team changes

### How it works today

| Area | Today | Where |
|---|---|---|
| Accounts | A *Just me* sign-up gets a personal account; a *My chamber or firm* sign-up gets only the firm, with no personal account (8 December 2026). A personal account holds one seat and can't have members; the membership API returns 404 for personal accounts. | `lib/customer-accounts.ts`, `server/api/membership/[...path].ts` |
| Firms | A firm is a separate organisation account. Its creator is the owner and invites people by email as admin, billing manager or member. Invitations last 7 days. | `server/api/membership/[...path].ts` |
| Seats | Bought on the firm's billing page. After a person accepts, the owner or an admin assigns them a seat by hand. The desktop refuses a member without a seat (`no_seat`). Removing a member frees their seat. | `changeOrganisationSeat` in `licence-terms.ts`, `desktop-licence.ts` |
| Trial | Built 8 December 2026: a firm trial covers the owner plus up to 2 members for 7 days, from when the first of them opens the desktop. Members are tracked in `account_membership.trial_joined_at`. A used personal trial doesn't block joining a firm trial. | `desktop-licence.ts`, `licence-trials.ts` |
| Adding seats mid-term | Not possible. A purchase made while a paid term runs starts after that term ends. | `licence-terms.ts:82`, `billing.vue` |
| Solo to firm | No path. Paid days stay on the personal account, and the new firm must buy its own term. Staying this way for now. | — |
| Seat limit | Enforced at grant time since 7 December 2026: seats beyond the paid count are refused, most recent assignment first (item 4 in section 2). | `desktop-licence.ts`, `licence-terms.ts` |

### Solo advocates: no added seats for now

A personal account keeps exactly one seat. A solo advocate who needs colleagues creates a separate firm account and buys firm seats there. Their personal pass keeps running until it ends, and the desktop uses whichever workspace has access. A self-serve upgrade from personal account to firm is out of scope for now.

### Firm onboarding in the dashboard

1. **Sign-up asks "Who is CasePacket for?"**, with two answers: *Just me* or *My chamber or firm* (built 8 December 2026). The firm is created after email verification. Still to build: turn the overview's "Get your chamber started" block into a setup checklist, with each item marked done from real data:
   - Billing details
   - Invite your team
   - Start the firm trial, or buy seats
   - Download the desktop app
2. **Firm trial** (built 8 December 2026). 7 days for the owner and up to 2 other people, so a senior can let the juniors who actually make the bundles test it. Members join when they first open the desktop while the trial runs.
3. **Invite with a seat.** The invitation form gets a **Give a CasePacket seat** option, ticked by default while a seat is free. The seat is held while the invitation is pending and assigned the moment the person accepts. A revoked or expired invitation frees it. Today this takes two visits: invite, wait for them to accept, then come back and assign.
4. **People without a seat are free.** Clerks and office managers can be billing managers or members with no seat, and pay nothing. Say this on the invitation form.
5. **Members know the next step.** Invitation email → sign up with that email → accept → download link → the desktop opens the firm workspace, because that's where they have a seat.
6. **Ask for a seat.** A member without a seat sees "Ask {owner} for a seat" in the desktop app and the portal. The owner and admins get an email with two actions: **Give a free seat** or **Add a seat for ₹X**.
7. **One Team page.** Today members and seats are separate panels on the Members and Overview pages. Merge them into one list with name, role, seat, computers, last active and actions.

### Team changes mid-term

| Situation | What the owner sees | Rule |
|---|---|---|
| New person, and a seat is free | Assign, ₹0 | Already works |
| New person, no free seat | "Add 1 seat: ₹X today, ends {current end date} with the rest" | Prorated seat add-on (below) |
| Someone leaves | Remove them; their seat is free at once and can go to someone else at ₹0 | Already works. Their computers lose access at the next online check, and offline access ends when their grant expires, at most 14 days later |
| Move a seat to another person | Allowed | Over any 30 days, seat moves can't exceed the number of seats. This stops one seat rotating among many juniors. Support can override |
| Fewer seats wanted | "Applies at your next renewal" | No mid-term refunds for unused seats. At renewal the owner picks who keeps a seat before paying |
| Renewal | "Renew all N seats for M months", one date for the whole firm | Add-ons end with the main term, so the firm has a single renewal date |
| Member already has their own Solo pass | They keep using it; the firm can wait until it ends before giving them a seat | The desktop uses whichever workspace has access. Moving their days into the firm is staff-assisted in v1 |
| Firm pass expires | 3 days' grace, then read-only for everyone | Seat assignments are kept, so renewing restores everyone without reassigning. Already works |
| Owner leaves | Transfer ownership first | Already works |

### Pricing a seat added mid-term

- **Formula:** price per seat per day = what the firm paid per seat for the current term ÷ days in that term. Charge that × days left × seats added, rounded up to the rupee.
- **Example:** a firm bought 3 seats for 12 months at ₹2,499 each, and adds a 4th seat with 146 days left. ₹2,499 ÷ 365 × 146 = **₹1,000**.
- If the current term is a staff grant, which has no price, use the Chamber list price for a term of the same length.
- If the firm has already paid for a future term by renewing early, the quote gets a second line adding the seat to that term at its own price. Otherwise the seat would drop off on the renewal date.
- Each add-on is its own purchase, with its own invoice.

### Data changes

| Change | Detail |
|---|---|
| Seat capacity | The paid seat count at any moment is the sum of `seat_quantity` over all active terms. A seat add-on is its own `licence_term`, starting at payment and ending with the main term. Replace the uses of `currentLicenceTerm(...).seatQuantity` with a `currentSeatCapacity` helper. |
| `licence_purchase` | Add `kind` (`term` or `seat_addon`) and `parent_purchase_id`. Add-ons skip the stacking in `preparePurchaseTerm`. |
| `organisation_invitation` | Add `reserves_seat`. Assign the seat in the same transaction as acceptance. Count pending reservations against capacity. |
| Desktop grant | Done: assignments beyond the paid seat count are refused. Capacity should become the sum across active terms once seat add-ons exist. |
| Firm trial | Done (8 December 2026): up to 3 people, tracked in `account_membership.trial_joined_at`. |
| Chamber plan | Price per advocate seat, minimum 2. Today it's priced per device, minimum 3. |

---

## 5. Refund policy: no refunds on purchases

Owner decision, 10 December 2026, confirmed 11 December 2026: **passes and seats can't be refunded once bought, for any reason.** This includes unused time, unused seats and early renewals. The owner chose this over a "no change-of-mind refunds" rule that would have kept refunds for legal or our-fault cases.

- **Try first.** The free trial (7 days, or 14 with a referral) is how advocates check that CasePacket works for them. Make it easy to start, and remind trial users before it ends.
- **Say it before payment.** Next to Pay: "Passes can't be refunded. Try the free trial first." with a link to the policy, and an unticked box the buyer must tick. Store the acceptance time and policy version on the purchase, and repeat the line in the confirmation email. Pre-ticked boxes or hidden terms would count as dark patterns.
- **Money that bought nothing is returned.** A second payment captured on the same order, or a late payment that couldn't be applied, goes back in full. That isn't a purchase refund, and keeping it would invite chargebacks.
- **Expect more chargebacks.** A no-refund policy pushes some unhappy buyers to their bank. Keep evidence ready: the acceptance record, the invoice, and desktop activation and refresh dates. Only a lost dispute revokes a term.
- **Goodwill without refunds.** When support can't fix a problem quickly, staff can extend access with extra days instead of returning money: 1 to 30 days a grant, with `super_admin` needed past 60 days a year for one account (Codex prompt Phase 4; the limits are defaults to confirm).
- **Legal check.** Consumer protection law can still give a buyer a remedy when a service doesn't work as described. Ask an advocate to confirm the policy wording and the checkout notice.

---

## 6. Launch prices for the Indian market

### Reference points

| Product | Indian price | Notes |
|---|---|---|
| Lawyer Diary Pro | ₹150 a month, ₹1,500 a year | Case diary app |
| Legal Diary | ₹999 a month, ₹5,999 a year (Basic) | Case diary app |
| CaseLinx Solo | ₹399 a month | Cloud case diary |
| Adobe Acrobat Standard | ₹477.90 a month incl. GST (annual plan) | General PDF tool |
| Adobe Acrobat Pro | About ₹6,300 a year (introductory) to ₹10,500 a year, prepaid, incl. GST | General PDF tool |
| Manupatra Starter, Core | ₹14,250 and ₹25,700 a year + GST | Legal research |

CasePacket is built for Indian court bundles: pagination, index, bookmarks, OCR and preflight checks, all processed on the computer. But it's a new product, Indian advocates are very price-sensitive, and many make do with free PDF websites or a clerk. **At launch, price for adoption, not margin.** Raise prices for new customers once advocates know the product, and protect early buyers with a price lock (below).

Launch price rules:

- The **annual pass stays under ₹3,000**, about ₹8 a day. That's below most paid case-diary apps and far below Acrobat.
- The **1-month pass is ₹399**, low enough to buy for a single filing.
- Use round Indian price points: ₹399, ₹999, ₹2,999.

### Launch price book: every term from 1 to 12 months (GST included)

- **Solo:** one advocate on two computers.
- **Chamber:** priced per advocate seat, minimum 2 seats.
- **Junior:** the Solo licence at half price, for verified advocates enrolled 3 years or less.

| Months | Solo | Solo per month | Chamber per seat | Chamber per seat per month | Junior |
|---|---|---|---|---|---|
| 1 | **₹399** | ₹399 | **₹349** | ₹349 | ₹199 |
| 2 | ₹749 | ₹375 | ₹649 | ₹325 | ₹369 |
| 3 | **₹999** | ₹333 | **₹899** | ₹300 | ₹499 |
| 4 | ₹1,299 | ₹325 | ₹1,149 | ₹287 | ₹649 |
| 5 | ₹1,549 | ₹310 | ₹1,399 | ₹280 | ₹769 |
| 6 | **₹1,799** | ₹300 | **₹1,599** | ₹267 | ₹899 |
| 7 | ₹2,049 | ₹293 | ₹1,799 | ₹257 | ₹1,019 |
| 8 | ₹2,299 | ₹287 | ₹1,999 | ₹250 | ₹1,149 |
| 9 | ₹2,499 | ₹278 | ₹2,149 | ₹239 | ₹1,249 |
| 10 | ₹2,699 | ₹270 | ₹2,299 | ₹230 | ₹1,349 |
| 11 | ₹2,899 | ₹264 | ₹2,399 | ₹218 | ₹1,449 |
| 12 | **₹2,999** | ₹250 | **₹2,499** | ₹208 | **₹1,499** |

In every column the total rises with more months and the price per month falls. The 12th month adds only ₹100 for Solo and Chamber: "12 months for ₹100 more than 11".

For 10 or more seats, staff send a quote; the enterprise flow is already in the architecture document. In Indian chambers, juniors and clerks often prepare the paper books while the senior pays. Market Chamber to seniors as "seats for your juniors".

### What you keep (illustrative)

For a ₹2,999 annual Solo pass:

- GST included in the price: ₹457
- Taxable value: ₹2,542
- Razorpay fee at about 2% plus GST on the fee: ₹71

That leaves about ₹2,471, or ₹206 a month. A ₹399 monthly pass leaves about ₹329. Check current Razorpay rates; UPI may cost less.

### Founding advocate price lock (instead of a discount)

The prices are already low, so don't add a discount on top. Promise to keep them.

- **Promise:** everyone who buys before **31 March 2027** keeps launch prices on every renewal, as long as they renew within 30 days of their pass ending.
- **New customers from 1 April 2027** pay standard prices: Solo ₹599 for 1 month up to ₹4,999 for 12; Chamber ₹499 up to ₹3,999 per seat; Junior ₹299 up to ₹2,499. The full standard book is in the Codex prompt (Phases 1 and 8), approved 11 December 2026.
- **Why it works:** it gives a real reason to buy and to tell colleagues now ("prices go up in April"), and it keeps early adopters loyal.
- **Honesty:** only announce the April increase if it will really happen. False urgency is a dark pattern under the CCPA's 2023 guidelines.
- **Code:** `CASEPACKET_LAUNCH_PRICES_END` sets the cut-off date. An account whose first purchase is paid before it gets `customer_account.launch_price_locked_at`, and keeps the `launch` book on purchases that start within 30 days of its last paid access. Each purchase stores the book it used in `licence_purchase.price_book`.

### Offers that run from launch

**Junior advocate pass (half price, shown in the Junior column above)**

- **Who qualifies:** advocates enrolled within the last 3 years.
- **Verification:** upload the State Bar Council enrolment certificate or ID card in the portal. Staff approve within one working day from the internal customer page. Keep only the enrolment number, the State Bar Council and the enrolment date, and delete the uploaded image after review.
- **How long:** any term, renewable at the junior price until the 3rd anniversary of enrolment.
- **Code:** a separate `launch-junior` personal plan, shown only to accounts with `junior_until` in the future.
- **Why:** juniors make most of the bundles, earn the least, and spread tools through bar WhatsApp groups and when they move chambers.

**Law student pass (free)**

- **Who qualifies:** law students, verified with a college ID or a letter from the college.
- **What they get:** 6 months on one computer, renewable while enrolled.
- **Footer:** exports carry a small line, "Prepared with a CasePacket student licence. Not for court filing." It stops practising advocates using student passes, and it shows the product to moot court judges and opposing teams.
- **Code:** a desktop export change and a `student` grant kind.

**Bar association offer**

- **Member code:** 20% off any Solo or Chamber term for members, one code per association, using the percent-off coupons the Codex prompt adds (Phase 7).
- **Free library licence:** 2 free seats, through a staff-granted annual term, for the association's library or bar-room computers. Advocates see it in daily use.
- **No commission** to the association or its office bearers.

**Combining offers:** only one price reduction applies per purchase (junior price, bar code or another coupon), and the lowest price wins. Referral bonus days and the founding price lock always apply on top.

**What to measure:** trial-to-paid conversion and how many renew in month two, by offer. Review prices after the first 200 paid customers.

## 6A. Cloud AI pricing: a separate, later project

Cloud AI pricing (an optional add-on counted in cloud pages) is in `docs/cloud-ai-pricing.md`. It is **not part of this proposal's build**: the pricing, payments and referral work here is implemented first, on its own, and Cloud AI follows later as its own project (`PROMPT_CLOUD_AI.md`).

---

## 7. Referral policy: "Give a month, get a month"

### Why free months instead of rupees

The licensing PRD's current idea is "give ₹100, get ₹100". Switch to **bonus access days** instead.

- **It's big enough to act on.** ₹100 is about 3% of a ₹2,999 annual pass, too little for an advocate to bother recommending. "One month free" feels generous and costs CasePacket no cash.
- **Bar Council rules.** BCI Rule 36 bars advocates from advertising or soliciting work, and Rule 47 bars them from personally carrying on a business. A cash commission or affiliate payout could look like a side business. Free use of a tool the advocate already uses is much easier to defend. Never pay cash, and never allow withdrawal or transfer.
- **Tax.** A benefit given to a professional in the course of their profession is subject to TDS once it passes ₹20,000 in a financial year (section 194R of the old Act; check the matching provision in the Income-tax Act 2025). Capping rewards at 12 months a year keeps each referrer around ₹3,000 to ₹4,800 at launch prices, well under that line.
- **GST.** Bonus days appear on the GST invoice as a separate ₹0 line. A cash payment to a referrer could be treated as a promotion service paid for by CasePacket. Days avoid that question.
- **It fits the code.** A reward is just another `licence_term`, stacked after paid-through, which the term logic already handles.

### The rules

| Friend's first purchase | Friend gets | Referrer gets |
|---|---|---|
| 1–2 months | +7 days | +7 days |
| 3–11 months | +30 days | +30 days |
| 12 months | **+60 days** | **+60 days** |

The short message to customers: *"Your colleague gets up to 2 months free. So do you."*

**Design rule: a reward is always worth less than the purchase that earns it.** Referring yourself with a second account therefore never pays. Paying ₹2,999 on a fake account to earn 2 months is a loss.

- **Who can refer:** any verified CasePacket user, on trial or paid. Juniors on trial are often the ones sharing.
- **Who counts as a new customer:** a person who has never had a paid term on any account and is not on a paid chamber's seat. They use the link, or enter the code at signup or checkout, before their first payment.
- **Attribution:** the link is remembered for 30 days. The first valid referrer wins, and the referrer is fixed at first payment. Codes are short and easy to say aloud, such as `CP-7KQ2M`, because advocates pass them on in person at the bar.
- **The friend's bonus** is added to their first pass at payment, and shows on the quote and as a ₹0 line on the GST invoice, for example "30 bonus days".
- **The referrer's reward** is released **14 days after the friend's payment**, which leaves time for early disputes and fraud checks. While pending it shows the expected release date. It's added after the end of the referrer's personal paid term. A referrer with no paid term keeps it banked, and it's applied to their first purchase. Banked rewards expire 12 months after release.
- **Annual cap:** 12 months of rewards per financial year (April to March).
- **Chambers:** a referred chamber's first purchase counts under the same table, by pass length. The reward is per purchase, not per seat. A chamber owner can refer other chambers.
- **What doesn't count:**
  - renewals
  - staff grants
  - disputed purchases
  - referring yourself
  - referring a member of a chamber you own or administer
  - matches on the referrer's payment instrument (UPI VPA or card fingerprint in the Razorpay payment) or desktop installation key
- **Abuse:** void the reward. After repeat abuse, disable the code. More than 3 referrals in 24 hours goes to staff review.
- **Stacking:** referral days stack with launch prices, the founding price lock, and any one price reduction (junior price, bar association code or another coupon). Student passes are free, so they don't earn rewards.

### Placement and messaging

- **After a successful export** in the desktop app, the moment the advocate is happiest: *"Bundle ready. Know a colleague still binding paper books? Give them a month free."*
- **A Refer page in the portal** shows the link, the code, a WhatsApp share button and a list of referrals. The list shows the friend's first name and a status (signed up, paid, reward pending, released) and nothing about their purchase.
- **WhatsApp message templates** in English and Hindi first, regional languages later.
- **No public leaderboards, testimonials or "top referrers" with advocates' names or photos.** Publishing them could expose those advocates to Rule 36 complaints.

### Data model sketch

| Table | Key fields |
|---|---|
| `referral_code` | `user_id` (unique), `code` (unique), `status`, `created_at` |
| `referral_attribution` | `referred_user_id` (unique), `referrer_user_id`, `code`, `source` (link or code), `attributed_at`, `locked_at` |
| `referral_reward` | `attribution_id` (unique), `purchase_id` (unique), `friend_days`, `referrer_days`, `status` (pending, released, reversed, void, expired), `release_at`, `applied_term_id` |
| `licence_purchase` | add `bonus_days`, `referral_attribution_id` |
| `licence_term` | allow `source = 'referral'` (CHECK constraint) |

Release, reversal and dispute handling all go through the same reconciliation path as payments, so a repeated event can't apply a reward twice.

### How to measure it

- Share of paid users who refer anyone
- Paid conversions per referrer
- Trial-to-paid rate for referred users compared with others
- Dispute rate of referred users
- Referral days given per retained buyer at month 13

---

## 8. Making CasePacket spread among advocates

### What shapes word of mouth for Indian advocates

- **Advocates trust other advocates.** Advice travels from seniors to juniors, across the bar room, and through bar association WhatsApp groups. Put CasePacket where those conversations already happen.
- **Juniors make most of the bundles,** and they move between chambers, taking their tools with them.
- **The bundle is seen by others:** the registry, opposing counsel and judges. But court filings must stay clean. **Put no visible CasePacket branding on anything filed in court.**
- **Advocates can't advertise their legal services** (BCI Rule 36), and the BCI warned in March 2025 against advocates' social-media promotion and influencer endorsements.
  - Don't publish advocates' names or photos as endorsements.
  - Don't pay practising advocates to promote CasePacket.
  - Anonymous quotes ("Advocate, Delhi High Court") are fine.
  - CasePacket can advertise itself.

### What to do from launch, in priority order

| # | Idea | Why it spreads | What it takes |
|---|---|---|---|
| 1 | **Free bundle checker on the website, no sign-up.** It checks a PDF for general problems: searchable text, bookmarks, page count, page sizes, file size and passwords. No court-specific rules until the owner supplies cited sources and an advocate approves them. It runs in the browser, so the file never leaves the computer. Each failed check says "CasePacket fixes this. Try it free for 7 days." | Registry objections for exactly these defects are a daily pain. A free tool gets shared in WhatsApp groups and shows up in search. | A Nuxt page using pdf.js. Register it as a feature page for SEO. |
| 2 | **Court format presets and guide pages.** One-click presets for each court's paper-book and e-filing format, plus a public checklist page per court, for example "Delhi High Court paper book format". | Advocates and clerks search for exactly this before filing. Each page leads to a trial. | Desktop presets; content pages under the existing SEO plan. The Codex prompt builds only the page template: nothing is published until the owner supplies sources and approval. |
| 3 | **Share after every export.** "Bundle ready: 340 pages with index and bookmarks in 9 minutes." A WhatsApp button shares an image card with the referral link. | Indian professionals share wins on WhatsApp status, and the card carries the "Give a month, get a month" offer. | The image is made on the computer and shows only page count and time, never matter names or contents. |
| 4 | **Referral programme** (section 7), with English and Hindi WhatsApp messages. | Turns each happy user into an invitation with a reason to act. | New tables and a Refer page (section 7). |
| 5 | **Juniors bring their seniors.** A junior on trial or the junior pass taps "Ask my senior for chamber seats". This sends a WhatsApp message with a one-tap link that creates the firm, invites the junior and opens checkout. The junior earns the referral reward when the chamber buys. | The junior is the user; the senior is the buyer. This links them. | A pre-filled firm-creation link plus referral attribution. |
| 6 | **Students and moot courts.** The free student pass, plus sponsorship of moot courts at NLUs and state law colleges: student licences for every team, a 20-minute session on compiling memorials and compendiums, and a free annual pass for the winning team when they enrol. | Students become juniors within a year or two, already using CasePacket. Each student export shows the footer to judges and other teams. | The student pass (section 6) and an events budget. |
| 7 | **Bar association workshops and library licences.** Free 45-minute "e-filing without objections" sessions at district bar associations, a live demo on a synthetic bundle, free library seats, and a member code. | One session reaches dozens of advocates at once, and the library computer keeps reminding them. | Someone to run sessions; the bar association offer (section 6). |
| 8 | **WhatsApp-first support and tips.** A WhatsApp Business number for support in business hours, and a WhatsApp Channel with weekly tips such as "How to clear a missing-bookmarks objection". | Fast, friendly support is what advocates tell each other about, and tips get forwarded. | A WhatsApp Business account and someone to answer. |
| 9 | **30-to-60-second before-and-after videos.** A pile of scanned PDFs becomes an indexed, bookmarked, paginated bundle. Hindi first, then Tamil, Telugu, Marathi, Bengali, Kannada, Malayalam and Gujarati subtitles. | Easy to forward. Shows the result in seconds. | Screen recordings made from synthetic matters only. |
| 10 | **A printed 2027 court diary for founding annual buyers.** CasePacket-branded, with e-filing tips. | It sits on court tables all year where colleagues see it, a familiar habit from Indian legal publishers. | Get printing quotes and check the cost against the ₹2,471 net from an annual pass. Limit it to the first 500 annual buyers. |
| 11 | **A trial that pays off in 2 minutes.** A synthetic sample matter in the app to build a first bundle immediately; Google or phone-OTP sign-up; 14-day trials for referred friends. | Referrals only work if a new user sees the value fast. | Desktop onboarding; check which sign-in methods Better Auth already supports. Not in the Codex prompt; sign-up currently uses an emailed 6-digit code. |

### Track where customers come from

- **Signup source:** record a first-party `signup_source` on each account: referral, checker, court page, bar code, moot, video or search. No third-party trackers.
- **Weekly:**
  - signups by source
  - trial-to-paid rate by source
  - invitations sent per active user
  - referred signups per invitation, multiplied out to give a viral factor. Aim for 0.3 or more in the first quarter.

### Avoid

- Visible branding on court filings.
- Leaderboards or testimonials that name advocates.
- Paying practising advocates to promote CasePacket.
- Fake deadlines.
- Sending WhatsApp messages from a user's account automatically. Every share is started by the user.

---

## 9. Decisions needed from the owner

Items marked **in the prompt** are built as described unless the owner changes them before Codex reaches that phase.

1. **Approved 11 December 2026:** the launch price book in section 6 (Solo ₹399 to ₹2,999; Chamber ₹349 to ₹2,499 per seat; Junior ₹199 to ₹1,499).
2. **Approved 11 December 2026:** the standard prices that follow. **In the prompt:** the founding advocate price lock; the cut-off date is set later with `CASEPACKET_LAUNCH_PRICES_END`.
3. **In the prompt (Phase 8):** the junior pass, the free student pass with its export footer, and the bar association member code and library seats.
4. **In the prompt (Phase 9):** the referral table, the 14-day release and the 12-month yearly cap.
5. **Decided:** no refunds on purchases, for any reason (10 December 2026, confirmed 11 December 2026). Ask an advocate to confirm the wording and the checkout notice.
6. **In the prompt (Phase 5):** the 3-day renewal grace.
7. **Firm trial built 8 December 2026. In the prompt (Phase 6):** invitations that hold a seat, and the limit on seat moves (no more moves in 30 days than there are seats).
8. **In the prompt (Phase 6):** daily proration for seats added mid-term, with all seats ending on one date. Chamber minimum drops to 2 seats.
9. **In the prompt (Phase 10):** signup source tracking, the bundle checker (general checks only), court page templates (unpublished), share-after-export and "Ask my senior for chamber seats".
10. **Decided 11 December 2026, in the prompt (Phase 4):** goodwill days and staff transfer of a purchase to the right account (cases 17 and 19). Confirm the goodwill limits.
11. The business is GST-registered (confirmed 7 December 2026), so the portal issues GST invoices. Supply the legal name, address, state and GSTIN as configuration. Ask a CA to confirm the invoice and credit-note format, the SAC, the rounding rule, whether e-invoicing applies, and the 194R-equivalent treatment of reward days. Ask an advocate to review the referral terms, the student footer and the growth plan against BCI Rules 36 and 47.
12. **Decided 14 December 2026:** Cloud AI is a separate project built after this one (section 6A points to `docs/cloud-ai-pricing.md`). Nothing in this proposal or its prompt builds Cloud AI.

## Sources

- Razorpay: [Standard Checkout integration](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/), [Orders API](https://razorpay.com/docs/api/orders/create/), [webhooks](https://razorpay.com/docs/webhooks/), [webhook validation](https://razorpay.com/docs/webhooks/validate-test/), [webhook best practices](https://razorpay.com/docs/webhooks/best-practices/), [capture settings](https://razorpay.com/docs/payments/payments/capture-settings/), [Invoices API](https://razorpay.com/docs/api/payments/invoices/), [pricing](https://razorpay.com/pricing/)
- [Adobe Acrobat India plans](https://www.adobe.com/in/acrobat/plans.html) and [special-offer terms](https://www.adobe.com/in/offer-terms/acrobat-special-offer.html)
- Manupatra: [Starter plan](https://www.manupatra.ai/subscription-plans/starter-plan.pdf), [Core plan](https://www.manupatra.ai/subscription-plans/core-plan.pdf)
- App Store listings: [Legal Diary (India)](https://apps.apple.com/in/app/legal-diary/id1498744129?l=hi), [Lawyer Diary Pro](https://apps.apple.com/us/app/id6756224476)
- [CaseLinx on GetApp](https://www.getapp.com/all-software/a/caselinx/)
- Income Tax Department: [Section 194R](https://www.incometaxindia.gov.in/w/section-194r)
- [BCI on legal advertising and influencer endorsements, March 2025 (Mondaq)](https://webiis10.mondaq.com/india/social-media/1603698/bar-council-of-india-cracks-down-on-legal-advertising-and-influencer-culture)
- Bar Council: [BCI Rule 47 summary](https://advocatetanmoy.com/an-advocate-shall-not-personally-engage-in-any-business-bar-council-of-india-rules-47-51/), [Rule 36 commentary (Bar & Bench)](https://www.barandbench.com/columns/lawyers-not-vendors-why-rule-36-still-matters-in-a-digital-india)
