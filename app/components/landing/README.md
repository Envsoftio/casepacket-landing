# Landing page

The supplied light and dark landing frames are the desktop references at 1280 px. `pages/index.vue` composes the header, hero, feature sections and footer. `LandingFeatures.vue` defines the feature order and the sections retain the public navigation anchors.

`assets/css/casepacket-theme.css` provides shared colors, surfaces and type for the landing page and portal. `casepacket-landing.css` contains the landing layouts and their responsive variations. The header and portal use the wordmarks exported from the respective OpenPencil frames. Plus Jakarta Sans and JetBrains Mono are self-hosted.

The workspace, collation, volume and template examples run locally with fictional documents. Reka UI provides keyboard navigation, selection and dialog behavior. Vue owns the example state. `useLandingExperience` adds entrance motion to the rendered sections when reduced motion is off.

Trial calls to action open the public sign-up page.
