import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Dev: the browser calls /api/* on the Vite origin and Vite forwards it to the
// backend unchanged (the backend routes already start with /api).
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: process.env.VITE_DEV_API_TARGET || 'http://localhost:8000', changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
  },
})
