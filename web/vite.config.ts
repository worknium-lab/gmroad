import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 개발 서버: /sb → 수파베이스, /api → 관리 API 로 중계 (운영의 nginx와 같은 구조)
const SB = process.env.SB_TARGET || 'http://192.168.219.104:8000';
const API = process.env.API_TARGET || 'http://localhost:3001';
// 앱이 놓이는 주소 (https://www.worknium.co.kr/gmroad/). 다른 주소면 BASE_PATH=/ 처럼 빌드할 때 바꿈
const BASE = process.env.BASE_PATH || '/gmroad/';
export default defineConfig({
  base: BASE,
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      [BASE + 'sb']: { target: SB, changeOrigin: true, ws: true, rewrite: (p) => p.slice(BASE.length + 2) },
      [BASE + 'api']: { target: API, changeOrigin: true, rewrite: (p) => p.slice(BASE.length - 1) },
    },
  },
});
