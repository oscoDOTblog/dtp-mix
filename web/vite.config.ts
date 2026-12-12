import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const apiTarget = process.env.DTP_MIX_AUTH_TARGET ?? 'http://127.0.0.1:4180'

export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/api': apiTarget,
      '/__local/upload': apiTarget,
      '/media': apiTarget,
    },
  },
})
