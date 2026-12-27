---
'@graphspotlight/renderer': minor
---

Export sharper and more complete files. Custom visuals without an `svg` hook and
node images have up to three pixels per CSS pixel in SVG and PDF files. Many large
images lose some sharpness instead of making the export fail. With auto display
detail, exports of the whole graph or a selection show all labels and icons, also
when the live view is zoomed out. SVG and PDF exports accept `scale: 'fit'`, as image
exports do, so that a file of the whole graph does not depend on the camera.
