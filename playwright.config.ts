import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:' + (process.env.WRENCH_TEST_PORT ?? '4191')
const upstreamURL = 'http://127.0.0.1:' + (process.env.WRENCH_TEST_UPSTREAM_PORT ?? '4192')
export default defineConfig({
  testDir: './tests',
  use: {
    baseURL, serviceWorkers: 'block',
    storageState: { origins: [], cookies: [{
      name: 'session', value: 'member', domain: '127.0.0.1', path: '/',
      expires: -1, httpOnly: true, secure: false, sameSite: 'Lax'
    }] }
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'firefox', testMatch: '**/offline.spec.ts', use: { browserName: 'firefox' } }
  ],
  webServer: [
    { command: 'node tests/upstream.mjs', url: upstreamURL },
    { command: 'node server.mjs', url: baseURL, env: {
      AUTHELIA_URL: upstreamURL, AUTHELIA_GROUP: 'admins', WRENCH_PUBLIC_URL: baseURL,
      HOST: '127.0.0.1', PORT: new URL(baseURL).port, LUBELOGGER_URL: upstreamURL + '/prefix', LUBELOGGER_API_KEY: 'test-key'
    } }
  ]
})
