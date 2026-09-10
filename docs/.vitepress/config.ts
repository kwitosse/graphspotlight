import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'en-US',
  title: 'Graphora',
  description:
    'An engine-first TypeScript library for interactive graph visualization.',
  base: '/docs/',
  cleanUrls: false,
  outDir: '../dist/docs',
  lastUpdated: true,
  // TypeDoc, runnable examples, and source files are copied into the final site
  // after VitePress builds. scripts/check-site.mjs verifies all of these links.
  ignoreDeadLinks: [
    /api\/reference\//,
    /(?:vanilla|react|performance)\/[^/]+\/index$/,
    /source\/examples\//
  ],
  srcExclude: ['api/reference/**'],
  head: [
    ['meta', { name: 'theme-color', content: '#f4f4f1' }],
    ['meta', { name: 'color-scheme', content: 'light dark' }]
  ],
  markdown: {
    lineNumbers: true
  },
  themeConfig: {
    siteTitle: 'Graphora',
    nav: [
      { text: 'Docs', link: '/' },
      { text: 'Getting started', link: '/getting-started/' },
      { text: 'Guides', link: '/guides/layouts.html' },
      { text: 'Examples', link: '/examples/' },
      { text: 'API', link: '/api/reference/index.html' },
      { text: 'Product demo', link: '/../gallery/' }
    ],
    sidebar: [
      {
        text: 'Getting started',
        items: [
          { text: 'Overview', link: '/getting-started/' },
          {
            text: 'Vanilla TypeScript',
            link: '/getting-started/vanilla.html'
          },
          { text: 'React', link: '/getting-started/react.html' }
        ]
      },
      {
        text: 'Guides',
        items: [
          { text: 'Layouts', link: '/guides/layouts.html' },
          { text: 'Styling', link: '/guides/styling.html' },
          { text: 'Interactions', link: '/guides/interactions.html' },
          {
            text: 'Dependency explorer',
            link: '/guides/dependency-explorer.html'
          }
        ]
      },
      {
        text: 'Concepts',
        collapsed: true,
        items: [
          { text: 'Graph data', link: '/concepts/graph-data.html' },
          {
            text: 'Engine lifecycle',
            link: '/concepts/engine-lifecycle.html'
          },
          {
            text: 'Rendering and layouts',
            link: '/concepts/rendering-and-layouts.html'
          },
          { text: 'Styling', link: '/concepts/styling.html' },
          { text: 'Interactions', link: '/concepts/interactions.html' },
          {
            text: 'Accessibility and input',
            link: '/concepts/accessibility-and-input.html'
          },
          { text: 'React adapter', link: '/concepts/react.html' }
        ]
      },
      {
        text: 'Reference',
        items: [
          { text: 'Example catalog', link: '/examples/' },
          { text: 'Troubleshooting', link: '/troubleshooting.html' },
          {
            text: 'Generated API',
            link: '/api/reference/index.html'
          }
        ]
      },
      {
        text: 'Project',
        collapsed: true,
        items: [
          { text: 'Project status', link: '/project-status.html' },
          { text: 'Contributing', link: '/contributing.html' },
          { text: 'Releases', link: '/releases.html' }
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
    sidebarMenuLabel: 'Documentation menu',
    darkModeSwitchLabel: 'Theme',
    lightModeSwitchTitle: 'Use light theme',
    darkModeSwitchTitle: 'Use dark theme'
  }
})
