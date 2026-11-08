# 0028: Motion system

Date: 2026-11-08. Status: accepted.

## Context

The owner asked for wonderful 3D animations across the system, while staying professional and fast (blueprint, "Design and animation"). Railivo is used all day by office staff and on cheap phones at stations. Animation that is slow, jumpy or decorative would cost more than it adds.

## Decision

- **Every animation shows a change**: a page arriving, a card appearing, a button pressed, a bilty moving along its route. Nothing loops for decoration, except the soft pulse on a bilty's current station.
- **Only transform and opacity move**, so the browser animates them without layout work, smooth on low-end phones. Durations 140 to 400 ms; journey animations up to 1.1 s, once, on load. No animation library; all CSS, plus one small pointer handler.
- **Everything is still when motion is turned off** (`prefers-reduced-motion`). The same selectors are repeated later in the stylesheet, so no `!important` is needed. Prints and shared documents never animate (they sit outside the signed-in areas).
- **The pieces:**
  - *Page transitions*: React's `ViewTransition` (browser View Transitions API), keyed by path in the admin and agent areas. The old page settles back; the new one tips up into place. Filters on the same page don't animate. Browsers without the API just swap pages.
  - *Cards rise in 3D*: the shared `rise` entrance now hinges each card at its top edge (rotateX 9°) as it rises, in sequence.
  - *Pressable buttons*: primary and brand buttons (`btn-3d` in `buttonClass`) have a raised edge, lift on hover and press in when clicked.
  - *Tilt*: dashboard tiles lean up to 6° toward the pointer with a soft glare (`Tilt`). Mouse and pen only, so phones never tip a tile while scrolling.
  - *Journey line*: on the bilty page, the route as a rail track leaning back in perspective. Stations light up in turn to the current step, the track fills, a train glides to where the bilty is, and the current station pulses. Times come from the bilty's history. Hidden for cancelled, held or returned bilties.

## Consequences

- New screens get the card rise and button depth automatically by using `Card` and `buttonClass`.
- The journey line can go on the public tracking page and in the apps with the same component.
- Anything new that moves follows these rules; a heavier effect needs a reason and a speed check on a low-end phone.
