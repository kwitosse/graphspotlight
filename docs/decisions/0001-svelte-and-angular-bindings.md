---
search: false
---

# Experimental Svelte and Angular bindings

> Decision record. For current behavior, check the linked guides and public API.

Each binding mounts a Canvas renderer and a GraphEngine and attaches the public
input adapter. Graph changes update the engine. Selection, viewport events and
layout errors are sent back to the application. The host owns canonical graph
data and any application UI.

The Svelte component uses Svelte 5 runes and ships Svelte component source and
declarations. Angular uses a standalone component with signal inputs and
outputs. Its package uses Angular partial compilation. Both are optional
framework peers with independent package entry points.

A layout supplied through `createLayout` belongs to that mount. The binding
cancels its current run and disposes the owned layout on replacement or
teardown. This gives Worker layouts an explicit lifetime without transferring
ownership of application state to the binding.

The packed Svelte component's declarations and server render were checked with
Svelte 5.0.0 and 5.59.2. The package strips TypeScript from the component source
so the early Svelte 5 compiler can consume it. Angular's signal inputs and
standalone metadata were checked with Angular 20.3.0.
