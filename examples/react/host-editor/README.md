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
SDK commit mode to see the built-in store update. The port model uses
`getPortPosition` to center its ports. Start a connection from the center or
drag near a node's edge to move it. The position callback also supplies the
world coordinate used by attached edges.

Open `/?demo=keyboard` to edit connections using native buttons and a
labelled select. Tab to **Start from Source output**, choose a destination,
confirm and approve. **Move connection target** changes an existing edge
and preserves its ID. Escape cancels and focus returns to the initiating
button. **Undo** and **Redo** replay committed edits.

Open `/?demo=context-menu` for host-owned actions on a node, link or empty
canvas. The optional `onContextMenu` callback supplies the item, coordinates,
trigger and native event. The example suppresses the browser menu and renders
its own actions. Keyboard users can focus the graph and press Shift+F10.
The example returns focus to the graph when dismissed.

Open `/?demo=renderer` to collapse an app-owned group, toggle the Canvas layer,
change the theme and download PNG or SVG. The factory owns its Canvas visuals.
The component supplies a new renderer for every engine. In `onReady` the host
reapplies its group definition and collapsed IDs to that engine and registers a
fresh layer in an engine-owned extension. The app retains the layer's visible
state and the controlled selection across engine changes. The extension releases
the previous layer during teardown, including React Strict Mode's development
mount and cleanup cycle.
