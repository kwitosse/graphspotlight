# Portable graph export acceptance example

From `graph-library`, build the library and run the example independently of
the gallery. The graph, positions and styles are in `main.ts`.

```sh
pnpm build
pnpm exec vite build examples/vanilla/portable-export --config examples/vanilla/vite.config.ts --outDir ../../../dist/examples/vanilla/portable-export --emptyOutDir --base ./
pnpm exec vite preview --outDir dist/examples/vanilla/portable-export --host 127.0.0.1 --port 4192 --strictPort
```

Open http://127.0.0.1:4192, choose scope, format and background, then choose
**Prepare file** and download it. Selection initially includes the two pipeline
nodes and their connecting edges. The sample declares a missing primary font
followed by local fallbacks, so font availability and glyph coverage can vary
between hosts. PNG resolution is independent of viewport zoom and device DPR.

From another terminal, use the installed Playwright Chromium to save and
independently reopen representative outputs. Supply a new output directory.

```sh
node examples/vanilla/portable-export/check.mjs http://127.0.0.1:4192 /tmp/graphora-portable
```

The installed UI check builds and packs with the shared consumer helper,
installs the React and Vanilla public packages into a fresh directory, and
bundles only those installed imports. It verifies equal PNG/SVG bytes for the
same fixture and confirms that unmount and destroy remove both canvases.
This check runs a clean package build, so run it separately from the preview
build and other builds.

```sh
node examples/vanilla/portable-export/check-installed.mjs /tmp/graphora-export-ui.json
```

| Status                 | Export coverage                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Existing contract      | Viewport, visible graph and selection; measured body and route bounds; bounded PNG/SVG; explicit Canvas/HTML omissions; separate single-page Chromium PDF.                                                                                                                                                                                                                                   |
| Reproduced defects     | SVG collapsed spaces in measured labels. Detached opaque PNG backgrounds had partially transparent border pixels at fractional backing dimensions. Both have regressions in the installed consumer. The dark fixture also exposed background-colored halos on light label backplates, now covered by SVG serialization and detached Canvas-renderer regression tests.                        |
| Example acceptance     | DPR and PNG resolution 1, 1.25, 1.5 and 2; three zoom/scope combinations; dark, light and transparent backgrounds; reopened SVG routes, markers and Unicode strings; decoded PNG and unchanged live bitmap.                                                                                                                                                                                  |
| Separate evidence      | Existing renderer checks cover managed asset fallback. Browser recovery tests cover encoder and allocation failures. `pnpm export:check /absolute/new-directory` runs installed API/CLI PNG, SVG and PDF jobs, retains the input, and checks independent reopen, PDF page boxes and browser cleanup.                                                                                         |
| Outside the contract   | Automatic font embedding and HTML rasterization, per-side export padding, multi-page PDF, 3D and Geo composition. An asymmetrically fitted live viewport can be exported with numeric export padding.                                                                                                                                                                                        |
| Open visual acceptance | Cross-host font coverage, common selection/legend meaning and card/group presentation remain with [VIS-04](https://github.com/kwitosse/graph-tool-research/issues/109), [VIS-05](https://github.com/kwitosse/graph-tool-research/issues/110), [VIS-06](https://github.com/kwitosse/graph-tool-research/issues/111) and [VIS-07](https://github.com/kwitosse/graph-tool-research/issues/112). |

Use the [bitmap](../../../docs/concepts/bitmap-export.md),
[SVG](../../../docs/concepts/svg-export.md) and
[headless](../../../docs/guides/headless-export.md) guides for options and limits.
