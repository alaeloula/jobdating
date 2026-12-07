/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// Test de bout en bout (T-34) : l'API isolée écoute sur un autre port ; sans la variable, rien ne change.
const api = process.env.E2E_API_TARGET ?? 'http://localhost:8000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // En développement, l'API Laravel est servie sous la même origine que React,
    // condition du mode cookie de Sanctum (CDC 9.5, PC-36).
    proxy: {
      '/api': api,
      '/sanctum': api,
      '/up': api,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Les scénarios Playwright (npm run e2e) ne sont pas des tests Vitest.
    exclude: ['**/node_modules/**', 'e2e/**'],
  },
})
