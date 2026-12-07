import { defineConfig, devices } from '@playwright/test'

/**
 * Test de bout en bout du parcours entreprise (T-34, plan v1.2, § 5 et 6). À lancer par `npm run e2e` :
 * le lanceur (e2e/run.mjs) prépare l'environnement ISOLÉ et démarre les serveurs AVANT Playwright ;
 * aucun `webServer` ici (jamais de réutilisation d'un serveur existant).
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: 'http://localhost:5174',
    // Sur échec seulement : capture et trace (données fictives uniquement, décision 5).
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    locale: 'fr-FR',
    timezoneId: 'Africa/Casablanca',
  },
  projects: [
    {
      name: 'telephone-375',
      use: { ...devices['Pixel 7'], browserName: 'chromium', viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true },
    },
  ],
})
