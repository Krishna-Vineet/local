import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// @vitejs/plugin-react injects an inline Fast Refresh preamble during `vite serve`.
// Relax `script-src` in dev only so Electron doesn't block the inline preamble,
// while keeping production builds (`dist-react/index.html`) strictly `script-src 'self'`.
function devCspPlugin(): Plugin {
  return {
    name: 'dev-csp-relax',
    apply: 'serve',
    transformIndexHtml(html) {
      return html.replace(
        "script-src 'self';",
        "script-src 'self' 'unsafe-inline';",
      )
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), devCspPlugin()],
  base: './',
  build: {
    outDir: 'dist-react',
  },
  server: {
    host: '0.0.0.0',
    port: 8888,
    strictPort: true,
    allowedHosts: true,
  }
})
