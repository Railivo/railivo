# 0026: Dark theme

Date: 2026-11-06. Status: accepted.

## Context

The owner asked for a premium 3D light/dark switch, like a lit knob sliding in an inset track. Railivo has no dark theme. The interface is built on a small set of colour tokens (decision 0012): white cards, ink text and active states, warm slate greys, and red/amber/green notices.

## Decision

- **Dark is a token swap.** `[data-theme="dark"]` in `globals.css` redefines the tokens:
  - ink and white swap, so ink buttons with white text stay readable;
  - the slate scale is turned around;
  - brand, red, amber and green tints become dark, and their text shades light;
  - shadows deepen, and the warm background glow gets a dark version.
  - Pages need no changes of their own.
- **Only the signed-in areas.** The admin and agent layouts wrap themselves in `ThemeRoot`, which carries `data-theme`. Prints, shared links, file links, the public site and sign-in sit outside it, so bilties, manifests and documents always print light. While inside an area, the theme is also set on `<html>`, so pop-ups rendered outside the wrapper (share panel, photo viewer) follow it. It is removed on leaving.
- **Remembered per browser.** The choice is a display preference in a plain cookie (`railivo-theme`, a year), not private data. The server reads it, so pages open in the right theme without a flash. Light is the default; the system setting isn't followed, so nobody is surprised by a dark office screen.
- **The switch** (`ThemeToggle`) is a `role="switch"` button. Light shows a cool frosted track, a raised pale knob on the right and glowing white "LIGHT". Dark shows a charcoal track with an orange rim, a dark knob on the left and glowing orange "DARK". The knob slides with a slight spring and stays still for reduced motion. It sits in the admin and agent headers.

## Consequences

- New UI built from the existing tokens works in dark automatically. Hard-coded colours (hex values, `black`) don't change, so new screens should use tokens.
- Colours that aren't redefined (e.g. other Tailwind palettes) keep their light values in dark. Add them to the dark block when they are used.
