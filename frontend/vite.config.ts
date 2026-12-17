/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In development the frontend calls relative `/api/...` URLs and Vite proxies
// them to FastAPI. Same-origin in the browser means no CORS in dev, and the
// production build can sit behind any reverse proxy unchanged.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Test and coverage output is rewritten on every run; don't let the dev
    // server watch (and re-scan) it.
    watch: { ignored: ['**/coverage/**', '**/playwright-report/**', '**/test-results/**'] },
    proxy: {
      // Overridable so the end-to-end suite can run against its own backend.
      '/api': { target: process.env.HURTBEAT_API_PROXY ?? 'http://127.0.0.1:8000', changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    restoreMocks: true,
    // Coverage instrumentation plus the lazily imported chart library make a
    // few integration-style tests slow on CI runners; 5s is too tight.
    testTimeout: 15_000,
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/types.ts'],
      reporter: ['text', 'html', 'lcov'],
      thresholds: { lines: 90, statements: 90, functions: 85, branches: 80 },
    },
  },
})
