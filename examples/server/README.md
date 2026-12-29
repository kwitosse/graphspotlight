# Graph pictures on a server

Draws a graph in Node.js, without a browser, and writes three files into `out`:

- `graph.svg`
- `graph.png`, twice as sharp as the screen
- `report.eml`, an e-mail with the picture in it. Open it in your mail app.

```sh
npm install
npm start
```

To use your own font, pass the path of a TTF, OTF or WOFF file:
`npm start -- ./Inter-Regular.ttf`. Without one, the picture uses a font of the
machine. Many servers have none, and the PNG then stops with an error.

[`mail.mjs`](mail.mjs) has the graph and the e-mail. The
[guide](../../docs/guides/server-images.md) explains all options.
