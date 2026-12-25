import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

// Vite builds Home and the examples page from one entry, so they share the
// header, footer, styles and controls. Each published page keeps only its part.
function removeSection(html, name) {
  const start = '<!-- ' + name + ' -->'
  const end = '<!-- /' + name + ' -->'
  const from = html.indexOf(start)
  const to = html.indexOf(end)
  if (from < 0 || to < from) throw new Error('Missing page section: ' + name)
  return html.slice(0, from) + html.slice(to + end.length)
}

const heroPreload = /<script id="hero-preload">[\s\S]*?<\/script>\s*/

function markCurrent(html, href, label) {
  const link = `<a href="${href}">${label}</a>`
  if (!html.includes(link)) throw new Error('Missing site link: ' + label)
  return html.replace(
    link,
    `<a href="${href}" aria-current="page">${label}</a>`
  )
}

function escapeHtml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
}

/** The newest posts, with the same pictures as the blog. */
function renderPosts(posts) {
  const cards = posts
    .slice(0, 3)
    .map(
      (post) =>
        `<article class="showcase-card"><div class="shot"><img src="./blog/media/${post.cover.slice('/blog/media/'.length)}" width="${post.coverSize.width}" height="${post.coverSize.height}" alt="" loading="lazy" decoding="async"></div><h3><a href=".${post.path}">${escapeHtml(post.title)}</a></h3></article>`
    )
    .join('')
  return `<section class="home-posts" aria-labelledby="posts-title"><header class="section-head"><h2 id="posts-title">From the blog</h2><a href="./blog/">All posts</a></header><div class="showcase-grid">${cards}</div></section>`
}

export async function writeHome(output, posts) {
  const file = path.join(output, 'gallery/index.html')
  const shell = await readFile(file, 'utf8')
  // The public preview can exclude comparison guides. Use the rendered
  // overview as the source of links, never a separate release switch.
  const docs = await readFile(path.join(output, 'docs/index.html'), 'utf8')
  const compare =
    docs.match(/<nav class="compare-links"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? ''
  for (const [, href] of compare.matchAll(/href="([^"]+)"/g)) {
    if (!existsSync(path.join(output, href)))
      throw new Error('Missing comparison: ' + href)
  }
  const home = markCurrent(removeSection(shell, 'catalog'), '../', 'Home')
    .replace('<body>', '<body class="home">')
    .replace('href="#example-search"', 'href="#hero-title"')
    .replace('Skip to example search', 'Skip to overview')
    .replaceAll('href="#examples"', 'href="../gallery/#examples"')
    .replaceAll('href="../', 'href="./')
    .replaceAll('"./assets/', '"./gallery/assets/')
    .replace('<!-- home-posts -->', () => renderPosts(posts))
    .replace('</footer>', () => compare + '</footer>')
  await writeFile(path.join(output, 'index.html'), home)

  if (!heroPreload.test(shell)) throw new Error('Missing hero preload')
  await writeFile(
    file,
    markCurrent(removeSection(shell, 'home'), '#examples', 'Examples')
      .replace(heroPreload, '')
      .replace(
        /<title>[^<]*<\/title>/,
        '<title>Interactive Graph Visualization Examples | GraphSpotlight</title>'
      )
      .replace(
        /(<meta\s+name="description"\s+content=")[^"]*/,
        '$1Working graph examples for TypeScript, React and Vue. Browse by category, open a live demo and read its source code.'
      )
  )
}
