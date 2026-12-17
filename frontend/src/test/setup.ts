import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

// jsdom has no layout engine; Recharts' ResponsiveContainer needs these.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver

// `TEST_LOCALE=en-US npm test` runs the suite as a user in another locale
// (dates render "Dec 14" vs "14 Dec"). Tests must pass in any locale; CI
// runs en-US while many developer machines don't.
// Read via globalThis: this file is type-checked with browser (not Node) types.
const testLocale = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.TEST_LOCALE
if (testLocale) {
  const Original = Intl.DateTimeFormat
  const WithDefaultLocale = function (locales?: string | string[], options?: Intl.DateTimeFormatOptions) {
    return new Original(locales ?? testLocale, options)
  } as unknown as typeof Intl.DateTimeFormat
  Object.assign(WithDefaultLocale, Original)
  Intl.DateTimeFormat = WithDefaultLocale
}
