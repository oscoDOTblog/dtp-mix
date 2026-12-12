import { defineConfig } from '@playwright/test'
import { scryptSync } from 'node:crypto'

const baseURL = 'http://127.0.0.1:4178'
const apiURL = 'http://127.0.0.1:4181'
const testSalt = Buffer.alloc(16)
const testHash = scryptSync('test-only-password', testSalt, 64)

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL },
  webServer: [
    {
      command: 'npm run dev -w api',
      env: {
        DTP_MIX_API_PORT: '4181',
        DTP_MIX_EPHEMERAL: '1',
        DTP_MIX_ORIGIN: baseURL,
        DTP_MIX_ADMIN_PASSWORD_HASH: `scrypt:${testSalt.toString('hex')}:${testHash.toString('hex')}`,
      },
      url: `${apiURL}/api/auth/session`,
      wait: { stdout: /Admin API listening/ },
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 4178 --strictPort --bypass-lock',
      env: { VITE_API_BASE: '', DTP_MIX_AUTH_TARGET: apiURL },
      url: baseURL,
    },
  ],
})
