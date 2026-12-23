# CasePacket homepage

`app/pages/index.vue` composes the V6 homepage and preserves the public metadata and structured data. The homepage shares its header, footer and color themes with feature, guide and policy pages. Shared styles live in `app/assets/css/landing-shell.css` and homepage sections in `app/assets/css/home.css`.

`LandingFeatures.vue` renders the five feature panels and their document previews. `useFeatureTour` measures the sticky frame and drives selection from native page scrolling. `useHomeNavigation` routes both current and legacy fragments to the appropriate example. `LandingPractice.vue` uses the same scroll and keyboard controls for the three practice panels. `useHomeMotion` handles one-time entrances.

`LandingSampleIndex.vue` uses the six fictional documents in `app/data/example-matter.ts`. The downloadable five-page PDF in `public/home/` is a different example. The same folder contains the original photographs, demo poster, MP4 and English captions. Both play buttons open one native dialog, which assigns the MP4 source on first use.

Keep trial links in `LandingTrialLink.vue` and FAQ content in `content/site.json`. Run the checks in the root project instructions, including the generated-page verifier, before publishing.
