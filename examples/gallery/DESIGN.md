# GraphSpotlight start page and gallery

Home, the examples page and the blog share one header, footer and set of tokens
(`examples/shared/product.css`, `src/shell.css`). `src/home.css` styles Home,
`src/catalog.css` the examples page.

## One system on every page

Pages are white, or `--product-page` in dark mode, with ink text. Cobalt
(`--product-accent`) is the only accent. It marks links, the main action and what
is selected. There are no colored fields and no second accent, except the colors
that carry meaning inside a graph.

All text uses the system font, code uses the monospace font. The site serves no
web font. Titles are bold with tight spacing. The titles of Home and the docs
start page end in cobalt, with a small monospace label above.

| Part                                  | Rule                                                        |
| ------------------------------------- | ----------------------------------------------------------- |
| Buttons, fields, selects              | `--product-radius` (9 px), at least 44 px tall              |
| Main action                           | Cobalt. At most one per area                                |
| Get started in the header             | Ink, white in dark mode                                     |
| Other actions                         | White with a hairline                                       |
| Panels, pictures, code, framed graphs | `--product-panel` (14 px) with a hairline                   |
| Shadow                                | `--product-shadow`, only for the graph of a start page      |
| Tint                                  | `--product-active` for the current item, notes and the tour |

Code sits on a light panel with line numbers, on a dark one in dark mode. Header
and footer are part of the page and end in a hairline. Text contrast is at least
4.5:1, large type and control outlines at least 3:1, in both appearances.

## The hero

The hero draws, in a framed panel, a real dependency tree with the GraphSpotlight engine: the npm
packages that `npm install jest` brings along. `update-hero-data.mjs` writes the
dataset. Rings show the distance from jest. A beam points at the selected package
and the way from jest is highlighted and named.

The graph has no camera, so the wheel and touch always scroll the page. Pointing
or tapping selects the nearest package. The search field does the same for the
keyboard, and the text next to it states the name, the way and the number of
connections. A tour moves the selection until someone points, taps, searches or
pauses it. It does not start under reduced motion, waits while the hero is out of
view, and is not announced to screen readers.

## Below the hero

The showcase shows pictures of real apps from `showcase.json`, one per
appearance. The layout switch draws one small dataset in five layouts and loads
when it comes near the screen. After the code, the fit and the feature sections
come the three newest blog posts.

On screens up to 940 px a Menu button opens the site links. Nothing scrolls
sideways except code.
