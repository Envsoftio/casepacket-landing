# Delivery validation

Use this checklist for the current Nuxt build. [Portal setup](docs/portal-setup.md) covers environment variables and local sign-in. [Historical validation](VALIDATION_ARCHIVE.md) records earlier build, browser, size and OAuth results.

## Build and automated checks

Use the Node version pinned in `.nvmrc`. From the Nuxt checkout, with the intended environment loaded:

```sh
npm ci
npm run typecheck
npm run format:check
npm test
npm run build
npm run generate
npm run verify
```

Use [the portal setup guide](docs/portal-setup.md#local-setup) for a disposable database and local email previews. `npm run build` checks the server deliverable. `npm run generate` and `npm run verify` rebuild and validate the public static export.

## Production browser checks

On a deploy preview, check the homepage, feature pages and policy pages at desktop and mobile widths. Exercise keyboard navigation, menu and dialog focus, and the early-access flow with an isolated receiver. Verify canonical URLs, social metadata, robots and sitemap behavior for the preview context. Check the expected 200, redirect and 404 responses. Use the [portal smoke checks](docs/portal-setup.md#portal-smoke-checks) for authenticated and native workflows.

### JavaScript-disabled rendering

Turn off JavaScript in the browser and confirm that public headings, product copy, links and calls to action remain visible. Check the interactive examples again after re-enabling JavaScript.

## Size checks

Read the current `npm run verify` report for route-level HTML, initial JavaScript and CSS, and aggregate asset sizes. Use the limits in [the build verifier](scripts/verify-build.mjs). The [historical size measurements](VALIDATION_ARCHIVE.md#size-checks) apply to their recorded builds.

## Before a public launch

Follow the [portal rollout](docs/portal-setup.md#casepacket-rollout) and the [release checklist](docs/release-checklist-2026-12.md). Qualify signed installers and authenticated downloads for the enabled platforms. Verify hosted email and provider workflows in their controlled environments. Keep production OAuth database retirement on hold.

## Earlier verification records

<a name="live-casepacket-verification-3-december-2026"></a>

- [Live CasePacket verification, 3 December 2026](VALIDATION_ARCHIVE.md#live-casepacket-verification-3-december-2026)

<a name="casepacket-desktop-sign-in-cutover-1-december-2026"></a>

- [Desktop sign-in cutover, 1 December 2026](VALIDATION_ARCHIVE.md#casepacket-desktop-sign-in-cutover-1-december-2026)

<a name="casepacket-rebrand-30-november-2026"></a>

- [CasePacket rebrand, 30 November 2026](VALIDATION_ARCHIVE.md#casepacket-rebrand-30-november-2026)
- [Original build, browser and size results](VALIDATION_ARCHIVE.md#build-and-automated-checks)
