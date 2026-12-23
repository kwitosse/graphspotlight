# Print a graph across two sheets

Print a graph across two A5 pages with matching continuation marks. Use this
when one page is too small for a readable export.

<a href="/storybook/?path=/story/two-sheet-print--follow-across-sheets" target="_self">Open the two-sheet print recipe</a>.
Choose **Print both sheets** and use the browser print dialog. Select 100%
scale when the dialog offers scaling. Use A5 landscape and disable browser
headers and footers if the dialog overrides those settings.

## How the two-page recipe works

The existing [PNG](../concepts/bitmap-export.md) and [SVG](../concepts/svg-export.md)
exports cover a viewport, graph or selection. The [headless PDF job](headless-export.md) fits its SVG on one
page. The recipe exports two adjacent 320 × 208 CSS-pixel viewports and
lays them into separate A5 landscape pages. It fixes zoom at one CSS pixel
per graph unit, sets a 12 mm margin and leaves the source graph in world
coordinates. The print overlay and pagination belong to the host document.

The sheets share the vertical cut at world x = 0. Find `handoff-east` on
both sheets. Sheet 1 marks its outgoing end and points to sheet 2. Sheet 2
marks its incoming end and points back to sheet 1. `return-west` does the
opposite. A reference names the original edge and its other sheet exactly
once per sheet. The original arrowheads stay at their targets. The two
local edges carry no continuation references.

Copy the TypeScript from the story for the fixed synthetic graph. Open the
returned HTML as a standalone document, or use a Blob URL in a preview
frame so fragment links stay in the print document. This profile uses two
explicit neighboring viewports, straight horizontal cut
edges and visible labels away from the cut. An arbitrary route could cross
a seam several times. It would need a route-intersection and reference-pair
policy before a general paginator could support it. Printer scaling,
printable regions and page imposition depend on the print setup. The checked
artifact is a two-page Chromium PDF.

## Editable Visio export is not included

An imported SVG can provide a visual handoff. An editable Visio handoff
needs native shapes and connected, directed connectors that retain source
IDs. Microsoft documents SVG graphics import, the VSDX package format and
Visio's separate shape-connection records.
[Graphics import](https://support.microsoft.com/en-gb/visio/import-or-insert-graphics-into-visio-drawings) ·
[MS-VSDX](https://learn.microsoft.com/en-us/openspecs/sharepoint_protocols/ms-vsdx/) ·
[Connect element](https://learn.microsoft.com/en-us/office/client-developer/visio/connect-element-connects_type-complextypevisio-xml)

Revisit for a named consuming workflow and a target Visio edition. A
candidate should open with file warnings enabled, let the operator move
and edit shapes while connectors stay attached, and save and reopen with
the expected IDs and directions. Agree up front whether positions, named
ports and groups must round-trip.
[Microsoft's file validation guidance](https://learn.microsoft.com/en-us/office/client-developer/visio/how-to-manipulate-the-visio-file-format-programmatically)

Before writing or distributing an adapter, verify the applicable rights
for the chosen specification revision and implementation, including
the license and notices of any dependency and stencil or font assets.
Microsoft separates permissions for its documentation and included
samples from patent coverage. Confirm coverage or terms for the exact
subset before committing to distribution.
[MS-VSDX intellectual property notice](https://learn.microsoft.com/en-us/openspecs/sharepoint_protocols/ms-vsdx/50c23601-c943-4ff2-b4a1-02445f52daf0#intellectual-property-rights-notice-for-open-specifications-documentation) ·
[Open Specifications Promise](https://learn.microsoft.com/en-us/openspecs/dev_center/ms-devcentlp/1c24c7c8-28b0-4ce1-a47d-95fe1ff504bc)
