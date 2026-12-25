---
name: bosla-ui-consistency
description: Check Bosla Arabic RTL and English LTR interfaces, theme contrast, responsive layout and dashboard usability.
---

# Bosla ui consistency

- Use existing theme tokens and shared components in apps/web/src.
- Compare navigation, course page, player, pricing, admin and student dashboards in both themes at mobile and desktop widths.
- Inspect long Arabic labels, keyboard focus, menu dismissal, touch targets, loading and error states.
- Use compact-nav.spec.ts, dashboard-bounds.spec.ts and dashboard-driver-tour.spec.ts.
- Measure contrast and overflow rather than relying on screenshots alone.
- Keep the original Bosla visual identity and preserve routing and permissions.
- Record page, viewport, locale and theme for each failure.
