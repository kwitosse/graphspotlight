# Inspect a route with the detail lens

Use the same prompt in both conditions: **Which relay receives a direct
route from Intake?** Start in the overview, choose or pick Intake, and
identify the outgoing arrow. Then open the lens and repeat the task. The
native route list is available in both conditions, including for keyboard
and screen-reader users. Tap a node or use the native focus picker. The
overview owns gestures inside its Canvas; the rest of the page scrolls
normally on touch screens. The answer is Relay East; the edge from Relay
West points towards Intake.

For a pilot, counterbalance which view participants use first and use
equivalent tasks to reduce recall. Record errors distinguishing incoming
from outgoing routes, unintended picks, and whether learners can resume
the overview without losing their place. Compare against focus plus
minimap before investigating distortion. The browser check verifies
that both paths are possible and use the same graph; it does not
establish a task-time or accuracy advantage.

## Scope and controls

The small, passive second Canvas uses the built-in renderer and standard
view filters. It shows the focus and its visible direct routes, with the
same world-space positions and original IDs in both views. It uses a
separate magnification and larger labels. It does not change layout,
represent distance differently inside the same drawing, or acquire
pointer targets. The main Canvas remains the only picking surface. The
fixed desktop column keeps the main Canvas at the same size when the
lens opens; on narrow screens the views stack in page flow.

Main zoom and pan affect only the overview. Overview filters also govern
which records the lens can show. Removing the focus via a filter clears
selection and leaves the lens empty until a visible source is selected.
From the lens, Escape or Close detail lens returns focus to the opener,
or to the native picker if the selection was cleared. Closing releases
the lens engine and Canvas; page disposal also releases the main engine
and input listeners.

Overview SVG captures just the main Canvas viewport. Lens PNG and SVG
capture just the lens viewport at its current scale and may clip a
distant neighbor. The HTML route list, control labels and other view
are outside all graph exports. This prototype covers the positioned,
flat synthetic fixture and its direct source edges; projected groups,
dense-graph behavior and a general spatial lens remain pilot questions.

## Run or copy

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm exec vite examples/detail-lens --config examples/vanilla/vite.config.ts
node scripts/check-detail-lens-consumer.mjs
```

A separate Vite ESM consumer can copy `index.html`, `main.ts`,
`detail-lens.ts`, and `style.css` and install matching tarballs for
`@graphspotlight/core`, `@graphspotlight/engine`,
`@graphspotlight/interactions`, and `@graphspotlight/renderer`. Vite 5.4
builds the example directly with installed packages. Keep the MIT and
third-party notices when redistributing the bundle.
