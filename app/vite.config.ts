import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// /api 요청은 이 컴퓨터의 Hermes와 연결된 로컬 브릿지(bridge/server.mjs)로 넘긴다
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // OMH_BRIDGE_PORT로 다른 브릿지(예: 시험용)를 가리킬 수 있다. 기본은 8787
      '/api': { target: `http://127.0.0.1:${process.env.OMH_BRIDGE_PORT ?? 8787}`, changeOrigin: false },
    },
  },
})
