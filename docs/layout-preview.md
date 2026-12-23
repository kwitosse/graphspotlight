# Preview an arrangement

Call `engine.startLayoutPreview(layout)` to compute an arrangement without changing source positions. Use it when people should apply or discard a
new layout after seeing it.

The framework-independent Engine owns this workflow;
React applications call the same API through their Engine reference.

```ts
const preview = engine.startLayoutPreview(layout)
await preview.ready
// Show Apply / Discard. The camera, selection and focus are preserved.
await preview.apply() // one atomic source/synthetic position publication
// Or: preview.discard()
```

`ready` resolves when presentation is available; `finished` resolves only after
Apply. Discard, supersession and failures reject these promises. Both promises
have internal rejection handlers, but applications should handle errors for their
UI. Repeated Apply shares `finished`; calling Apply on an obsolete handle rejects.
A preview does not request animation, so reduced-motion users see the same held
candidate without forced movement.

`getState()` identifies the run, status, captured source version, optional view
identity and immutable candidate `positions`. Positions are a **partial patch**,
not a second graph. To calculate explicit Fit or Focus targets, merge them with
`engine.viewSnapshot()` only while state is `preview` and source version and view
identity still match. Direct `setViewport` changes and camera-only `animateViewport` preserve pending
and ready previews and position-only Restore. Camera animation uses its camera
intent guard rather than claiming layout position ownership. New position
animations still supersede preview. Fit/Focus remain explicit.

Standard Canvas rendering, Engine picking and rendered SVG/image exports share
the held coordinates. Details can show the picked node's displayed coordinates
alongside canonical source business data. Label exports as previews using the run
ID and source version. Call `engine.render()` before renderer export if a scheduled
frame has not yet painted. Core JSON serialization deliberately retains committed
source coordinates.

During preview, routes and staged label placements use the existing presentation
fallbacks; newly computed artifacts are installed by Apply. Independent world
annotations do not move. Map projections or custom renderer position overrides
may ignore world positions: applications using those overrides must explicitly
provide compatible preview behavior or disable these controls. This API reports
an Engine position overlay, not a guarantee about an arbitrary renderer.

Source, view, geometry, newer layout/simulation/animation, controlled coordinates,
actual drag publication and unmount retire old preview work. Plain pointer clicks,
selection and details inspection preserve the candidate. Dragging starts from the
visible coordinates; source writes flow through the existing drag path. The
optional layout update controller invalidates position work when its operative
fixed/controlled pin sets change. Applications owning other pin settings must call
`engine.cancelPositionWork()` before changing them.

After Apply, `preview.restore()` can restore prior positions once, only while its
exact source/view/geometry/position-owner basis still matches. It refuses with an
explanation after intervening data or ownership changes, or when a moved node had
no previous position. Restore never rolls back source data, camera or focus and
does not restore routes/annotation history.

The Vanilla and thin React `layout-updates` examples include the complete workflow,
explicit Fit/Focus, picking details and an SVG download labeled with its preview
run. Load Gateway neighbors, then open “Try an arrangement before applying it”.
