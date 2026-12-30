# CasePacket — Nuxt landing page

[CasePacket product requirements](https://github.com/Envsoftio/advocate_app/blob/main/PRD.md) · Desktop, portal, acceptance criteria and deferred scope.

The CasePacket website uses Nuxt and Tailwind. It includes the public landing page, legal policies and the customer and
staff portal backed by Better Auth and Turso/libSQL. Netlify builds the server routes and scheduled functions. A
separate `dist/` export is available for public static hosting.

The public workflow demos use fictional matters and documents. The companion desktop app runs OCR and PDF processing.
The portal handles sign-in, workspace membership, support, and desktop downloads. Razorpay checkout runs with test
credentials when configured.

## Start locally

Use **Node.js 26.14.0 LTS**, the version recorded in `.nvmrc`. The implementation and build checks for this delivery have also been run with **Node.js 24.22.1**. The package engine range is `^22.22.3 || ^24.15.0 || >=26.0.0`. Node is needed to develop or rebuild the site; static hosting does not need a Node server.

For a new checkout, clone the CasePacket repository:

```sh
git clone https://github.com/Envsoftio/casepacket-landing.git casepacket_nuxt
cd casepacket_nuxt
```

From this directory:

```sh
npm ci
npm run dev
```

Open `http://localhost:3000` or go to `http://localhost:3000/internal/overview` for staff administration. The dev server uses the persistent local `.data/local-trial/portal.db` for accounts, licence grants and seats. The launcher prints the database path, skips the checkout’s `.env`, and refreshes generated content before Nuxt starts.

For desktop development, run `./dev.sh` from the desktop checkout. It starts this same portal and provides the matching licence verification key to Tauri. Start either command once per session because they share port 3000.

To build and inspect the public static site, run the following.

```sh
npm run generate
npm run preview
```

This serves `dist/` at `http://localhost:3000` with the generated security headers, clean route handling and compression negotiation. It uses Node built-ins, so previewing an already-generated `dist/` does not require installing the Nuxt dependencies. Use the HTTP preview instead of opening `dist/index.html` as a local file. The preview script accepts `PORT` and `HOST` environment variables, or arguments such as `npm run preview -- --port 4173 --host 127.0.0.1`; its defaults are `3000` and `0.0.0.0`.

### Commands

| Command | Purpose |
| --- | --- |
| `npm ci` | Install the exact versions in `package-lock.json` and run Nuxt's preparation step. |
| `npm run dev` | Regenerate content and start development with hot reload. |
| `npm run content` | Rebuild policy data, robots and product Markdown. |
| `npm run typecheck` | Run Nuxt/Vue type checking. Normal development and build commands do not run this check automatically. |
| `npm run format` | Format project source with the pinned Prettier version. |
| `npm run format:check` | Check formatting without writing files. |
| `npm test` | Run focused configuration, discovery, legal-publication, compression-negotiation and cache tests. |
| `npm run generate` | Regenerate content, prerender the site and recreate the complete static `dist/` export. |
| `npm run verify` | Check the current `dist/` and print the size report. Run after generation. |
| `npm run preview` | Serve the generated static export over GET and HEAD. The separate early-access handler also accepts POST. |
| `npm run build` | Build the Nuxt server in `.output/` by default. Netlify uses its own preset for the site and server functions. |
| `npm run preview:ssr` | Run `.output/server/index.mjs` after a local Node server build. Use a disposable database to test account links. |

## Source layout

| Location | What to edit or inspect |
| --- | --- |
| `app/pages/` | Homepage and the `/privacy`, `/terms` and `/refund-policy` routes. |
| `app/components/landing/` | Homepage sections, shared public components and the demo player. See the [homepage notes](app/components/landing/README.md). |
| `app/utils/landing/` | Helpers for the feature tour and document examples. |
| `app/composables/` | Homepage motion, pinned tour, fragment navigation and shared page SEO. |
| `app/assets/css/` | Tailwind setup, shared tokens, typography and the approved responsive illustration styles. |
| `content/site.json` | Product facts and descriptions used in the generated Markdown and discovery content. Keep these aligned with the visible landing-page copy. |
| `content/legal/` | Editable Markdown source for the website policies. |
| `app/data/legal/` | Generated policy modules. Recreate these with `npm run content`. |
| `public/` | Fonts, brand and social assets, icons, manifest and generated discovery files. |
| `scripts/` | Shared settings, content generation, static export, preview server and build verification. |
| `tests/seo.test.mjs` | URL validation, indexing controls, XML escaping and generated-content tests. |
| `tests/static-response.test.mjs` | Compression quality values, fallback/rejection behavior and static cache rules. |
| `dist/` | Ready-to-host static output. Generation replaces this directory. |
| `deploy/headers.json` | Generated header settings matching the exported HTML; Netlify uses `dist/_headers`. |

The product interfaces remain HTML/SVG illustrations with real controls. They are not flattened screenshots. Preserve the documented IDs and `data-*` hooks when editing their markup.

## Configuration

For a new checkout, use `.env.example` to create a local `.env` or provide the variables in your build environment.
Update existing settings in place using the names in the portal rollout guide.

| Variable                                       | Default                                                                     | Effect                                                                                                          |
|------------------------------------------------|-----------------------------------------------------------------------------|-----------------------------------------------------------------------------------------------------------------|
| `CASEPACKET_SITE_URL`                          | `https://casepacket.legal`                                                  | Origin for local builds. Netlify production and preview deploy contexts use the CasePacket production origin.                        |
| `CASEPACKET_SUPPORT_EMAIL`                     | `hello@casepacket.legal`                                                   | Public support and policy contact address. Set the verified mailbox in the build environment.                  |
| `CASEPACKET_EARLY_ACCESS_GOOGLE_SHEETS_URL`    | unset                                                                       | Private Google Apps Script web app `/exec` URL, available to Netlify Functions and the build.                   |
| `CASEPACKET_EARLY_ACCESS_GOOGLE_SHEETS_SECRET` | unset                                                                       | Private shared secret, at least 32 characters, available to Netlify Functions and the build.                    |

`scripts/site-config.mjs` validates the site URL as an absolute HTTPS origin. A trailing root slash is accepted and normalized; credentials, a path, query or fragment are rejected. This project is configured for the root of an origin, not a subdirectory deployment.

The content generator and Nuxt configuration resolve the same build settings. The loader reads `.env` when it exists
and uses `CASEPACKET_SITE_URL` for the public site origin. Nuxt exposes the resolved origin, indexing and early access
availability in public runtime configuration. Keep secrets in the server environment. See the
[portal rollout steps](docs/portal-setup.md#casepacket-rollout) for deployment settings and database migration order.

### Desktop vault recovery

Apply migration `0017_vault_recovery` before enabling account recovery. Set
`CASEPACKET_DESKTOP_VAULT_RECOVERY_ENCRYPTION_KEY` in the portal secret store to a dedicated 32-byte
hexadecimal secret. Generate it with `openssl rand -hex 32` and keep a secure backup
separate from the database. Existing ciphertext requires this secret, so retain it
until records have been re-encrypted during a key rotation.

The desktop saves a copy of the vault recovery key after the vault opens. The portal
stores it encrypted with AES-256-GCM and releases it only to the verified desktop user
with current workspace membership and a correct account password. Releases are audited.
Matter files stay local. Account recovery requires a previously saved key and access to
the encrypted vault files.

### Desktop trial and separate early-access integration

The homepage trial links open `/sign-up`. The free 7-day trial starts on first opening the desktop app and signing in to a workspace. Registration and installer downloads leave the trial unused. No payment details are required. See [desktop trial activation](docs/portal-setup.md#desktop-trial-activation).

The separate Google Sheets integration remains available through `/.netlify/functions/early-access`. A GET checks whether the running server has the webhook URL and shared secret. A POST validates the fields and waits for the receiver to confirm the Sheet write. Only the availability flag and submission result reach the browser.

Follow [the Sheet and Apps Script setup guide](docs/early-access-google-sheets.md) to create the Sheet, deploy the receiver, configure Netlify, and test a real submission. Keep the registration and retention practices aligned with the Privacy Policy.

`npm run dev`, `npm run preview` (after generation), and Netlify serve the same handler. Pass both settings in the process environment for development. The static preview also reads `.env`. Build from the repository so Netlify includes the function.

For a static site, settings are resolved at build time. After changing the domain, indexing setting, content or assets:

```sh
npm run generate
npm run verify
```

Deploy the regenerated `dist/` and its matching header configuration together. Changing environment variables on a file-only host cannot update an existing static export. Restart the development server after editing environment settings.

### Preview indexing

Netlify deploy previews, branch deploys and builds with `CONTEXT=staging` use `noindex`. Their `robots.txt` disallows
crawling, their sitemap has no page entries, and the generated headers add a `noindex` response header. Other
non-production builds can set `INDEXABLE=false` or `NUXT_PUBLIC_INDEXABLE=false`.

## Policy pages

The three policy routes are rendered from:

- `content/legal/privacy.md`
- `content/legal/terms.md`
- `content/legal/refund-policy.md`

Edit policies only in `content/legal/` and maintain their effective and last-updated dates there. `npm run content` renders the policy HTML and generates `/privacy.md`, `/terms.md`, and `/refund-policy.md` under `public/` for publication. Those Markdown exports are Git-ignored. The build includes the policy URLs in the sitemap and LLM directory and rejects unresolved placeholders and publication notes.

## Rendering, interaction and discovery

Nuxt renders the homepage headings, tab content, FAQ answers and links in the initial HTML. Vue hydrates the page for the scroll-driven tour, interactive examples and on-demand video.

The homepage components and composables manage event listeners, animation frames, observers and dialog cleanup. Both video buttons open the same native dialog. Escape and backdrop clicks close the player and return focus to the button. Motion effects respect reduced-motion preferences.

The examples use fictional documents. Adding two pages to the sample affidavit at `/#pagination` moves the agreement from page 43 to 45 and increases the total from 196 to 198 pages. The six-page guide at `/court-bundle-software/#worked-example` and the five-page PDF linked at `/#export` are separate examples.

The homepage, feature pages and policy pages have individual titles, descriptions, canonical URLs and social previews. The homepage
connects the website, page, desktop application and publisher in JSON-LD. Account, invitation, staff and sign-in pages
use generic page descriptions and `noindex`. Both the Netlify server build and static export use the same
response-header rules.

The following discovery resources are available on an indexable build.

- `robots.txt` points to `sitemap.xml` and allows public content to be crawled by search engines and OpenAI's search crawler. The sitemap lists the homepage, the registered feature pages, three policy pages and eligible guides on the server deployment.
- `llms.txt` links to the public homepage, workflow, worked example, FAQ, feature guides, policies and text exports. Its production response carries `X-Robots-Tag: noindex, follow`.
- `index.md` covers the desktop workflows, limitations, trial terms and the same FAQ answers as the homepage. Links in this overview stay within the public page inventory.
- `llms-full.txt` contains the same product overview. At runtime, the Nuxt server adds eligible published guides to the sitemap and both LLM text responses.

Edit shared facts in `content/site.json` and run `npm run content` to refresh `public/index.md`. Keep `llms.txt` and `llms-full.txt` out of `public/`. Nuxt serves those routes, and the static export writes both files into `dist/` from the same generators. In an indexable build the homepage links to its Markdown alternate in HTML and advertises the alternate and LLM directory in its HTTP headers. Both overview URLs identify the homepage as canonical. See [Google's AI search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide).

## Static deployment and headers

`npm run generate` generates content, prerenders Nuxt pages and runs `scripts/export-static.mjs`. The export copies `.output/public/` into a fresh `dist/` directory, adds a Content Security Policy meta tag to standalone HTML that Nuxt did not render, generates security and cache headers and adds Brotli/gzip sidecar files for eligible assets.

For a public static export, serve the contents of `dist/` at the origin root. Serve each canonical URL with a trailing slash, for example `/privacy/` from `privacy/index.html`. Redirect supported aliases such as `/privacy` and `/privacy/index.html` to `/privacy/` with HTTP 301. Serve `404.html` with HTTP 404 for missing pages.

The complete site needs the Nuxt server for trial sign-up, account access and published guides. Keep the `npm run build` command and Netlify preset in [netlify.toml](netlify.toml) for that deployment. A file-only host using `npm run generate` must route those requests to a working server to support the same flows.

The export writes two header files.

| File                  | Use                                                                                                 |
|-----------------------|-----------------------------------------------------------------------------------------------------|
| `dist/_headers`       | Static header rules for hosts that support this format, including Netlify and Cloudflare Pages.     |
| `deploy/headers.json` | Shared header values consumed by the included preview server; useful when configuring another host. |

The Content Security Policy allows local scripts and hashes of the actual inline scripts. The public pages of a production build also allow the endpoints in [Google's policy for Analytics without Ads](https://developers.google.com/tag-platform/security/guides/csp#google_analytics). Inline styles support the illustrations and interactions. Fonts are served from the same origin.

The policy is embedded in the HTML before its scripts. Netlify's `npm run build` writes each prerendered public page's policy to `dist/_headers`. Nitro also sets the HTTP header when rendering a public page at request time. The standalone export writes its own `_headers` and the local static preview uses `deploy/headers.json`. Framing restrictions use HTTP headers.

Additional headers include `X-Content-Type-Options`, frame restrictions, `Referrer-Policy`, a camera/microphone/geolocation `Permissions-Policy`, discovery links and applicable indexing controls. Hashed `/_nuxt/` assets receive a long immutable cache lifetime; the mutable `/_nuxt/builds/latest.json` has an explicit no-cache override. Inspect the generated files for the full rules.

**HTML, CSP hashes and compressed copies must match.** Regenerate and deploy them together after changes. The export overwrites `deploy/headers.json`; permanent changes belong in the export script. Netlify reads the generated `dist/_headers`. Inspect the deployed response headers as part of release verification.

Hosts do not universally interpret `_headers` or automatically select `.br`/`.gz` files. Configure equivalent headers and content negotiation where necessary, or let the CDN compress the original assets. The included preview server demonstrates negotiation with the correct content type, content encoding and `Vary: Accept-Encoding`.

Hosting reference: [Netlify custom headers](https://docs.netlify.com/manage/routing/headers/).

## Public website analytics

See [website analytics and signup attribution](docs/website-analytics.md) for the migration, Google configuration, tracking rules and how to interpret admin counts.

The container ID lives in `content/site.json`. A build with Netlify `CONTEXT=production` loads it on the routes listed by `publicPages()` in `scripts/site-config.mjs`. The published container counts page views during public navigation. Trial buttons send `start_trial_click`, and the link in a guide banner sends `select_content`. Banner clicks carry the content type `guide_banner`, and Google records the page, so each guide's banner can be compared. Send events with `gtag()`, since plain `dataLayer` objects never reach Analytics. Don't put `utm_` parameters on links between our own pages. They replace the search or campaign that brought the visitor. Links to the account area open a fresh document. The origin-only referrer policy keeps private paths and query strings out of referrers when visitors return to the public site.

To check a production copy locally, use the disposable database and auth environment from [Portal setup](docs/portal-setup.md), then run the following instead of starting the dev server. Open `http://127.0.0.1:3012/` in a clean browser profile. This build sends real page views to the production Analytics property.

```sh
CONTEXT=production npm run build
HOST=127.0.0.1 PORT=3012 npm run preview:ssr
```

For a preview-context copy, use `CONTEXT=deploy-preview npm run build` and restart the local server. The preview serves with analytics disabled.

## Validation and maintenance

After editing:

```sh
npm run content
npm run typecheck
npm test
npm run build
npm run generate
npm run verify
npm run preview
```

The verifier checks generated metadata, headings, duplicate IDs, policy publication and indexing, assets, structured data, internal links, discovery headers, redirects and inline-script hashes against the HTML CSP. It prints asset sizes to the terminal. See the [homepage audit](docs/homepage-seo-audit.md) for browser checks, lab measurements and release follow-up.

Review responsive layouts and interactive flows in a browser after meaningful markup or behavior changes, including keyboard navigation, reduced motion, product-view dialogs and navigation back from a policy route. Test the deployed host's routes and headers as well as the local preview.

Check the resolved Nuxt version with `npm ls nuxt` after `npm ci`. The homepage audit used Nuxt `4.7.0`. The local lockfile resolves `4.5.2`, which fails type checking in the dashboard and prerender configuration. Resolve this difference before release. Other build dependencies include Vue `3.5.46`, Vue Router `5.5.1`, Tailwind and its Vite plugin `4.3.5`, `vue-tsc` `3.3.14`, TypeScript `6.0.3` and build-time Markdown parser `marked` `18.2.1`.

**TypeScript 6.0.3 is intentional.** Although TypeScript 7.0.2 is the current latest major, the selected `vue-tsc` CLI still resolves `typescript/lib/tsc`, which native TypeScript 7 does not export. Upgrade only after `nuxt typecheck` passes with the selected Vue tooling. One low-severity upstream advisory remains in build tooling: `deepmerge` 4.3.1 ([GHSA-gcqx-w48m-w2h4](https://github.com/advisories/GHSA-gcqx-w48m-w2h4)), pulled in by `@rollup/plugin-node-resolve`, which uses it only to copy its own fixed defaults. The 30 October 2026 audit found no patched release.

## Fonts and licenses

Manrope, Plus Jakarta Sans, Source Serif 4 Italic and JetBrains Mono are self-hosted in `public/fonts/`. The static export includes the fonts and their SIL Open Font License notices. Preserve the notices when distributing the fonts.

The site uses local brand/social assets and inline SVG artwork. Third-party dependencies retain their respective
licenses; the font license applies to the font software, not to CasePacket branding or product copy.
