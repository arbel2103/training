import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** Writes public/version.json at build time and injects __BUILD_AT__ global. */
function buildVersion(): Plugin {
  const buildAt = Date.now()
  return {
    name: 'build-version',
    config() {
      return { define: { __BUILD_AT__: buildAt } }
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ buildAt }),
      })
    },
  }
}

// base '/training/' so it works when hosted at https://<user>.github.io/training/
// https://vite.dev/config/
export default defineConfig({
  base: '/training/',
  plugins: [react(), buildVersion()],
})
