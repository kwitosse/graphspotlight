import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitepress'
import { appearanceHead } from '../../scripts/product-appearance-head.mjs'
import { bundleNotices } from '../../scripts/bundle-notices.mjs'
import { vitepressInterNotices } from '../../scripts/vitepress-inter-notices.mjs'

/**
 * Classes for the colors in code, defined in `theme/custom.css`. A style on each
 * word made the pages about 4 MB larger. Other colors keep their style.
 */
const CODE_COLORS: Readonly<Record<string, string>> = {
  '#24292E #E1E4E8': 'c0',
  '#D73A49 #F97583': 'c1',
  '#6F42C1 #B392F0': 'c2',
  '#032F62 #9ECBFF': 'c3',
  '#005CC5 #79B8FF': 'c4',
  '#E36209 #FFAB70': 'c5',
  '#22863A #85E89D': 'c6',
  '#6A737D #6A737D': 'c7'
}

export default defineConfig({
  vite: {
    plugins: [bundleNotices(), vitepressInterNotices()],
    worker: { plugins: () => [bundleNotices({ worker: true })] },
    resolve: {
      alias: [
        {
          // The site header says "Menu" next to the icon.
          find: /^.*\/VPNavBarHamburger\.vue$/,
          replacement: fileURLToPath(
            new URL('./theme/components/MenuButton.vue', import.meta.url)
          )
        }
      ]
    }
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
    /(?:blog|vanilla|react|vue|svelte|angular|performance)\/[^/]+\/index$/,
    /source\//
  ],
  srcExclude: ['api/reference/**', 'task-plans/**', 'sota/**'],
  head: [
    ['script', {}, appearanceHead('docs')],
    ['meta', { name: 'theme-color', content: '#324fe5' }],
    ['meta', { name: 'color-scheme', content: 'light dark' }]
  ],
  markdown: {
    lineNumbers: true,
    config(md) {
      // A paragraph that only names a file ("`src/main.tsx`:") becomes the
      // title of the code block below it.
      md.core.ruler.push('code-file-names', ({ tokens }) => {
        for (let i = 3; i < tokens.length; i++) {
          if (
            tokens[i].type !== 'fence' ||
            tokens[i - 1].type !== 'paragraph_close'
          )
            continue
          const file = tokens[i - 2].content.match(/^`([\w./-]+\.\w+)`:$/)?.[1]
          if (!file) continue
          tokens[i].meta = { ...tokens[i].meta, file }
          tokens.splice(i - 3, 3)
          i -= 3
        }
      })
      const renderFence = md.renderer.rules.fence!
      md.renderer.rules.fence = (...args) => {
        const [tokens, index] = args
        const { meta, content } = tokens[index]
        let html = renderFence(...args).replace(
          /<span style="--shiki-light:(#\w+);--shiki-dark:(#\w+);?">/g,
          (span, light, dark) => {
            const name = CODE_COLORS[`${light} ${dark}`]
            return name ? `<span class="${name}">` : span
          }
        )
        if (meta?.file)
          html = html.replace(
            /<span class="lang">[^<]*<\/span>/,
            () => `<span class="lang file">${meta.file}</span>`
          )
        else if (!content.trim().includes('\n'))
          html = html.replace(
            '<div class="language-',
            '<div class="one-line language-'
          )
        return html
      }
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
          /\/(?:api\/reference|reference|playground|templates|source\/examples|(?:vanilla|react|vue|svelte|angular|performance)\/[^/]+)\//.test(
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
    // Group names follow the example categories in examples/gallery/chapters.json.
    sidebar: [
      {
        text: 'Getting started',
        collapsed: false,
        items: [
          { text: 'Overview', link: '/getting-started/' },
          {
            text: 'Installation',
            link: '/getting-started/isolated-consumers.html'
          },
          {
            text: 'TypeScript quickstart',
            link: '/getting-started/vanilla.html'
          },
          {
            text: 'Without a build step',
            link: '/getting-started/without-build.html'
          },
          { text: 'React quickstart', link: '/getting-started/react.html' },
          { text: 'Vue quickstart', link: '/getting-started/vue.html' },
          { text: 'Svelte quickstart', link: '/getting-started/svelte.html' },
          { text: 'Angular quickstart', link: '/getting-started/angular.html' },
          { text: 'Next.js', link: '/getting-started/nextjs.html' },
          { text: 'Nuxt', link: '/getting-started/nuxt.html' },
          { text: 'SvelteKit', link: '/getting-started/sveltekit.html' },
          { text: 'Astro', link: '/getting-started/astro.html' },
          { text: 'Python and Jupyter', link: '/getting-started/python.html' },
          { text: 'Playground', link: '/guides/playground.html' },
          { text: 'Templates', link: '/guides/templates.html' },
          { text: 'Common tasks', link: '/guides/common-tasks.html' },
          { text: 'Test a component', link: '/guides/testing.html' },
          {
            text: 'Explore step by step',
            link: '/guides/explore-step-by-step.html'
          },
          {
            text: 'Map your records in TypeScript',
            link: '/getting-started/vanilla-payments.html'
          },
          {
            text: 'Map your records in React',
            link: '/getting-started/react-payments.html'
          },
          { text: 'Move from another library', link: '/migrations/' },
          { text: 'How it works', link: '/concepts/how-it-works.html' },
          { text: 'Examples', link: '/examples/' }
        ]
      },
      {
        text: 'Graph data',
        collapsed: true,
        items: [
          { text: 'Load data', link: '/guides/data.html' },
          { text: 'Data model', link: '/concepts/graph-data.html' },
          { text: 'Update data', link: '/concepts/data-reconciliation.html' },
          { text: 'Live data', link: '/guides/live-data.html' },
          { text: 'Atomic batches', link: '/migrations/atomic-batches.html' },
          { text: 'From React Flow', link: '/migrations/react-flow.html' },
          { text: 'From Cytoscape.js', link: '/migrations/cytoscape.html' },
          { text: 'From Sigma.js', link: '/migrations/sigma.html' },
          { text: 'From vis-network', link: '/migrations/vis-network.html' },
          {
            text: 'From react-force-graph',
            link: '/migrations/react-force-graph.html'
          },
          { text: 'From yFiles', link: '/migrations/yfiles.html' },
          { text: 'From GoJS', link: '/migrations/gojs.html' },
          { text: 'From Graphology', link: '/migrations/graphology.html' }
        ]
      },
      {
        text: 'Nodes and edges',
        collapsed: true,
        items: [
          { text: 'Style from data', link: '/guides/styling.html' },
          { text: 'Themes and overrides', link: '/concepts/styling.html' },
          { text: 'Scales and legends', link: '/concepts/style-scales.html' },
          {
            text: 'Ready-made styles',
            link: '/concepts/ready-made-styles.html'
          },
          {
            text: 'HTML node cards',
            link: '/concepts/measured-html-nodes.html'
          },
          {
            text: 'Images and icons',
            link: '/concepts/managed-visual-assets.html'
          },
          { text: 'SVG device icons', link: '/guides/network-topology.html' },
          {
            text: 'Custom Canvas shapes',
            link: '/concepts/custom-canvas-visuals.html'
          },
          { text: 'Custom layers', link: '/concepts/custom-layers.html' },
          { text: 'Annotations', link: '/concepts/annotations.html' },
          {
            text: 'Label placement',
            link: '/concepts/automatic-label-placement.html'
          },
          { text: 'Label visibility', link: '/concepts/display-detail.html' },
          { text: 'Semantic zoom', link: '/concepts/semantic-zoom.html' },
          { text: 'Edge animation', link: '/concepts/edge-flow.html' },
          { text: 'Edge bundling', link: '/concepts/edge-bundling.html' },
          { text: 'Edge routing', link: '/concepts/obstacle-routing.html' }
        ]
      },
      {
        text: 'Layouts',
        collapsed: true,
        items: [
          { text: 'Choose a layout', link: '/guides/layouts.html' },
          { text: 'Presets', link: '/guides/layout-guidance.html' },
          {
            text: 'Trees and rings',
            link: '/concepts/structural-layouts.html'
          },
          {
            text: 'Diagram layouts',
            link: '/concepts/diagram-layouts.html'
          },
          { text: 'Team lanes', link: '/guides/team-lanes.html' },
          { text: 'Compare layouts', link: '/guides/layout-lab.html' },
          { text: 'Preview a layout', link: '/layout-preview.html' },
          {
            text: 'Layout updates',
            collapsed: true,
            items: [
              {
                text: 'Update on new data',
                link: '/concepts/layout-updates.html'
              },
              {
                text: 'Incremental layout',
                link: '/concepts/incremental-layout.html'
              },
              {
                text: 'Keep nodes in place',
                link: '/concepts/stable-incremental-layout.html'
              },
              {
                text: 'Stable hierarchies',
                link: '/concepts/stable-hierarchy-insertion.html'
              },
              {
                text: 'Layout animation',
                link: '/concepts/layout-animation.html'
              }
            ]
          },
          {
            text: 'Advanced layouts',
            collapsed: true,
            items: [
              {
                text: 'Force simulation',
                link: '/concepts/continuous-simulation.html'
              },
              {
                text: 'Force weighting',
                link: '/concepts/structural-force-accessors.html'
              },
              {
                text: 'Layout pipelines',
                link: '/concepts/layout-pipeline.html'
              },
              {
                text: 'Routes and label positions',
                link: '/concepts/layout-artifacts.html'
              },
              {
                text: 'Repair routes and labels',
                link: '/local-artifact-repair.html'
              },
              { text: 'Custom layouts', link: '/guides/custom-layouts.html' },
              { text: 'Layout diagnostics', link: '/layout-diagnostics.html' }
            ]
          }
        ]
      },
      {
        text: 'Groups',
        collapsed: true,
        items: [
          { text: 'Nested groups', link: '/concepts/nested-groups.html' },
          {
            text: 'Open groups in place',
            link: '/concepts/local-group-layouts.html'
          },
          { text: 'Group layout example', link: '/guides/local-groups.html' },
          { text: 'Drill into a group', link: '/guides/group-scope.html' }
        ]
      },
      {
        text: 'Interaction and filtering',
        collapsed: true,
        items: [
          { text: 'Ready-made controls', link: '/guides/explore.html' },
          { text: 'Timeline', link: '/guides/timeline.html' },
          { text: 'Pointer events', link: '/guides/interactions.html' },
          {
            text: 'Selection, dragging and menus',
            link: '/concepts/interactions.html'
          },
          { text: 'Minimap', link: '/concepts/minimap.html' },
          {
            text: 'Build your own search and filter',
            link: '/concepts/reusable-exploration.html'
          },
          { text: 'View filters', link: '/concepts/composable-views.html' },
          { text: 'Saved queries', link: '/concepts/saved-graph-queries.html' },
          { text: 'Saved views', link: '/concepts/saved-views.html' },
          {
            text: 'Investigation stories',
            link: '/concepts/investigation-stories.html'
          },
          {
            text: 'Keyboard, touch and accessibility',
            link: '/concepts/accessibility-and-input.html'
          },
          { text: 'WCAG 2.2 AA', link: '/concepts/wcag.html' },
          {
            text: 'Accessible graph list',
            link: '/concepts/graph-companion.html'
          }
        ]
      },
      {
        text: 'Analysis',
        collapsed: true,
        items: [
          { text: 'Graph analysis', link: '/guides/analytics.html' },
          {
            text: 'Investigation results',
            link: '/concepts/graph-investigations.html'
          },
          {
            text: 'Investigation walkthrough',
            link: '/concepts/dependency-flow.html'
          },
          {
            text: 'Dependency explorer',
            link: '/guides/dependency-explorer.html'
          },
          { text: 'Service map', link: '/guides/service-map.html' },
          { text: 'npm explorer', link: '/guides/npm-explorer.html' },
          { text: 'Repository map', link: '/guides/repo-map.html' },
          { text: 'Agent replay', link: '/guides/agent-replay.html' },
          { text: 'npm time machine', link: '/guides/npm-time-machine.html' },
          { text: 'dbt lineage', link: '/guides/dbt-lineage.html' },
          { text: 'graphify viewer', link: '/guides/graphify-viewer.html' },
          {
            text: 'Fraud investigation',
            link: '/guides/fraud-investigation.html'
          },
          {
            text: 'Compare versions',
            link: '/concepts/version-comparison.html'
          }
        ]
      },
      {
        text: 'Editing, import and export',
        collapsed: true,
        items: [
          { text: 'Edit nodes and edges', link: '/guides/editing.html' },
          {
            text: 'Change lanes and tables',
            link: '/guides/lane-tables.html'
          },
          {
            text: 'Resize a selection',
            link: '/concepts/selection-resize.html'
          },
          { text: 'Neo4j', link: '/guides/neo4j.html' },
          { text: 'CSV', link: '/guides/csv-import.html' },
          {
            text: 'Mermaid and Graphviz',
            link: '/guides/diagram-import.html'
          },
          { text: 'GraphML', link: '/guides/graphml-exchange.html' },
          { text: 'GEXF', link: '/guides/gexf-exchange.html' },
          { text: 'PNG export', link: '/concepts/bitmap-export.html' },
          { text: 'SVG export', link: '/concepts/svg-export.html' },
          { text: 'PDF export', link: '/concepts/pdf-export.html' },
          { text: 'Video export', link: '/concepts/video-export.html' },
          { text: 'Pictures on a server', link: '/guides/server-images.html' },
          {
            text: 'Export with Chromium',
            link: '/guides/headless-export.html'
          }
        ]
      },
      {
        text: 'Maps and 3D',
        collapsed: true,
        items: [
          { text: 'MapLibre overlay', link: '/guides/maplibre-overlay.html' },
          {
            text: 'Leaflet, Mapbox and other maps',
            link: '/guides/other-maps.html'
          },
          {
            text: 'Map resources and CSP',
            link: '/guides/maplibre-providers.html'
          },
          {
            text: 'Infrastructure map example',
            link: '/guides/geographic-infrastructure.html'
          },
          { text: '3D graphs', link: '/concepts/spatial-graphs.html' }
        ]
      },
      {
        text: 'Frameworks and performance',
        collapsed: true,
        items: [
          { text: 'Large graphs', link: '/guides/large-graphs.html' },
          { text: 'React', link: '/concepts/react.html' },
          { text: 'Vue', link: '/concepts/vue.html' },
          { text: 'Svelte and Angular', link: '/concepts/svelte-angular.html' },
          { text: 'Engine lifecycle', link: '/concepts/engine-lifecycle.html' },
          {
            text: 'Rendering architecture',
            link: '/concepts/rendering-and-layouts.html'
          },
          { text: 'GPU rendering and layout', link: '/guides/gpu.html' },
          { text: 'Node.js and SSR', link: '/headless-artifacts.html' },
          { text: 'Extensions', link: '/concepts/extensions.html' },
          { text: 'Bundle size', link: '/concepts/bundle-size.html' },
          { text: 'SDK boundaries', link: '/concepts/sdk-boundaries.html' }
        ]
      },
      {
        text: 'Recipes',
        collapsed: true,
        items: [
          {
            text: 'Application recipes',
            link: '/guides/real-workflows-and-recipes.html'
          },
          { text: 'Domain diagrams', link: '/guides/diagram-profiles.html' },
          {
            text: 'Community boundaries',
            link: '/guides/community-comparison.html'
          },
          { text: 'Hop distances', link: '/guides/hop-rings.html' },
          {
            text: 'Shared values as nodes',
            link: '/guides/shared-values.html'
          },
          { text: 'Hidden relays', link: '/guides/hidden-relay-bridges.html' },
          {
            text: 'Transport cost and capacity',
            link: '/guides/min-cost-transport.html'
          },
          { text: 'Flow bands', link: '/guides/flow-band-comparison.html' },
          {
            text: 'Proofing schedule',
            link: '/guides/dependency-schedule.html'
          },
          { text: 'Time filter', link: '/guides/temporal-filter.html' },
          {
            text: 'Port-aware pipeline',
            link: '/guides/hierarchical-port-placement.html'
          },
          { text: 'Orthogonal trunk', link: '/guides/orthogonal-trunk.html' },
          {
            text: 'Dendrogram cut',
            link: '/concepts/dendrogram-distance.html'
          },
          { text: 'Team tree perspective', link: '/concepts/team-reroot.html' },
          {
            text: 'Group backgrounds',
            link: '/concepts/group-node-template.html'
          },
          { text: 'Node charts', link: '/guides/node-microcharts.html' },
          { text: 'Node signal', link: '/guides/node-signal.html' },
          {
            text: 'Port markers and callouts',
            link: '/concepts/port-callouts.html'
          },
          {
            text: 'Pinned note',
            link: '/concepts/persistent-note-leader.html'
          },
          { text: 'Two-page print', link: '/guides/two-sheet-print.html' }
        ]
      },
      {
        text: 'Troubleshooting and support',
        collapsed: true,
        items: [
          { text: 'Troubleshooting', link: '/troubleshooting.html' },
          {
            text: 'Runtime diagnostics',
            link: '/concepts/runtime-diagnostics.html'
          },
          {
            text: 'Inspector example',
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
          { text: 'Packages', link: '/api/README.html' },
          {
            text: 'All API symbols',
            link: '/api/reference/index.html',
            target: '_self'
          },
          {
            text: 'JSON contracts',
            link: '/concepts/machine-readable-docs.html'
          },
          { text: 'Coding agents', link: '/getting-started/agent-start.html' }
        ]
      },
      // Keep a following item so the preview overlay can strip the comma-terminated entry.
      { text: 'Compare', link: '/compare/' },
      { text: 'Benchmarks', link: '/compare/benchmarks.html' },
      { text: 'Project status', link: '/project-status.html' },
      {
        text: 'Questions companies ask',
        link: '/guides/company-questions.html'
      },
      { text: 'Roadmap', link: '/roadmap.html' },
      { text: 'Contributing', link: '/contributing.html' }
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
