/**
 * Light / low-light theme.
 *
 * Follows the operating system's preference until the user picks one, then
 * remembers that choice. index.html applies the stored choice before React
 * loads, so a light-sensitive user never gets a white flash on page load.
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'hurtbeat.theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'

function storedTheme(): Theme | null {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

/**
 * Applied synchronously (in event handlers, before React re-renders) so that
 * components reading CSS variables during render, like the chart, see the new
 * theme's values rather than the previous one's.
 */
function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
}

function systemTheme(): Theme {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light'
}

export function useTheme() {
  const [choice, setChoice] = useState<Theme | null>(storedTheme)
  const [system, setSystem] = useState<Theme>(systemTheme)
  const theme = choice ?? system

  // Track OS changes (e.g. automatic dark mode at sunset) while no explicit choice exists.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia(DARK_QUERY)
    const onChange = (event: MediaQueryListEvent) => {
      const next: Theme = event.matches ? 'dark' : 'light'
      if (storedTheme() === null) applyTheme(next)
      setSystem(next)
    }
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => applyTheme(theme), [theme])

  const toggle = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    applyTheme(next)
    setChoice(next)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      /* not persisted in private mode; still applies for this visit */
    }
  }, [theme])

  return { theme, toggle }
}

export const ThemeContext = createContext<Theme>('light')
export const useCurrentTheme = () => useContext(ThemeContext)
