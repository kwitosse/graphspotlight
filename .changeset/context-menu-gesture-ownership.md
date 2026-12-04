---
'@graphspotlight/interactions': minor
'@graphspotlight/engine': minor
---

Route opt-in Vanilla menu requests through the viewer's pointer and keyboard
targets. Suppress host requests during active gestures. Use
`contextMenuTiming: 'native'` to leave the native menu available when the host
declines. The explicit right-button pan option retains its default deferred
timing so that the press can qualify as a pan.
