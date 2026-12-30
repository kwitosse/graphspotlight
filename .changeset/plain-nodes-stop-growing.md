---
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/engine': minor
---

Plain nodes (circles, other shapes and icons) now stop growing at twice their size when people zoom in, so crowded places come apart. Up to zoom 2, nothing changes. Cards, nodes with a picture or a size of their own, and closed groups keep growing. Pictures that you export with a `scale` above 2 follow the same rule. To get the old look back, set `maxSize: 0` in the theme, for example `theme={{ node: { maxSize: 0 } }}`, or in a node style or style rule.
