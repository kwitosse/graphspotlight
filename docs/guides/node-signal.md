# Signal one graph message

Briefly highlight a node to signal a new message. Use this for short,
acknowledgeable notifications that must not change selection or focus.

<a href="../../storybook/?path=/story/node-signal--acknowledge-message" target="_self">Open the acknowledgement recipe</a>
to deliver one synthetic message to Gateway. The host adds a dashed contour
for 1.8 seconds. It uses a dark and a light edge in both graph themes and
keeps a screen-pixel gap outside the ordinary selection outline.

Use the renderer's screen-space HTML layer with pass-through input. Reposition
the contour from the rendered node and viewport so it follows zoom and pan.
The layer uses the target's circle as its geometry. It can cross another node
in a crowded view. It does not route around neighboring items or create
interactive marks.

The contour is static on reduced-motion devices. Otherwise a secondary accent
animates once for 420 ms while the main contour stays visible. This uses browser
animation on the HTML element. It does not request graph frames during the
animation. Turning on reduced motion stops the accent during the signal. The
host publishes the acknowledgement in a native status region independently of
the drawing.

Cancel the contour, hide the page, or dispose the graph to release the active
signal. The host clears its timer and stops the accent when removing the layer.
The sample accepts one message per mount. The contour is separate from hover,
selection, focus and graph picking.

An active HTML layer appears in the omitted-layer metadata for PNG and SVG.
Neither file includes the transient signal. An inactive contour has no layer
entry in the export report. Share the acknowledgement text separately when the
recipient needs to know that the event occurred.
