# create-graphspotlight

Starts a small app that draws an interactive graph with
[GraphSpotlight](https://graphspotlight.dev).

```sh
npm create graphspotlight@latest my-graph -- --template react
```

Templates: `react`, `vue`, `svelte`, `angular` and `typescript`. In a terminal, the
command asks for what you leave out. It needs Node.js 20 or newer. The Angular
template needs the Node.js version that Angular asks for.

The app comes with an `AGENTS.md` that points coding assistants to the guide of the
installed GraphSpotlight version.

In this repository, the templates are copied from `examples/starters` when the package
is packed. Edit them there. `pnpm consumer:create:check` packs the command, creates
all five apps with the packages of this checkout and opens them in a browser.
