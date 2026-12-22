# CasePacket motion

Navigation should explain where work moved. Changes to evidence, totals and status should be readable immediately. These tokens have the same names and values in the independently built desktop and portal frontends.

| CSS variable | Value | Use |
| --- | --- | --- |
| `--motion-instant` | 100 ms | Press and release, fading a placeholder |
| `--motion-micro` | 150 ms | Control state, menus, short exits |
| `--motion-standard` | 200 ms | Tabs, disclosure, progress and results |
| `--motion-overlay` | 240 ms | Rail and overlay movement |
| `--motion-page` | 280 ms | Page content and summary counts |
| `--motion-stagger` | 35 ms | First few related groups only |
| `--motion-step` | 4 px | Short vertical reveal |
| `--motion-out` | cubic-bezier(0.22, 1, 0.36, 1) | Arrivals |
| `--motion-in-out` | cubic-bezier(0.4, 0, 0.2, 1) | Reversible resizing |

Keep the resting state fully usable. Apply visual feedback only to the relevant state, and keep activation, focus and announcements independent of animation completion.

```css
@media (prefers-reduced-motion: no-preference) {
  .summary-action {
    transition: background-color var(--motion-micro) var(--motion-out);
  }
}
```

Use `<MetricCount :value="total" />` for small, unformatted summary counts. The actual text sets the width and remains accessible. Only the decorative counter changes frame by frame. Zero, negative, fractional and four-digit or larger values display directly. Keep dates, identifying numbers, page references, monetary amounts and legal deadlines static.

## Dashboard implementation

The portal layout imports `app/assets/css/dashboard-motion.css`. Existing global effects in `app/assets/css/motion.css` use the theme durations. Keep public marketing reveals separate from dashboard interactions.

- Use `PortalAsyncContent` for the loading-to-content transition. Keep populated data mounted during refresh.
- Use a keyed `TransitionGroup` with `name="motion-row"` for sortable rows. Keep entrance effects bounded and avoid replaying on unrelated data changes.
- For movement between measured positions use `playMotion` from `app/composables/useMotion.ts`. Cancel the old handle on reversal. Keep the mobile drawer visible to focus on the first frame and restore focus to its trigger when dismissed.
- Use the existing chart hooks for bar growth. The sign-up funnel uses an independent horizontal scale for value changes so a refresh can interrupt an entrance.

Run `npm run typecheck`, `npm test` and `npm run build`. Check customer and staff routes at desktop and phone widths in light and dark themes. Test a repeated sidebar toggle, Escape from both a menu and the drawer, changing the reporting period, and reduced motion.
