# CasePacket development

## Windows, macOS and Linux (owner requirement)

- Every code change must preserve equivalent user and developer outcomes on all three systems. This includes the portal, desktop integration, dependencies, setup, launchers, tests, CI and builds. Prefer shared code and provide equivalent implementations where platform behavior differs.
- Check path separators, spaces, filename case, file URLs, shell syntax, environment variables and executable lookup. Prefer Node for shared scripts. Document equivalent commands where shells differ.
- Declare portal dependencies here and keep the lockfile compatible with all three systems. Install native dependencies locally on each host. Never rely on copied `node_modules`, generated binaries or a developer cache.
- For changes to setup, dependencies or launchers, test a clean checkout and a repeat launch. Check both standalone portal startup and the desktop launcher when their shared startup code changes.
- Run shared tests and available native checks. Report Windows, macOS and Linux results separately and mark unrun checks pending. Never infer native verification from another OS or a simulation.

## Naming and product copy

- Use **CasePacket** for product copy and project packages. Treat the public domain, OAuth callback and claims,
  published asset names and crypto bindings as compatibility contracts. See `docs/portal-setup.md` for the release order
  and configuration names.

- Name application-owned tables, columns, API fields, functions, and variables for the business record or action they represent: customer accounts, account memberships, organisation invitations, ownership transfers, staff access, and audit events. Avoid names borrowed from PRD sections, delivery phases, or UI containers such as `portal_*` for persisted records.
- Use names imposed by Better Auth, OAuth, Nuxt, and other integrated libraries only at their integration boundaries. Do not rename a vendor-owned schema or protocol field to satisfy an internal naming preference.
- Write customer-facing copy about the action the person can take or the state they need to understand. Keep implementation status, architecture, release phases, PRD terminology, and speculative features out of screens and labels.
- When a feature is unavailable, omit its control or give a short, truthful message in the relevant place. Do not fill a page with roadmap cards or technical promises.
- Evolve applied database schemas with a new migration. Do not rewrite migrations already applied to any environment.
- Store a single current value on the record that owns it. Use a separate table when records can repeat, have their own lifecycle, or require distinct access or retention. Reuse `request_limit` for compatible windowed request limits.

- SEO requirements for CasePacket:

- Preserve unique metadata, valid canonical URLs, structured data, and crawlability across all public pages.
- Update sitemap and internal links when creating, changing, or deleting indexable routes.
- Never introduce production noindex directives without explicit justification.
- Use accurate product claims and avoid keyword stuffing or duplicate landing pages.
- Preserve accessibility, SSR/prerendered content, performance, and conversion flows.
- Validate the production build and relevant SEO checks after changes.
- Never claim rankings, indexing, or search performance without verified data.

## Public landing SEO maintenance

- Register new feature pages in `content/features.json` with the canonical trailing slash path and unique metadata. Add the corresponding copy and intentional links in `content/feature-copy.json`. Keep account, staff, API and utility routes out of the public page inventory.
- Keep public headings, descriptions, FAQs, links and CTAs in server-rendered HTML. Use the shared SEO composable, the branded social asset and BreadcrumbList for secondary public pages. Check schema claims against visible product copy.
- Keep deployment contexts, canonical host, HTTP status, robots rules and sitemap aligned. Preview, branch and staging builds must serve noindex. Check 200 for canonicals, 301 for supported aliases and 404 for missing routes. Regenerate discovery files after route changes.
- Before merging public changes, run typecheck, tests, the production build and `npm run generate && npm run verify`. Check responsive layouts, keyboard navigation and the early-access flow in a browser. Record lab conditions and keep them distinct from real-user Core Web Vitals.
