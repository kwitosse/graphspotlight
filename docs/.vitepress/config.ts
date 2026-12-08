import { defineConfig } from 'vitepress'
import { appearanceHead } from '../../scripts/product-appearance-head.mjs'
import { siteDocsBuildExclusions } from '../../scripts/site-documentation-sources.mjs'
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
  srcExclude: siteDocsBuildExclusions,
  head: [
    ['script', {}, appearanceHead('docs')],
    ['meta', { name: 'theme-color', content: '#f6f5ef' }],
    ['meta', { name: 'color-scheme', content: 'light dark' }]
  ],
  markdown: {
    lineNumbers: true,
    config(md) {
      const renderLink = md.renderer.rules.link_open!
      md.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
        const token = tokens[index]
        let href = token.attrGet('href') ?? ''
        // RELEASE_NOTES.md is included from the library root without a copy.
        // Its source links must resolve within this docs route on every origin.
        if (env.relativePath === 'changelog.md' && href.startsWith('docs/')) {
          href = `./${href.slice('docs/'.length)}`
          token.attrSet('href', href)
        }
        // These pages/files belong to sibling applications, not VitePress.
        // An explicit target preserves file extensions and uses native navigation.
        // Read each comparison's canonical metadata from the assembled HTML.
        const comparisonNavigation =
          env.relativePath?.startsWith('compare/') && href.startsWith('./')
        if (
          comparisonNavigation ||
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
    logo: {
      light: '/brand/lockup-light.svg',
      dark: '/brand/lockup-dark.svg',
      alt: 'GraphSpotlight'
    },
    nav: [
      { text: 'Docs', link: '/' },
      { text: 'Getting started', link: '/getting-started/' },
      { text: 'Guides', link: '/guides/layouts.html' },
      { text: 'Examples', link: '/examples/' },
      { text: 'Compare', link: '/compare/', target: '_self' },
      { text: 'API', link: '/api/reference/index.html', target: '_self' }
    ],
    sidebar: [
      {
        text: 'Getting started',
        items: [
          { text: 'Overview', link: '/getting-started/' },
          {
            text: 'JavaScript / TypeScript',
            link: '/getting-started/vanilla.html'
          },
          { text: 'React', link: '/getting-started/react.html' },
          { text: 'Vue', link: '/concepts/vue.html' },
          { text: 'Svelte and Angular', link: '/concepts/svelte-angular.html' },
          {
            text: 'Installed consumers',
            link: '/getting-started/isolated-consumers.html'
          }
        ]
      },
      {
        text: 'Guides',
        items: [
          { text: 'Load your data', link: '/guides/data.html' },
          {
            text: 'Real workflows and recipes',
            link: '/guides/real-workflows-and-recipes.html'
          },
          { text: 'Own-data playground', link: '/guides/csv-import.html' },
          { text: 'Exchange GraphML', link: '/guides/graphml-exchange.html' },
          { text: 'Exchange GEXF', link: '/guides/gexf-exchange.html' },
          {
            text: 'Geographic infrastructure',
            link: '/guides/geographic-infrastructure.html'
          },
          { text: 'Local group layouts', link: '/guides/local-groups.html' },
          { text: 'Enter a group', link: '/guides/group-scope.html' },
          { text: 'MapLibre overlay', link: '/guides/maplibre-overlay.html' },
          { text: 'Choose a layout', link: '/guides/layouts.html' },
          { text: 'Compare layout and style', link: '/guides/layout-lab.html' },
          {
            text: 'Author a custom layout',
            link: '/guides/custom-layouts.html'
          },
          { text: 'Team lanes', link: '/guides/team-lanes.html' },
          { text: 'Style nodes and edges', link: '/guides/styling.html' },
          {
            text: 'Router and switch SVG nodes',
            link: '/guides/network-topology.html'
          },
          { text: 'Add interactions', link: '/guides/interactions.html' },
          { text: 'Edit edges and ports', link: '/guides/editing.html' },
          { text: 'GPU rendering and layout', link: '/guides/gpu.html' },
          { text: 'Explore dependencies', link: '/guides/analytics.html' },
          {
            text: 'Dependency explorer',
            link: '/guides/dependency-explorer.html'
          }
        ]
      },
      {
        text: 'Concepts',
        items: [
          { text: 'Graph data', link: '/concepts/graph-data.html' },
          {
            text: 'Compare revisions',
            link: '/concepts/version-comparison.html'
          },
          { text: 'Semantic zoom', link: '/concepts/semantic-zoom.html' },
          {
            text: 'Saved views and navigation',
            link: '/concepts/saved-views.html'
          },
          {
            text: 'Share an investigation story',
            link: '/concepts/investigation-stories.html'
          },
          {
            text: 'Engine lifecycle',
            link: '/concepts/engine-lifecycle.html'
          },
          {
            text: 'Rendering and layouts',
            link: '/concepts/rendering-and-layouts.html'
          },
          {
            text: 'Explicit layout update policy',
            link: '/concepts/layout-updates.html'
          },
          {
            text: 'Stable incremental layout',
            link: '/concepts/stable-incremental-layout.html'
          },
          {
            text: 'Stable hierarchy insertion',
            link: '/concepts/stable-hierarchy-insertion.html'
          },
          { text: 'Preview an arrangement', link: '/layout-preview.html' },
          {
            text: 'Atomic layout pipeline',
            link: '/concepts/layout-pipeline.html'
          },
          {
            text: 'Continuous simulation',
            link: '/concepts/continuous-simulation.html'
          },
          {
            text: 'Structural force accessors',
            link: '/concepts/structural-force-accessors.html'
          },
          { text: 'Styling', link: '/concepts/styling.html' },
          { text: 'Annotations', link: '/concepts/annotations.html' },
          { text: 'Activity flow', link: '/concepts/edge-flow.html' },
          { text: 'Interactions', link: '/concepts/interactions.html' },
          {
            text: 'Accessibility and input',
            link: '/concepts/accessibility-and-input.html'
          },
          {
            text: 'Native graph companion',
            link: '/concepts/graph-companion.html'
          },
          { text: 'React adapter', link: '/concepts/react.html' },
          { text: 'Vue binding', link: '/concepts/vue.html' },
          { text: 'Svelte and Angular', link: '/concepts/svelte-angular.html' },
          {
            text: 'Spatial graphs (3D)',
            link: '/concepts/spatial-graphs.html'
          }
        ]
      },
      {
        text: 'Reference',
        items: [
          { text: 'Example catalog', link: '/examples/' },
          { text: 'Troubleshooting', link: '/troubleshooting.html' },
          { text: 'Reproduce a problem', link: '/support-reproduction.html' },
          {
            text: 'Local inspector',
            link: '/guides/integration-inspector.html'
          },
          {
            text: 'JSON contracts',
            link: '/concepts/machine-readable-docs.html'
          },
          { text: 'Agent discovery', link: '/agents.html' },
          {
            text: 'Generated API',
            link: '/api/reference/index.html',
            target: '_self'
          }
        ]
      },
      {
        text: 'Project',
        items: [
          { text: 'Project status', link: '/project-status.html' },
          { text: 'Contributing', link: '/contributing.html' },
          { text: 'Releases', link: '/releases.html' },
          { text: 'Changelog', link: '/changelog.html' }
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
