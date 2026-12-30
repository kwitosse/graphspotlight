---
'@graphspotlight/engine': patch
'@graphspotlight/adapter-csv': patch
---

The code of the library takes about 0.4 MB less memory in apps built with esbuild. Four characters outside of Latin-1 in one expression made the browser store the whole file with two bytes per character.
