---
'@graphspotlight/engine': minor
'@graphspotlight/layouts': minor
'@graphspotlight/react': patch
---

Groups can have their own color, border and text through `style`, and a closed
group can show a second line through `summary`, for example a total.
`createGroupedLayout()` keeps the members of open groups together in any layout.
Connections across hidden nodes (`setViewProjection`) now also work with groups.
