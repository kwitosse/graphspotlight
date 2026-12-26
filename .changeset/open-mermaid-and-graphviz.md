---
'@graphspotlight/adapter-diagram': minor
---

New optional package that opens Mermaid flowcharts (`parseMermaid`) and Graphviz DOT files (`parseDot`) as a graph with groups, labels, shapes, colors and link addresses. Mistakes are reported with their line and column. Valid parts without a counterpart, such as fonts or invisible links, are listed in `issues` and do not stop the import. No other package gets larger.
