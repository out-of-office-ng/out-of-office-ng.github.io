# Movie night 3D scene: screenshots for review (not for merge)

Taken from branch claude/rich-water-horizon at f95f96d, local preview, Chromium with software WebGL (no GPU), Water: Rich.

Phone, 390 x 844 (2x):
1. `phone-1-hero-water.png`: hero water with the film strip.
2. `phone-2-explore-rich-horizon.png`: explore view, dragged toward the horizon: no black band.
3. `phone-3-about-props.png`: film strip props by #about.
4. `phone-4-next-event-props.png`: clapperboard by #next-event.
5. `phone-5-passes-props.png`: popcorn box by #passes.

Scroll sequence (hero → #about → #next-event → #passes): `phone-scroll-1.png` … `phone-scroll-6.png`.

Desktop, 1280 x 800: `desktop-next-event-props.png` (clapperboard and projector), `desktop-full-page.png` (full page).

Not checked: a real phone, iOS Safari.

## Nits (branch claude/movie-night-nits, 17 Dec)

In `nits/`:
- `phone-explore-film-strip-before.png` / `-after.png`: the floating film strip seen edge-on in explore at Rich. Before, it read as a dark crack; after, it is a pale-edged strip.
- `phone-3-about-props.png`, `phone-4-next-event-props.png`, `phone-5-passes-props.png`: props fully on screen at 390 px.
- `w768-*.png`, `w1280-*.png`, `w1440-*.png`: #past-editions, #next-event and #passes at 768, 1280 and 1440 px; no prop covers text or another prop.

## Glass explore card (branch claude/glass-explore-card) and strip checkout (#59), 17 Dec

- `glass/`: explore card before (main) and after, light and dark, 390x844 and 1440x900, three views each (start, toward the horizon, over stones), plus keyboard focus. The dark "after" shots were taken at tint .7; the shipped value is .75 (slightly more opaque).
- `checkout/`: the film strip with the inline form, light and dark, 390 and 1440.
