---
'@graphspotlight/renderer': patch
---

SVG export writes labels that mix Hebrew or Arabic with Latin text, numbers or
punctuation in the same order as the canvas. Before, a label such as
`שלום (abc) 12!` came out reversed unless its style set `direction`.
