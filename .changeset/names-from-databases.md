---
'@graphspotlight/core': patch
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
'@graphspotlight/adapter-gexf': patch
'@graphspotlight/adapter-graphml': patch
'@graphspotlight/export-browser': patch
---

Load a graph whose data has `null` or a number as a label, as databases and JSON services
return them. One missing name used to keep the whole graph from loading. `null` means no
label, and a number is shown as text. The types stay as they are.
