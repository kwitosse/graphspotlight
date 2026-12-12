import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { URL } from 'node:url'
import type { StorybookConfig } from '@storybook/react-vite'
import { bundleNotices } from '../../../scripts/bundle-notices.mjs'

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../src/**/*.stories.tsx', '../.generated/*.stories.tsx'],
  managerHead: (head) => {
    const css = ['../../../examples/shared/product.css', './manager.css']
      .map((file) => readFileSync(new URL(file, import.meta.url), 'utf8'))
      .join('\n')
    return head + '<style>' + css + '</style>'
  },
  staticDirs: [
    { from: '../../../docs/public/brand', to: '/brand' },
    {
      from: '../../../examples/vanilla/network-topology/public/icons',
      to: '/zoom-label-icons'
    }
  ],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  typescript: { reactDocgen: false },
  async viteFinal(config, { configType }) {
    const plugins = [...(config.plugins ?? []), bundleNotices()]
    if (configType === 'DEVELOPMENT') {
      const coverage = new URL('../.generated/coverage.json', import.meta.url)
      plugins.push({
        name: 'graphspotlight-storybook-dev-coverage',
        configureServer(server) {
          server.middlewares.use(
            '/coverage.json',
            (_request, response, next) => {
              void readFile(coverage).then((content) => {
                response.setHeader(
                  'Content-Type',
                  'application/json; charset=utf-8'
                )
                response.end(content)
              }, next)
            }
          )
        }
      })
    }
    return {
      ...config,
      build: { ...config.build, sourcemap: false },
      plugins,
      worker: { plugins: () => [bundleNotices({ worker: true })] },
      resolve: {
        ...config.resolve,
        dedupe: ['react', 'react-dom', '@graphspotlight/renderer']
      },
      ...(configType === 'DEVELOPMENT'
        ? { server: { ...config.server, fs: { strict: true } } }
        : {})
    }
  }
}

export default config
