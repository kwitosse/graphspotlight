# Publish the extension

Publishing needs an explicit release decision. Nothing in this repository
uploads the extension on its own.

1. Create a publisher at the
   [Marketplace management page](https://marketplace.visualstudio.com/manage)
   with a Microsoft account. Its ID is part of the address of the extension and
   can never change.
2. Write that ID into `publisher` in `package.json`.
3. Raise `version`, describe the change in `CHANGELOG.md` and merge both. The
   pictures in the README are loaded from `listing/` on the main branch.
4. Run `pnpm --filter graphspotlight-project-graph run package`.
5. On the management page, choose the publisher, then **New extension**, then
   **Visual Studio Code**, and upload the `.vsix` from `dist/`. This way needs no
   access token.

Open VSX, which Cursor, VSCodium and others use, takes the same file. It needs an
Eclipse account with a signed publisher agreement and an access token:

```sh
npx ovsx create-namespace <publisher> -p <token>
npx ovsx publish dist/graphspotlight-project-graph-<version>.vsix -p <token>
```
