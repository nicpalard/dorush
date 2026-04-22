import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { dataPersistPlugin } from './vite-plugins/dataPersist'

export default defineConfig({
  plugins: [react(), dataPersistPlugin({ dir: 'data' })],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    host: true,
  },
})
