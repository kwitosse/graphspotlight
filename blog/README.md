# Blog

Every post is one Markdown file. The site build turns it into `/blog/<slug>/`,
adds it to the index and the Atom feed, and links it to its neighbors by date.

## Add a post

1. Save the cover as `blog/media/<slug>/cover.webp` (1600x900) and other
   pictures next to it, WebP only. Use pictures of the real library.
2. Write `blog/posts/<slug>.md`. The file name is the URL. All fields are
   required: `title` (80 characters), `description` (155), `date`
   (`2026-12-23`), `topic` (30), `cover` and `coverAlt`.
3. Run `pnpm blog:social`. It writes the PNG for link previews to
   `blog/social/`. Set `CHROMIUM_PATH` to use an installed Chromium. Repeat it
   whenever the cover changes.
4. Run `pnpm site:build` and open `/blog/`. With everything else already built,
   `pnpm blog:build:demos && node scripts/assemble-site.mjs` is enough.

## Write in Markdown

- Start with the first paragraph. The title is the only H1; use `##` below it.
  Two or more of these sections also appear as a list next to the post.
- Name the language of each code block. Add a file name with `tsx [App.tsx]`.
- A picture on its own line is a figure. Its title becomes the caption:
  `![What it shows](/blog/media/<slug>/x.webp "Caption")`.
- Link inside the site with absolute paths, such as `/docs/guides/layouts.html`.
- Raw HTML is shown as text.
- Embed a demo with a code block whose language is `demo`:
  `{ "src": "/blog/demos/<name>/index.html", "title": "...", "height": 520 }`
  Add `"phoneHeight": 760` when the demo stacks its parts on a phone.

A demo lives in `blog/demos/<name>/` with an `index.html` and a `main.ts` or
`main.tsx`. Put `<!-- product-appearance:follow -->` in its head to follow the
site's light and dark setting. Share a demo between posts where you can.

The build stops with the file name and the reason when a field, picture, alt
text, demo or social card is missing or invalid. Posts with the same date are
sorted by file name.
