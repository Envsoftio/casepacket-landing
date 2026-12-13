# CasePacket Cloud AI: add-on and cloud pages pricing

**Written 14 December 2026. A separate, later project.** Cloud AI is built only after the pricing, payments and referral project (`docs/pricing-payments-referral-proposal.md`, `PROMPT_PRICING_PAYMENTS_REFERRALS.md`) is complete. Nothing in that project builds Cloud AI. This document is the pricing spec for the Cloud AI project. The product spec is the CasePacket AI PRD Part D (`casepacket_app/CasePacket_AI_PRD_v0.4.md` §13), and the build prompt is `/Users/vishnu/Work/CasePacket/PROMPT_CLOUD_AI.md`, which wins where the two differ.

It builds on what the pricing project delivers: passes and price books, Razorpay Standard Checkout and webhooks, GST invoices, coupons, the junior and student passes, goodwill days and the referral programme.


**Decision (14 December 2026).**

- **Cloud AI** is an optional engine for every advocate on any computer. **Local AI stays the default and stays unlimited on every pass.**
- **Cloud AI is sold as an add-on to a pass,** counted in **cloud pages**.
- Product rules are in the CasePacket AI PRD, Part D (`casepacket_app/CasePacket_AI_PRD_v0.4.md` §13). Build steps are in `PROMPT_CLOUD_AI.md`.

## What a cloud page is

- **Counted:** one PDF page that Cloud AI reads.
- **Free:**
  - summaries, hearing briefs and synopses written from pages Cloud AI already read;
  - a page sent again;
  - a failed or cancelled request;
  - blank pages;
  - everything Local AI does.
- **Stay on the computer and use no pages:**
  - annexures, unless the advocate includes them;
  - locked matters, such as POCSO (AI PRD §13.5).

## Cost basis

- Cloud AI reads each page with two models and a referee (AI PRD §13.3). On CasePacket's measured workload (about 1,220 input and 570 output tokens a page), that costs **₹1.66–2.17 a page** at provider prices read on 13 December 2026 and ₹90 to the dollar.
- **Prices below are planned at ₹2.5 a page.** That leaves room for retries, Hindi and regional-language pages, exchange-rate moves and price changes. Gemini 3.8 Flash's 1 January 2027 price is already included.
- **These numbers need checking:** they are estimates until the live gate (AI PRD §13.4) measures real cost per page.
- **Gemini's charges arrive on the Google Cloud bill** and OpenAI's on the OpenAI bill. Both are part of the per-page cost above.

## Hosting cost

The relay runs on Google Cloud Run in Mumbai, checked against Google's price page on 14 December 2026.

- **How Google charges:**
  - Mumbai is in Google's lowest price group.
  - Cloud Run charges only while a request is being handled, and nothing while idle with minimum instances at 0.
  - **Free every month:** 180,000 vCPU-seconds, 360,000 GiB-seconds and 2 million requests.
- **Estimate.** This assumes 10 seconds of relay time per cloud page, with no overlap between advocates, so it's a worst case.

  | Cloud pages a month | Relay cost a month |
  |---|---|
  | Up to about 18,000 | ₹0 (free allowance) |
  | 50,000 | about ₹700 |
  | Each extra page | about 2 paise, about 1% of the AI cost |

- **Extras:**
  - **Secrets:** the 2 secrets are free; 6 are free each month.
  - **The relay image:** free up to 0.5 GB.
  - **Logs:** metadata only, so close to nothing.
- **Optional "always ready" instance:** avoids a few seconds of start-up after a quiet spell, for about ₹900 a month. Leave it off at launch.
- **Budget alert:** set a Google Cloud monthly budget alert, for example ₹3,000.

## Add-ons (GST included, monthly)

| Add-on | For | Cloud pages every 30 days | Price a month | Per page | With a 1-month pass |
|---|---|---|---|---|---|
| **Cloud 300** | Solo | 300 | **₹1,099** | ₹3.66 | ₹1,498 with Solo ₹399 |
| **Cloud 800** | Solo | 800 | **₹2,899** | ₹3.62 | ₹3,298 |
| **Junior Cloud 150** | Junior pass | 150 | **₹599** | ₹3.99 | ₹798 with Junior ₹199 |
| **Firm pool 1,000** | Chamber, shared by all seats | 1,000 | **₹3,599** | ₹3.60 | plus seats |
| **Firm pool 3,000** | Chamber, shared by all seats | 3,000 | **₹10,799** | ₹3.60 | plus seats |

300 cloud pages cover about 600 pages of filings, because annexures stay local. That is about two paper books, or one paper book and 40–60 orders.

**How the add-on works**

- **Buying it:**
  - It is bought with a pass, for the same months, or added during a pass.
  - Price = monthly price × months. There is **no multi-month discount on cloud pages**, because they cost CasePacket money every time they're used; the pass keeps its own discount.
  - Added mid-pass, it is charged for each 30-day period left, counting the current one, and the current period gets its full allowance.
- **Using the allowance:**
  - The allowance resets every 30 days from the pass start. **Unused pages don't roll over.**
  - The add-on ends with the pass. Cloud AI needs an active pass.
- **Firm pool:** shared by the firm. The owner can set a monthly cap for each member.

## Top-up packs (no add-on needed; valid 12 months)

| Pack | Price | Per page |
|---|---|---|
| 100 pages | **₹599** | ₹5.99 |
| 500 pages | **₹2,499** | ₹5.00 |
| 1,500 pages | **₹6,999** | ₹4.67 |

Packs cost more per page than add-ons, to nudge regular users to an add-on. A pass's 30-day allowance is used before top-up pages, and older top-up pages are used first.

## Free pages

- **Trial:** 50 cloud pages once per trial account. The existing one-trial-per-inbox rule applies.
- **Student pass:** 25 cloud pages once.
- **Goodwill:** support staff can add up to 50 pages per grant and 100 a year per account before `super_admin` approval. These are defaults the owner hasn't confirmed.

## Margins (no loss in any case)

- **Net revenue** = price ÷ 1.18 (GST) × 0.976 (Razorpay fee plus GST on the fee).
- **"Full use"** means every page is used.

| Product | Margin at full use, ₹2.5 a page | At full use, ₹2.17 a page | At 60% use, ₹2.5 a page | Breaks even at |
|---|---|---|---|---|
| Cloud 300 add-on alone | 17% | 28% | 50% | ₹3.03 a page |
| Cloud 800 add-on alone | 17% | 28% | 50% | ₹3.00 |
| Junior Cloud 150 alone | 24% | 34% | 55% | ₹3.30 |
| Firm pools alone | 16% | 27% | 50% | ₹2.98 |
| Top-ups | 35–50% | 44–56% | 61–70% | ₹3.86–4.95 |
| Solo 1 month + Cloud 300 | 39% | 47% | 64% | ₹4.13 |
| Solo 12 months + Cloud 300, per month | 33% | 42% | 60% | ₹3.72 |

- The add-on alone never loses money unless real cost passes about ₹3 a page. That is 40% above the planning figure and about 1.4 times the worst measured estimate.
- With the pass in the same purchase, margins stay at about 33–43%.

## Rules that protect margins

1. **Prepaid only.** At zero pages the desktop offers a top-up or Local AI. There are no overage bills.
2. **Coupons on cloud products are capped at 10%.**
   - The bar association's 20% code applies to the pass only.
   - Bonus-day coupons never add cloud pages.
3. **Referral rewards and goodwill days extend the pass only.** They never add cloud pages, and the Cloud AI project leaves the referral code unchanged.
4. **The founding price lock covers passes, not cloud products.** Cloud prices are reviewed each quarter, and a change applies only to new purchases.
5. **No refunds,** as for passes (`docs/pricing-payments-referral-proposal.md` section 5). Unused cloud pages expire. Checkout says so next to the no-refund notice: "Unused cloud pages expire and aren't refunded."
6. **Cost alarm.** The portal records the provider cost of every cloud request (metadata only). If the 30-day average passes ₹3 a page, it emails `super_admin` and shows a warning in the admin.
7. **Daily limit** against abuse: 1,000 cloud pages a day per account.

## Value for the advocate

- **Typical costs:**
  - A new 4-page order costs about ₹15 of allowance: directions read by two models, a hearing-brief update and computed deadlines.
  - A 300-page paper book uses about 150 cloud pages, about ₹550 on Cloud 300. A junior would take 4–6 hours to prepare that list of dates.
- **Market comparison:**
  - Solo with Cloud 300 is ₹1,498 a month, below CaseMine AMICUS (from ₹1,999) and SCC Online AI Pro (about ₹4,290).
  - Every pass keeps unlimited Local AI.
- **Before sending:** the desktop shows the page count and how many pages will be left, so an advocate can pass the cost to the client.

## GST invoice lines

- **Add-on line:** "CasePacket Cloud AI, 300 pages every 30 days, {period}".
- **Top-up line:** "CasePacket Cloud AI pages, 500 pages, valid until {date}".
- **SAC:** the same configured SAC. A CA confirms it.

## What the portal does

The portal owns three things. When the Cloud AI project is finished, it adds a short version of this section to
`PRD_CUSTOMER_AND_ADMIN_BACKEND.md`.

**1. The cloud-page ledger.** It records:
- grants: add-on periods, top-ups, the trial, the student pass and goodwill;
- reservations, settlements and releases made by the relay.

Every change is idempotent on request IDs and can't overspend under concurrent requests. Ledger rows hold page counts,
times, request IDs and provider cost. They never hold matter names, file names or text.

**2. Short-lived, device-bound Cloud AI tokens** for the desktop. The relay checks them without calling the database.

**3. Server-to-server reserve and settle endpoints for the relay,** authenticated with a shared secret. These sit
outside the customer API.

**One switch.** Cloud products stay hidden from customers until the owner turns on "Cloud AI for customers" in the
admin, after the live accuracy gate passes (AI PRD §13.4). The limits, the coupon cap, the goodwill limits and the cost
alarm are fixed in code, not admin settings, so there's nothing else to configure.

**Customer dashboard:** Plans & billing shows:
- the add-on;
- cloud pages left and the reset date;
- top-up packs;
- usage history (date and pages only);
- for firms, the pool and an optional cap for each member.

**Staff:**
- `super_admin` edits cloud prices and allowances, and turns Cloud AI on for customers;
- `support_operator` grants goodwill pages within limits;
- `product_analyst` sees cloud revenue, provider cost per page and the cost alarm.

The relay itself is a separate stateless service hosted in India. It is not part of the Netlify portal.
