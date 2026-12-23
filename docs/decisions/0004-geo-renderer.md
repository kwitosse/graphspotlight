---
search: false
---

# 0004 Extended geographic renderers

> Decision record. For current behavior, check the linked guides and public API.

**Status** — Deferred. The scoped flat MapLibre overlay remains the supported
geographic renderer.

Compare the existing overlay, native GeoJSON style layers, deck.gl and a
MapLibre custom WebGL layer on equal, simplified flat point and line scenes.
The acceptance workload keeps separate evidence for initialization, transfer
and update, projection, draw and pick. This comparison does not validate
additional camera capabilities, custom graph visuals, labels or export parity.

## Ownership

The app continues to own the native map, its camera, style and source data.
GraphSpotlight's current adapter owns a separate Canvas presentation and picks
scoped to its current render revision. Native GeoJSON layers move the graph's
style, projection, tile order and feature querying to MapLibre. An app still
maps each returned feature ID to its source record. deck.gl would own layer
state and picking, with a separate overlay by default or a shared WebGL context
when interleaved. An interleaved layer would need explicit compatibility tests
against the pinned map host and its style changes. A custom layer would use the
host's WebGL context and style order, with our code responsible for GPU
resources, draw setup, recovery, graph styling and picking.

## Local spike

Chromium 149.0.7827.55 and SwiftShader ran on Linux with a four-vCPU quota,
MapLibre 6.19.0 and a 640 × 400 CSS pixel viewport at DPR 1. Each mode used
identical source coordinates and relationships on a solid local Mercator style.
The two workloads had 4 and 512 points and 2 and 510 links respectively. The
spike moved the camera and reloaded the same source with shifted coordinates
three times per configuration. Timings are milliseconds, with one sample for
initialization and medians for updates, camera frames and picks.

| Points | Path         | Native map init | Layer init | Replace data | Camera to final frame | Pick known control |
| ------ | ------------ | --------------- | ---------- | ------------ | --------------------- | ------------------ |
| 4      | Canvas       | 119.9           | 61.1       | 5.3          | 9.1                   | 0.4                |
| 4      | GeoJSON      | 109.4           | 469.7      | 14.8         | 40.0                  | 2.6                |
| 4      | Custom WebGL | 129.4           | 51.1       | 8.1          | 23.4                  | 0.0                |
| 512    | Canvas       | 93.7            | 201.8      | 45.0         | 57.7                  | 1.5                |
| 512    | GeoJSON      | 131.4           | 508.6      | 70.8         | 10.7                  | 4.0                |
| 512    | Custom WebGL | 68.5            | 16.3       | 20.0         | 7.3                   | 0.0                |

Canvas uses the public adapter, reloads engine data and reports the current
revision after each change. Projecting through the native host measured
0.0/0.3 ms of the camera sample and Canvas drawing measured 0.3/14.8 ms for
4/512 points. GeoJSON encoding measured 0.0/0.1 ms. The awaited `setData` call
measured 4.4/50.3 ms and includes worker transfer and native source update.
MapLibre owns projection and draw inside the integrated camera time. The
custom driver measured 0.0/0.3 ms of CPU Mercator conversion and 0.0/0.0 ms of
CPU buffer upload. Its 0.0/0.1 ms draw submission excludes GPU execution.
Zeroes reflect timer resolution. The known control picked the same original ID
on all 18 updates. Custom picking used a predetermined first CPU candidate
with the native projection, so its cost does not represent general picking.
A second run read the expected control-color pixel from each of the six
rendered scenes, including the custom layer after context recovery. The
locked workspace has no deck.gl. Measurements cover the three installed
paths, with deck.gl assessed by its ownership and integration needs.

Against the installed 6.19.0 declarations, `render` is
`(gl: WebGL2RenderingContext, options: CustomRenderMethodInput) => void`.
`onAdd` and `onRemove` receive the host map and `WebGL2RenderingContext`.
The Mercator shader reads `options.defaultProjectionData.mainMatrix`. The host
owned the framebuffer and map lifecycle. The experiment owned its own program,
vertex array and buffer and reinstalled its layer on `style.load`. The
style replacement increased initialization calls from one to two. Deliberate
WebGL context loss and restoration increased them to three, restored a draw
and recorded zero attempts to draw with an invalid program. A real driver
would also need guards for async source work, shader variants and texture
lifetime.

## Capability matrix

| Capability               | Separate Canvas today                                                | Native GeoJSON                                                                        | deck.gl                                                                             | Custom WebGL                                                                                                           |
| ------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Rotation and perspective | Flat north-up Mercator                                               | MapLibre transforms native geometry. Graph picking and export need matching coverage. | Depends on pinned overlay mode and host integration.                                | Needs shader projection variants and matching hit geometry. Flat Mercator exercised.                                   |
| Labels                   | Graph renderer policy within the overlay.                            | Symbol style, glyphs and collision run in MapLibre.                                   | App supplies text layers and collision choices.                                     | App builds glyphs and label placement or coordinates native symbol layers.                                             |
| Custom visuals           | Authorized graph layers in the existing overlay.                     | Style primitives and registered icons.                                                | Layer-specific rendering and extension code.                                        | App supplies all shaders, textures and visuals.                                                                        |
| Groups                   | Geo proximity clusters. Arbitrary synthetic graph nodes are omitted. | GeoJSON features or native proximity clustering.                                      | Layer or app defines group identity and source attribution.                         | App owns group derivation and identity.                                                                                |
| Occlusion                | Overlay is above the native map surface.                             | Native placement and depth policies.                                                  | Shared depth depends on interleaving and layer implementation.                      | `2d` draws in style order. A `3d` layer can use the shared depth buffer.                                               |
| Tile-layer order         | One overlay over the completed native frame.                         | Native style order.                                                                   | A separate overlay is above the map. An interleaved layer needs verified placement. | MapLibre custom-layer placement in app style.                                                                          |
| Export                   | Supported flat composite with eligible layers and attribution.       | Native framebuffer capture needs an explicit scope and attribution.                   | App must capture the right buffers and layer state.                                 | Host frame capture must verify depth, attribution and current revision. No vector graph export follows from a GL draw. |

The benchmark isolates small primitive scenes and has no representative glyph,
custom visual, occlusion or export workload. Keep the supported overlay scope
flat. Revisit native layers first when an app needs a graph primitive between
specific tile layers and can supply a representative style, source and picking
workflow. Treat bearing, pitch, globe and terrain as separate capability
proposals, each with projection, rendered-pixel, pick and export evidence.
