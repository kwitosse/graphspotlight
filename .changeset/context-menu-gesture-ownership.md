---
'@graphspotlight/interactions': minor
'@graphspotlight/engine': minor
---

Route opt-in Vanilla menu requests through the viewer's pointer and keyboard
targets. Suppress host requests during active gestures. Use
`contextMenuTiming: 'native'` to leave the native menu available when the host
declines or observes the request. Return `true` or prevent the native event
when the host opens a menu. The explicit right-button pan option retains its default deferred
timing so that the press can qualify as a pan.
