---
'@graphora/layouts': minor
---

Move the browser Worker adapters (`createBrowserWorkerForceLayout`,
`createBrowserWorkerForceSimulation`, `createBrowserWorkerLayout`,
`createBrowserWorkerIncrementalLayout`, `BrowserWorkerForceLayoutTransport`,
`BrowserWorkerLayoutTransport`) to the new `@graphora/layouts/browser` subpath.
Apps that only use CPU layouts, including `@graphora/react` and
`@graphora/vue` consumers, no longer get three unused Worker files emitted
(#389). Types stay importable from the root entry.
