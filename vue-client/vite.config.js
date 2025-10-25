import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 3002,
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: 'http://localhost:9001',
        changeOrigin: true,
        ws: true
      },
      '/uploads': {
        target: 'http://localhost:9001',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist'
  }
})