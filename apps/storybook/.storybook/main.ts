import type { StorybookConfig } from '@storybook/react-vite'
import { bundleNotices } from '../../../scripts/bundle-notices.mjs'

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../src/**/*.stories.tsx', '../.generated/*.stories.tsx'],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  typescript: { reactDocgen: false },
  async viteFinal(config, { configType }) {
    return {
      ...config,
      build: { ...config.build, sourcemap: false },
      plugins: [...(config.plugins ?? []), bundleNotices()],
      worker: { plugins: () => [bundleNotices({ worker: true })] },
      resolve: { ...config.resolve, dedupe: ['react', 'react-dom'] },
      ...(configType === 'DEVELOPMENT'
        ? { server: { ...config.server, fs: { strict: true } } }
        : {})
    }
  }
}

export default config
