# Razorpay readiness

Live checkout is supported and remains off by default. [Portal setup](portal-setup.md#licence-catalogue-and-razorpay-checkout) covers both modes. Staff can still grant pilot access from the portal.

## Website review

Razorpay lists About Us, Contact Us, pricing, terms, privacy and cancellation/refund links in its website setup guidance. The merchant dashboard gives the account-specific review result. A standalone shipping page is unconfirmed for this merchant. Provide digital delivery details for review. [Razorpay business website guidance](https://razorpay.com/docs/payments/dashboard/account-settings/business-website-details/)

| Review item | CasePacket website |
| --- | --- |
| About Us | The public home page describes CasePacket. Prepare a dedicated page with the operator's identity. |
| Contact Us | The public footer has a support email link. A dedicated contact page and verified merchant details are missing. |
| Terms and Conditions | Public at `/terms/`. Review against the final merchant and licence terms. |
| Privacy Policy | Public at `/privacy/`. Approve the reporting and payment-processing language before activation. |
| Cancellation and Refund | Public at `/refund-policy/`. Confirm eligibility, cancellation and processing timelines after the owner settles the refund rules. |
| Shipping and Delivery | A dedicated public page is missing. The draft below describes digital delivery. |
| Visible pricing | Plans & billing shows prices after sign-in. Publish approved prices and purchase terms where a reviewer can see them without signing in. |

## Drafts for owner review

**About Us.** CasePacket is desktop software for organising documents and preparing bundles. CasePacket is operated by [legal business name], at [registered business address]. For questions about the software or your licence, contact [support email] or [support phone].

**Contact Us.** For help with access, billing, cancellations or refunds, contact [support email] or [support phone]. Our business hours are [hours and time zone]. If you already have a CasePacket account, use Support in the portal for account-specific requests. The merchant is [legal business name], [registered business address], GSTIN [owner to provide if applicable].

**Digital Delivery.** CasePacket licences are delivered through your CasePacket account. After we verify payment, open Plans & billing to see the purchased term. Download the desktop app from your account and sign in to use your assigned seat. For an organisation, an owner or administrator assigns seats to members. Your purchased term normally starts when payment is confirmed and any overlapping staff-granted access ends. If your purchase has fewer seats than are already assigned, overlapping staff-granted access continues until it ends. Renewals start after overlapping paid access ends. Delivery usually takes [approved delivery window]. If access has not appeared by then, contact [support email] with your payment reference. CasePacket is delivered digitally.

**Pricing.** Solo is [approved INR price] per [billing period] and includes [approved computer allowance]. Chamber is [approved INR price] per [seat or device] per [billing period], with a minimum of [approved minimum]. The price before payment shows [approved GST treatment], your selected term, and any discount. Access ends on the displayed date. Contact [support email] for help choosing a plan.

**Cancellation and Refund addendum.** To request a cancellation or refund, contact [support email] with your payment reference. Requests are eligible under [approved conditions, including the rule after a desktop grant is issued]. We respond within [approved review period]. Approved refunds are processed within [approved processing period]. [Owner to specify when online access ends and how already-issued offline access is handled.]

## Later live activation

1. Fill in the drafts, approve and publish the pages, then submit the website for live-mode review. Prepare a sample invoice and provide a dedicated test account for the sign-in flow if Razorpay requests one.
2. Rehearse on an isolated HTTPS staging portal and disposable database with `rzp_test_` keys. Register the test webhook at `https://<staging-host>/api/webhooks/razorpay` with its own `RAZORPAY_WEBHOOK_SECRET`. Subscribe to `payment_link.paid`. Pay a synthetic order, confirm one term and a v4 desktop grant, replay the webhook, reject an invalid signature and test a payment overlapping a staff grant. Exercise cancelled and expired links through payment status reconciliation. [Payment Link webhook events](https://razorpay.com/docs/webhooks/payment-links/)
3. After approval, generate the live API key pair and configure `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in the production secret store. Register `https://casepacket.legal/api/webhooks/razorpay` in live mode with a distinct `RAZORPAY_WEBHOOK_SECRET`, subscribing to `payment_link.paid`. The handler checks the raw-body signature and verifies captured payment against Razorpay. Additional events need their own handlers before they can change access. [Razorpay API keys](https://razorpay.com/docs/payments/dashboard/account-settings/api-keys/)
4. Use the production-only `RAZORPAY_MODE=live` configuration with checkout paused until activation. Verify the portal origin, mode, webhook and database isolation. Set `RAZORPAY_CHECKOUT_PAUSED=false` only for authorised collection. Verify a real payment separately before broad rollout. To pause again, keep webhook credentials in place and set the pause flag to `true`.

## Decisions before activation

- GST invoicing. Confirm the issuing entity, GSTIN, invoice numbering and delivery, treatment of tax-inclusive prices and credit notes.
- Refunds after issuing a grant. Decide eligibility, online revocation timing and how to handle an offline grant that remains valid until expiry.
- Mid-term seat changes. Decide whether to allow additions, reductions and prorating. Specify when changes take effect and how to handle seats already in use.
