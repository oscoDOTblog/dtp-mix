import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4178'

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4178 --strictPort --bypass-lock',
    env: { VITE_API_BASE: '' },
    url: baseURL,
  },
})
