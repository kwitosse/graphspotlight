import { readFileSync } from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vitepress'
import { appearanceHead } from '../../scripts/product-appearance-head.mjs'
import { bundleNotices } from '../../scripts/bundle-notices.mjs'
import { vitepressInterNotices } from '../../scripts/vitepress-inter-notices.mjs'

export default defineConfig({
  vite: {
    plugins: [bundleNotices(), vitepressInterNotices()],
    worker: { plugins: () => [bundleNotices({ worker: true })] }
  },
  // VitePress 1.6 leaves the 404 app shell empty for client routing. Reuse its
  // rendered theme in noscript so recovery links also work without JavaScript.
  transformHtml(html, _id, { page, content }) {
    if (page === '404.md')
      return html.replace('</body>', `<noscript>${content}</noscript></body>`)
  },
  // Only expose guides that survived this build's source filters.
  transformPageData(page, { siteConfig }) {
    if (page.relativePath !== 'index.md') return
    const pages = new Set(siteConfig.pages)
    if (pages.has('development-history.md'))
      page.frontmatter.historyLink = `${siteConfig.site.base}development-history.html`
    const section = 'compare'
    if (!pages.has(`${section}/index.md`)) return
    const featured: { name: string; slug: string }[] = JSON.parse(
      readFileSync(
        path.join(siteConfig.srcDir, section, 'featured.json'),
        'utf8'
      )
    )
    page.frontmatter.comparisons = featured
      .filter(({ slug }) => pages.has(`${section}/${slug}.md`))
      .map(({ name, slug }) => ({
        name,
        href: `${siteConfig.site.base}${section}/${slug}.html`
      }))
  },
  transformHead({ page }) {
    if (page === '404.md')
      return [['meta', { name: 'robots', content: 'noindex' }]]
  },
  appearance: false,
  lang: 'en-US',
  title: 'GraphSpotlight',
  description:
    'Build interactive network graphs with JavaScript and React. Explore practical guides, examples, and API documentation.',
  base: '/docs/',
  cleanUrls: false,
  outDir: '../dist/docs',
  lastUpdated: true,
  // TypeDoc, runnable examples, and source files are copied into the final site
  // after VitePress builds. scripts/check-site.mjs verifies all of these links.
  ignoreDeadLinks: [
    /api\/reference\//,
    /(?:vanilla|react|vue|svelte|angular|performance)\/[^/]+\/index$/,
    /source\//
  ],
  srcExclude: ['api/reference/**', 'task-plans/**'],
  head: [
    ['script', {}, appearanceHead('docs')],
    ['meta', { name: 'theme-color', content: '#324fe5' }],
    ['meta', { name: 'color-scheme', content: 'light dark' }]
  ],
  markdown: {
    lineNumbers: true,
    config(md) {
      const renderLink = md.renderer.rules.link_open!
      md.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
        const token = tokens[index]
        let href = token.attrGet('href') ?? ''
        // Root Markdown includes use paths relative to the repository.
        if (
          ['changelog.md', 'development-history.md'].includes(
            env.relativePath
          ) &&
          href.startsWith('docs/')
        ) {
          href = `./${href.slice('docs/'.length)}`
          token.attrSet('href', href)
        }
        if (
          env.relativePath === 'development-history.md' &&
          href === 'RELEASE_NOTES.md'
        ) {
          token.attrSet('href', './changelog.html')
        }
        // These pages/files belong to sibling applications, not VitePress.
        // An explicit target preserves file extensions and uses native navigation.
        if (
          /\/(?:api\/reference|reference|source\/examples|(?:vanilla|react|vue|svelte|angular|performance)\/[^/]+)\//.test(
            href
          ) ||
          /\.jsonl(?:[?#].*)?$/.test(href)
        ) {
          token.attrSet('target', '_self')
          if (href.startsWith('/api/reference/')) {
            token.attrSet('href', `/docs${href}`)
          }
        }
        return renderLink(tokens, index, options, env, renderer)
      }
    }
  },
  themeConfig: {
    siteTitle: false,
    logoLink: { link: '/', target: '_self' },
    logo: {
      light: '/brand/lockup-light.svg',
      dark: '/brand/lockup-dark.svg',
      alt: 'GraphSpotlight'
    },
    nav: [
      {
        text: 'Guides',
        items: [
          { text: 'Getting started', link: '/getting-started/' },
          { text: 'Layout guides', link: '/guides/layouts.html' },
          // Keep a following item so the preview overlay can strip the comma-terminated entry.
          { text: 'Compare', link: '/compare/' },
          { text: 'Example guides', link: '/examples/' }
        ]
      }
    ],
    sidebar: [
      {
        text: 'Getting started',
        collapsed: false,
        items: [
          { text: 'Start here', link: '/getting-started/' },
          { text: 'How it works', link: '/concepts/how-it-works.html' },
          {
            text: 'Your first JavaScript / TypeScript graph',
            link: '/getting-started/vanilla.html'
          },
          {
            text: 'Your first React graph',
            link: '/getting-started/react.html'
          },
          { text: 'Load your data', link: '/guides/data.html' },
          { text: 'Try your own CSV data', link: '/guides/csv-import.html' },
          { text: 'Browse examples', link: '/examples/' }
        ]
      },
      {
        text: 'Style a graph',
        collapsed: true,
        items: [
          { text: 'Style nodes and edges', link: '/guides/styling.html' },
          {
            text: 'Themes and style overrides',
            link: '/concepts/styling.html'
          },
          { text: 'Scales and legends', link: '/concepts/style-scales.html' },
          {
            text: 'Draw custom Canvas visuals',
            link: '/concepts/custom-canvas-visuals.html'
          },
          {
            text: 'Use HTML node cards',
            link: '/concepts/measured-html-nodes.html'
          },
          {
            text: 'Use SVG icons on nodes',
            link: '/guides/network-topology.html'
          },
          { text: 'Add annotations', link: '/concepts/annotations.html' },
          {
            text: 'Show activity along edges',
            link: '/concepts/edge-flow.html'
          },
          {
            text: 'Change detail as users zoom',
            link: '/concepts/semantic-zoom.html'
          }
        ]
      },
      {
        text: 'Add interactions and editing',
        collapsed: true,
        items: [
          {
            text: 'Add pointer interactions',
            link: '/guides/interactions.html'
          },
          {
            text: 'Selection, dragging and menus',
            link: '/concepts/interactions.html'
          },
          { text: 'Edit edges and ports', link: '/guides/editing.html' },
          {
            text: 'Resize selected nodes',
            link: '/concepts/selection-resize.html'
          },
          {
            text: 'Open a group as its own view',
            link: '/guides/group-scope.html'
          },
          { text: 'Add a minimap', link: '/concepts/minimap.html' },
          {
            text: 'Support keyboard and touch',
            link: '/concepts/accessibility-and-input.html'
          },
          {
            text: 'Add an accessible graph companion',
            link: '/concepts/graph-companion.html'
          }
        ]
      },
      {
        text: 'Arrange nodes and edges',
        collapsed: true,
        items: [
          { text: 'Choose and run a layout', link: '/guides/layouts.html' },
          {
            text: 'Choose a layout preset',
            link: '/guides/layout-guidance.html'
          },
          {
            text: 'Compare layouts and styles',
            link: '/guides/layout-lab.html'
          },
          {
            text: 'Preview a layout before applying it',
            link: '/layout-preview.html'
          },
          {
            text: 'Keep groups stable as they open',
            link: '/guides/local-groups.html'
          },
          {
            text: 'Arrange services in team lanes',
            link: '/guides/team-lanes.html'
          },
          {
            text: 'Route edges around obstacles',
            link: '/concepts/obstacle-routing.html'
          },
          {
            text: 'Control when layouts update',
            link: '/concepts/layout-updates.html'
          }
        ]
      },
      {
        text: 'Explore and share graphs',
        collapsed: true,
        items: [
          { text: 'Explore dependencies', link: '/guides/analytics.html' },
          {
            text: 'Build a dependency explorer',
            link: '/guides/dependency-explorer.html'
          },
          {
            text: 'Find and filter graph items',
            link: '/concepts/reusable-exploration.html'
          },
          {
            text: 'Save and revisit views',
            link: '/concepts/saved-views.html'
          },
          {
            text: 'Save graph queries',
            link: '/concepts/saved-graph-queries.html'
          },
          {
            text: 'Compare graph revisions',
            link: '/concepts/version-comparison.html'
          },
          {
            text: 'Share an investigation as a story',
            link: '/concepts/investigation-stories.html'
          },
          { text: 'Export PNG images', link: '/concepts/bitmap-export.html' },
          { text: 'Export standalone SVG', link: '/concepts/svg-export.html' }
        ]
      },
      {
        text: 'Integrate into an app',
        collapsed: true,
        items: [
          {
            text: 'Install the SDK and configure workers',
            link: '/getting-started/isolated-consumers.html'
          },
          {
            text: 'Use GraphSpotlight with React',
            link: '/concepts/react.html'
          },
          { text: 'Use GraphSpotlight with Vue', link: '/concepts/vue.html' },
          {
            text: 'Use GraphSpotlight with Svelte or Angular',
            link: '/concepts/svelte-angular.html'
          },
          { text: 'Model graph data', link: '/concepts/graph-data.html' },
          {
            text: 'Update data without losing context',
            link: '/concepts/data-reconciliation.html'
          },
          {
            text: 'Import and export GraphML',
            link: '/guides/graphml-exchange.html'
          },
          {
            text: 'Import and export GEXF',
            link: '/guides/gexf-exchange.html'
          },
          {
            text: 'Add a graph to a MapLibre map',
            link: '/guides/maplibre-overlay.html'
          },
          {
            text: 'Explore geographic infrastructure',
            link: '/guides/geographic-infrastructure.html'
          },
          {
            text: 'Export PNG, SVG and PDF from Node',
            link: '/guides/headless-export.html'
          },
          {
            text: 'Adapt real workflows and recipes',
            link: '/guides/real-workflows-and-recipes.html'
          }
        ]
      },
      {
        text: 'Advanced topics',
        collapsed: true,
        items: [
          {
            text: 'Mount, update and dispose a graph',
            link: '/concepts/engine-lifecycle.html'
          },
          {
            text: 'How rendering and layout fit together',
            link: '/concepts/rendering-and-layouts.html'
          },
          {
            text: 'Keep existing nodes in place',
            link: '/concepts/stable-incremental-layout.html'
          },
          {
            text: 'Insert nodes into a stable hierarchy',
            link: '/concepts/stable-hierarchy-insertion.html'
          },
          {
            text: 'Compose layouts into one update',
            link: '/concepts/layout-pipeline.html'
          },
          {
            text: 'Keep a simulation running',
            link: '/concepts/continuous-simulation.html'
          },
          {
            text: 'Tune forces by weight and structure',
            link: '/concepts/structural-force-accessors.html'
          },
          {
            text: 'Write a custom layout',
            link: '/guides/custom-layouts.html'
          },
          { text: 'Use GPU rendering and layout', link: '/guides/gpu.html' },
          { text: 'Build a 3D graph', link: '/concepts/spatial-graphs.html' }
        ]
      },
      {
        text: 'Troubleshooting and support',
        collapsed: true,
        items: [
          { text: 'Troubleshooting', link: '/troubleshooting.html' },
          {
            text: 'Diagnose runtime problems',
            link: '/concepts/runtime-diagnostics.html'
          },
          {
            text: 'Use the local inspector',
            link: '/guides/integration-inspector.html'
          },
          { text: 'Reproduce a problem', link: '/support-reproduction.html' }
        ]
      },
      {
        text: 'API reference',
        collapsed: true,
        items: [
          { text: 'Find an API by task', link: '/api/tasks.html' },
          { text: 'Package entry points', link: '/api/README.html' },
          {
            text: 'All API symbols',
            link: '/api/reference/index.html',
            target: '_self'
          },
          {
            text: 'JSON contracts',
            link: '/concepts/machine-readable-docs.html'
          },
          { text: 'Agent discovery', link: '/agents.html' }
        ]
      }
    ],
    search: {
      provider: 'local',
      options: {
        detailedView: true
      }
    },
    outline: [2, 3],
    docFooter: {
      prev: 'Previous page',
      next: 'Next page'
    },
    lastUpdated: {
      text: 'Updated'
    },
    returnToTopLabel: 'Back to top',
    sidebarMenuLabel: 'Docs menu',
    darkModeSwitchLabel: 'Theme',
    lightModeSwitchTitle: 'Use light theme',
    darkModeSwitchTitle: 'Use dark theme'
  }
})
