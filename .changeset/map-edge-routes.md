---
'@graphspotlight/adapter-maplibre': minor
---

Draw map edges along their real route. `edgeRoute` returns a list of
`[longitude, latitude]` pairs for an edge, and lines, names, arrows, clicks, moving
dots and exports follow it at every zoom. `getState().routeIssues` names routes with
mistakes. Names on a map now have a halo in the background color of the theme.
`projectGeo` answers while a layer draws. A click right after the first hover no
longer gets lost while dots move along the edges.
