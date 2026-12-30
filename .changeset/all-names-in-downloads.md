---
'@graphspotlight/engine': patch
'@graphspotlight/renderer': patch
---

Downloads from the menu show the names of all nodes in large graphs. SVG and PDF use as large a drawing as the names need, and PNG uses the largest picture that the browser can make. `exportSvg` accepts `maxDimension` up to 1,000,000, and with `includeOmittedLabelCount` its result says how many labels are not in the file.
