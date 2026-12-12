import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/api/auth': process.env.DTP_MIX_AUTH_TARGET ?? 'http://127.0.0.1:4180',
    },
  },
})
