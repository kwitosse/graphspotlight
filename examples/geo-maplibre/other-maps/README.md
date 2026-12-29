# A graph on other maps

The same small graph on Leaflet, Mapbox GL JS and deck.gl. For Leaflet,
`leaflet/main.ts` has everything. For the other two, copy `mapbox/mapbox-host.ts` or
`deckgl/deck-host.ts` into your app. The [guide](../../../docs/guides/other-maps.md)
explains the interface behind them.

Build the packages with `pnpm build` in the repository root, then:

```sh
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm --dir examples/geo-maplibre dev:other-maps
```

Open `http://127.0.0.1:4191/leaflet/`, `http://127.0.0.1:4191/mapbox/` or `http://127.0.0.1:4191/deckgl/`. No key and
no map service is needed: Mapbox GL JS 1.13 is the last free version, and the land
comes from `land.json`. That file is made from
[Natural Earth](https://www.naturalearthdata.com/), which is in the public domain,
with coordinates rounded to one decimal.

`tests/storybook/other-maps.spec.ts` runs the three pages in a browser.
