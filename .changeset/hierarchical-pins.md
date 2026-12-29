---
'@graphspotlight/layouts': minor
---

`createHierarchicalLayout` arranges the other nodes around pinned ones. A pinned node takes its layer along, and nothing covers it. `findLayoutRuleConflicts()` takes the pinned nodes and edges as well and names pins that contradict the direction of the edges or the rules for layers. Without pins, pictures stay as they are.
