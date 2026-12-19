/**
 * End-to-end tests: a real browser against the real FastAPI backend and a
 * real SQLite database. Playwright starts both servers on separate ports
 * (8001 / 5174) with a fresh temporary database, so a run never touches the
 * development servers or their data.
 */
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { defineConfig, devices } from '@playwright/test'

import { API_PORT, WEB_PORT } from './e2e/ports'

const isCI = Boolean(process.env.CI)

// Python from the backend virtualenv locally; CI sets PYTHON explicitly.
const python = process.env.PYTHON ?? (process.platform === 'win32' ? String.raw`.venv\Scripts\python.exe` : '.venv/bin/python')
const databasePath = join(tmpdir(), `hurtbeat-e2e-${Date.now()}.db`).replaceAll('\\', '/')

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    // A fixed non-UTC timezone makes date handling deterministic and
    // exercises the timezone-aware trend bucketing.
    timezoneId: 'Asia/Kolkata',
    locale: 'en-GB',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `${python} -m uvicorn app.main:app --port ${API_PORT}`,
      cwd: '../backend',
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      // GROQ_API_KEY is blanked so tests never call the real AI service, even
      // on a machine where the developer has set their key.
      env: { HURTBEAT_DATABASE_URL: `sqlite:///${databasePath}`, GROQ_API_KEY: '' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // --bypass-lock: this is an intentional second Vite instance on its own
      // port, so it can run while a developer's `npm run dev` is open.
      command: `npx vite --port ${WEB_PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${WEB_PORT}`,
      env: { HURTBEAT_API_PROXY: `http://127.0.0.1:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
})
