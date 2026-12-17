import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ErrorBoundary } from './ErrorBoundary'

function Broken(): never {
  throw new Error('boom')
}

describe('ErrorBoundary', () => {
  it('contains a crash to its own section and offers a reload', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {}) // React logs caught errors

    render(
      <>
        <ErrorBoundary what="the trend">
          <Broken />
        </ErrorBoundary>
        <p>Rest of the page</p>
      </>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('We couldn’t show the trend')
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(screen.getByText('Rest of the page')).toBeInTheDocument()
  })

  it('renders children normally when nothing fails', () => {
    render(
      <ErrorBoundary what="the log">
        <p>All good</p>
      </ErrorBoundary>,
    )

    expect(screen.getByText('All good')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
