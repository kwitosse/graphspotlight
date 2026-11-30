# React 19 host-owned editor

Run the app from a separate directory with the packed SDK dependencies.
From the SDK checkout, supply the directory containing one complete set of
tarballs and a new directory outside the workspace.

```sh
node scripts/stage-react-host-editor.mjs ./dist/release-candidate/tarballs ../host-editor
cd ../host-editor
npm install --package-lock-only
npm ci
npm run typecheck
npm run build
npm run dev
```

Drag from **Source.out** to **Target.in** and choose **Apply proposal** to
update the app's graph. **Discard proposal** leaves it unchanged. Switch to
SDK commit mode to see the built-in store update. The port handles claim the
connection gesture. The node body remains available for node dragging.

Open `/?demo=context-menu` for host-owned actions on a node, link or empty
canvas. The wrapper subtracts the graph surface's client bounds before
calling `engine.pick`. `contextMenuEventFromPick` supplies the item data,
workspace coordinates and trigger. Keyboard users can focus the graph and
press Shift+F10. The example returns focus to the graph when dismissed.
