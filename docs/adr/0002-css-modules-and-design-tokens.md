# ADR-0002: CSS Modules with shared design tokens

- Status: accepted
- Date: 2026-08-12

## Context

The specification leaves CSS Modules versus Tailwind open after a small prototype. The app needs a calm custom visual language, a small initial JavaScript budget, predictable component ownership, and replaceable branding.

## Decision

Use CSS custom properties for color, typography, spacing, radius, elevation, and motion, distributed by `@vadevi/ui`. Use CSS Modules for component and feature styles. Keep global CSS limited to reset, document defaults, focus behavior, and responsive application-shell rules.

The Phase 0 shell prototype validates responsive navigation, focus treatment, reduced motion, a warm cream/coral/plum palette, and a text wordmark without adding a utility-framework build layer.

## Consequences

- Styles remain locally scoped and produce no runtime JavaScript.
- Repeated layout patterns should become shared components or tokenized utility classes, not copied declarations.
- A future change of styling system is a major architectural change and requires a superseding ADR.

## Amendment, 4 December 2026 (P-09)

CSS Modules were never adopted: every feature rule lived in one global
stylesheet of 7,420 lines, all of it render-blocking on the sign-in screen
(20.7 KiB gzip). Moving to modules now would rename every class the screens
and the end-to-end tests select by, for no gain the split below does not give.

The decision, as the code now stands:

- **Design tokens** stay as they were, in `@vadevi/ui`.
- **Class names stay global and plain.** Rules are split by when they are
  needed: `styles/global.css` (reset, tokens' use, the screens before sign-in),
  `styles/authenticated.css` (imported by the lazy `AuthenticatedApp`, shared by
  the signed-in screens) and a screen's own `<Page>.css`, imported by the lazy
  screen, which Vite emits with its chunk. The sign-in screen's blocking CSS is
  10.3 KiB gzip.
- **Order is part of the cascade.** A later file wins a tie, so a rule may load
  later than another it shares a class or a BEM block with only if it also came
  after it before. The split was made by script on that rule, and checked by
  comparing 96 full-page screenshots (both palettes, laptop and phone) before
  and after: identical, within the noise of two runs of the same build.
- **CSS Modules remain allowed** for a new, self-contained component; nothing
  requires them.
