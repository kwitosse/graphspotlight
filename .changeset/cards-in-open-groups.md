---
'@graphspotlight/engine': patch
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

The automatic layout no longer stacks cards when groups are open. Cards and
group boxes do not overlap. It also
works with measured node sizes, where it failed with an error before. Automatic
pictures with open groups look different than before. Pictures without groups do
not change.
