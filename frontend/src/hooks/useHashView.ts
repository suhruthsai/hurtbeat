/**
 * Two views don't justify a router dependency. The hash keeps the report
 * linkable and makes the browser's back button work as expected.
 */
import { useCallback, useEffect, useState } from 'react'

export type View = 'dashboard' | 'report'

const REPORT_HASH = '#/report'
const viewFromHash = (): View => (window.location.hash === REPORT_HASH ? 'report' : 'dashboard')

export function useHashView() {
  const [view, setView] = useState<View>(viewFromHash)

  useEffect(() => {
    const onHashChange = () => {
      setView(viewFromHash())
      document.documentElement.scrollTop = 0
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const navigate = useCallback((next: View) => {
    window.location.hash = next === 'report' ? REPORT_HASH : '#/'
  }, [])

  return [view, navigate] as const
}
