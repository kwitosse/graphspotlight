# GraphSpotlight start page and gallery

Home, the examples page and the blog share one header, footer and set of tokens
(`examples/shared/product.css`, `src/shell.css`). `src/home.css` styles Home,
`src/catalog.css` the examples page.

## Stage and spotlight

A cobalt field is the stage: the hero of Home, the footer of every page and at
most one more moment per area. One warm light, `--spotlight`, marks what matters
on it. Yellow text belongs on cobalt or dark only, never on white. Everything
else is white, or `--product-page` in dark mode, with ink text and
`--product-accent` for links and actions.

Headings use Familjen Grotesk (`--product-display`, weight 600, tight spacing).
All other text uses the system font, code uses the monospace font. Buttons are
pills. Controls are at least 44 px tall. Pictures and panels have a radius of 14
to 18 px. Separate content with space and hairlines, without shadows, gradients
or tinted tags. Text contrast is at least 4.5:1, large type and control outlines
at least 3:1, in both appearances.

## The hero

The hero draws a real dependency tree with the GraphSpotlight engine: the npm
packages that `npm install jest` brings along. `update-hero-data.mjs` writes the
dataset. Rings show the distance from jest. A beam points at the selected package
and the way from jest is highlighted and named.

The graph has no camera, so the wheel and touch always scroll the page. Pointing
or tapping selects the nearest package. The search field does the same for the
keyboard, and the text next to it states the name, the way and the number of
connections. A tour moves the light until someone points, taps, searches or
pauses it. It does not start under reduced motion, waits while the hero is out of
view, and is not announced to screen readers.

## Below the hero

The showcase shows pictures of real apps from `showcase.json`, one per
appearance. The layout switch draws one small dataset in five layouts and loads
when it comes near the screen. After the code, the fit and the feature sections
come the three newest blog posts.

On screens up to 940 px a Menu button opens the site links. Nothing scrolls
sideways except code.
