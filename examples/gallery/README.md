# Home and the examples page

`index.html` holds both pages. `scripts/site-home.mjs` publishes the part
between the `home` markers at `/` and the part between the `catalog` markers at
`/gallery/`. `catalog-html.ts` fills in the lists at build time and
`src/catalog.ts` runs the filters, inline and without the page's module.

## Add an app

1. Add an entry to `showcase.json`. The order in the file is the order on the
   page.

   ```json
   {
     "id": "react-service-map",
     "title": "Find the service that breaks checkout",
     "text": "One or two short sentences.",
     "home": false
   }
   ```

   The card opens the example with the same `id` in `examples/manifest.json`.
   For any other page set `href`, relative to `/gallery/`, for example
   `"href": "../react/my-app/index.html"`.
   Home shows the first five entries, two large and three small. `"home": false`
   keeps an entry off Home. The examples page always shows all of them.

2. Take the pictures from an assembled site:

   ```sh
   node scripts/capture-showcase.mjs --base http://127.0.0.1:4321 <id>
   ```

   They end up in `showcase/<id>-light.webp` and `showcase/<id>-dark.webp`
   (1200 × 750). Add a recipe to the script when the start state does not show
   what the app is for. The build stops when a picture is missing.

   Do not add an app whose picture shows map tiles. The release replaces such
   pictures, because it ships no third-party map data.

## Add a picture of a diagram or a tool

"Kinds of diagrams" and "Tools for people who use your graph" show examples from
the Storybook. Add the story to `diagrams` or `tools` in `pictures.json`, then
take its pictures from an assembled site:

```sh
node scripts/capture-gallery-pictures.mjs --base http://127.0.0.1:4321 <story>
```

They end up in `pictures/<story>-light.webp` and `pictures/<story>-dark.webp`
(800 × 500). Set a window width in the script when names are missing or too
small.

The search on the page also finds every example in
`apps/storybook/content/showcase/`. Nothing has to be added for that. For a story
that is not listed there, set its `chapter` in `pictures.json`, or add it to
`more` when it needs no picture.

## Add an example

List it in `examples/manifest.json` and in one chapter of `chapters.json`, then
run `node scripts/capture-gallery-previews.mjs <id>` for its small pictures in
`previews/` (light) and `previews/dark/`.

## Templates

The Templates section appears when `examples/templates/templates.json` exists.
`readTemplates()` in `catalog-html.ts` is the only place that knows its field
names. The pictures are `examples/templates/previews/<id>-light.webp` and
`<id>-dark.webp`.
