import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// /api 요청은 이 컴퓨터의 Hermes와 연결된 로컬 브릿지(bridge/server.mjs)로 넘긴다
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', changeOrigin: false },
    },
  },
})
