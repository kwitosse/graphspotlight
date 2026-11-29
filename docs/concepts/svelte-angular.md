# Svelte and Angular bindings

The experimental bindings render an application-owned graph with the shared
GraphSpotlight engine. Give the component a sized parent.

## Svelte 5

Import `Graph` from `@graphspotlight/svelte` into a Svelte 5 application. Pass
`graph` and an optional `onselectionChange` callback.

```svelte
<Graph {graph} onselectionChange={(selection) => console.log(selection)} />
```

[Open the Svelte example](../../svelte/basic/index.html).

## Angular

Import `GraphComponent` from `@graphspotlight/angular` in your standalone
component. Use the `graphspotlight-graph` selector. The component uses signal
inputs and works with zoneless change detection.

```html
<graphspotlight-graph [graph]="graph()" (selectionChange)="select($event)" />
```

[Open the Angular example](../../angular/basic/index.html).

For a Worker layout, pass a `createLayout` factory. Each binding cancels an
unfinished run and disposes its factory-created layout when the inputs change
or the component unmounts.
