---
'@graphspotlight/renderer': patch
---

Break wrapped labels where readers expect it: Chinese and Japanese lines no
longer start with a closing mark or end with an opening one, Thai, Lao, Khmer
and Burmese break between words, and names such as `payment-gateway` break after
their hyphen.
