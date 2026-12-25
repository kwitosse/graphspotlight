---
'@graphspotlight/layouts': minor
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

New data no longer turns or mirrors an automatically arranged graph. Nodes stay
close to where they were and only make room for changes. Changes to names or
other data move nothing, and dragged nodes keep their place then. The first
picture and layouts that you choose yourself do not change.
`createInitialLayout({ previousPositions })` does the same for your own runs.
