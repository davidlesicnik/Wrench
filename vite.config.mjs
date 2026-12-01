import { defineConfig, loadEnv } from 'vite'

const host = '127.0.0.1'
const port = 5173
const localHosts = new Set([`${host}:${port}`, `localhost:${port}`])

export default defineConfig({
  server: { host, port, strictPort: true, cors: false },
  plugins: [{
    name: 'wrench-local-api',
    apply: 'serve',
    async configureServer(server) {
      if (server.config.server.host !== host || server.config.server.port !== port) {
        throw new Error('Local development requires 127.0.0.1:5173.')
      }
      Object.assign(process.env, loadEnv(server.config.mode, server.config.envDir, 'LUBELOGGER_'))
      const { serveApi } = await import('./api.mjs')
      server.middlewares.use((req, res, next) => {
        if (!localHosts.has(req.headers.host)) {
          res.writeHead(403).end()
          return
        }
        if (!req.url.startsWith('/api/')) return next()
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        const origin = req.headers.origin
        const write = req.method !== 'GET' && req.method !== 'HEAD'
        if ((write || origin !== undefined) && origin !== 'http://' + req.headers.host) {
          res.writeHead(403).end()
          return
        }
        serveApi(req, res).catch(next)
      })
    }
  }]
})
