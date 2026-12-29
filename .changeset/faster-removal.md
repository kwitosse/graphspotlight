---
'@graphspotlight/renderer': patch
---

Remove nodes from a large graph faster. With 5,000 nodes, removing or replacing five of
them keeps the browser busy for about half as long, and for about a quarter less if
their edges cross the whole page. Only the parts of the picture that changed are
painted. Curved edges that change no longer repaint everything around them.
