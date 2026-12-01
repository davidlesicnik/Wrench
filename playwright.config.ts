import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4191'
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
    { name: 'webkit', use: { browserName: 'webkit' } }
  ],
  webServer: [
    { command: 'node tests/upstream.mjs', url: 'http://127.0.0.1:4192' },
    { command: 'node server.mjs', url: baseURL, env: {
      AUTHELIA_URL: 'http://127.0.0.1:4192', AUTHELIA_GROUP: 'admins', WRENCH_PUBLIC_URL: baseURL,
      HOST: '127.0.0.1', PORT: '4191', LUBELOGGER_URL: 'http://127.0.0.1:4192/prefix', LUBELOGGER_API_KEY: 'test-key'
    } }
  ]
})
