# 0012: Railivo design system and navigation

Date: 2026-10-20 · Status: accepted (owner's reference videos, 2026-10-20)

## Decision

- **Look:** warm cream canvas with a soft orange glow; white rounded cards (`rounded-3xl`, soft shadow); ink-black for active states and main buttons (pills); **signal orange** (`brand-*`) as the Railivo colour, with **rail green** and **mustard** for categories and status. Slate greys are remapped to warm greys in `globals.css`, so every page follows without edits. Font: Plus Jakarta Sans (via `next/font`).
- **Two-level navigation** (owner's request): the **top bar** shows sections (Overview, Operations, Money, Masters, Reports, Settings) with a sliding black pill; the **left dock** (dark, floating) shows the pages of the current section as icon-and-label tiles (labels always visible, on phones too; updated 2026-10-20 at the owner's request), with a one-line description of each page on hover (`hint` in nav-config). On phones the sections get their own scrollable row and the dock moves to the bottom. Defined once in `app/admin/nav-config.ts`, filtered by permissions.
- **Logo:** an "R" whose leg runs on like a rail, with a signal light, on an orange tile (`components/brand.tsx`). Drawn with strokes so it can animate.
- **Motion:**
  - Opening animation (`Splash`): the tile pops in, the "R" draws, the wordmark blurs in and a train runs along a track; ~1.5 s, only on the first full load of a browser session (an inline script marks it seen before paint), never on print pages.
  - Loading (`loading.tsx` → `RailLoader`): a train on moving sleepers.
  - Page entry: titles blur in, cards rise one after another (`.rise` with `--i`), headline numbers count up (`CountUp`).
  - Everything respects "reduce motion".
- **No animation library:** CSS keyframes plus two small client components keep the bundle light. Icons come from `lucide-react`.
- **Hints** (owner's request, 2026-10-20): any action whose effect is not obvious gets an ⓘ (`components/hint.tsx`) that explains in plain words what it does and what changes. It opens on hover, focus or tap, and screen readers read it. Buttons take a `hint` prop (`SubmitButton`, `LinkButton`, `ConfirmSubmit`); choices show the chosen option's meaning under them; small icon buttons get a `title`.
- Shared pieces (`Card`, `PageHeader`, `buttonClass`, `Table`, `Badge`, form fields) carry the style, so new pages get it by using them.

## Follow-ups

- Dashboard figures and charts arrive with 3E part 2 (dashboard and office tasks).
- Brand colours can change in one place (`globals.css` `@theme`) if the owner picks different ones.
