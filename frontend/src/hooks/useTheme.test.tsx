import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { THEME_STORAGE_KEY, useTheme } from './useTheme'

type Listener = (event: MediaQueryListEvent) => void

function mockSystemDark(initial: boolean) {
  let listener: Listener | null = null
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: initial,
    media: query,
    addEventListener: (_: string, fn: Listener) => (listener = fn),
    removeEventListener: () => (listener = null),
  }))
  return (dark: boolean) => act(() => listener?.({ matches: dark } as MediaQueryListEvent))
}

afterEach(() => {
  vi.unstubAllGlobals()
  delete document.documentElement.dataset.theme
})

describe('useTheme', () => {
  it('follows the system preference until the user chooses', () => {
    const changeSystem = mockSystemDark(true)
    const { result } = renderHook(() => useTheme())

    expect(result.current.theme).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')

    changeSystem(false)
    expect(result.current.theme).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('remembers an explicit choice and stops following the system', () => {
    const changeSystem = mockSystemDark(false)
    const { result } = renderHook(() => useTheme())

    act(() => result.current.toggle())
    expect(result.current.theme).toBe('dark')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')

    changeSystem(false)
    expect(result.current.theme).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('applies the new theme to the document before re-rendering', () => {
    mockSystemDark(false)
    const seen: (string | undefined)[] = []
    const { result } = renderHook(() => {
      seen.push(document.documentElement.dataset.theme)
      return useTheme()
    })

    act(() => result.current.toggle())

    // The render triggered by the toggle already sees the dark attribute.
    expect(seen.at(-1)).toBe('dark')
  })

  it('restores a stored choice and ignores junk values', () => {
    mockSystemDark(false)
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    expect(renderHook(() => useTheme()).result.current.theme).toBe('dark')

    window.localStorage.setItem(THEME_STORAGE_KEY, 'purple')
    expect(renderHook(() => useTheme()).result.current.theme).toBe('light')
  })
})
