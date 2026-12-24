---
'@graphspotlight/core': minor
'@graphspotlight/engine': minor
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

The `graph` prop and every function that loads a graph accept readonly data, such
as an `as const` literal. The new type is `RawGraphInput`.

**Breaking for TypeScript:** `GraphProps['graph']` and `GraphEngineOptions['graph']`
are readonly. Declare data that you change yourself as `RawGraph`.
