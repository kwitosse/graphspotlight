---
'@graphspotlight/renderer': patch
---

SVG export no longer fails when a label contains a control character or half of
an emoji, which imported data sometimes does. The export writes the replacement
character `�` instead.
