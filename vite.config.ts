import preact from '@preact/preset-vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [preact()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/__chatgpt': { target: process.env.PRECEPTORA_CHATGPT_BRIDGE_URL ?? 'http://127.0.0.1:1456', changeOrigin: true },
    },
  },
  preview: {
    host: '127.0.0.1',
    proxy: {
      '/__chatgpt': { target: process.env.PRECEPTORA_CHATGPT_BRIDGE_URL ?? 'http://127.0.0.1:1456', changeOrigin: true },
    },
  },
})
