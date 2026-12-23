---
'@graphspotlight/renderer': minor
---

Node labels stay readable where edges pass behind them. The background-colored
halo around the text is wider by default (`max(4, fontSize / 2.4)`), and labels
sit slightly lower (`max(6, fontSize * 0.75)`) so that arrowheads stay visible.
Set `labels.haloWidth` and `labels.nodeGap` to restore earlier values.
