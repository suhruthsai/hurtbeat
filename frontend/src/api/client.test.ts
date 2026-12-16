import { afterEach, describe, expect, it, vi } from 'vitest'

import { jsonResponse } from '../test/fixtures'
import { ApiError, MESSAGES, request, toApiError } from './client'

const fetchMock = vi.fn<typeof fetch>()

afterEach(() => {
  vi.useRealTimers()
  fetchMock.mockReset()
})
vi.stubGlobal('fetch', fetchMock)

async function captureError(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise
  } catch (error) {
    if (error instanceof ApiError) return error
    throw error
  }
  throw new Error('expected request to fail')
}

describe('request', () => {
  it('returns the parsed body on success and sends JSON', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }, 201))

    await expect(request('/api/x', { method: 'POST', json: { a: 1 } })).resolves.toEqual({ ok: true })

    const [, init] = fetchMock.mock.calls[0]!
    expect(init?.body).toBe('{"a":1}')
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json')
  })

  it('maps a network failure to a retryable "network" error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    const error = await captureError(request('/api/x'))

    expect(error.kind).toBe('network')
    expect(error.message).toBe(MESSAGES.network)
    expect(error.retryable).toBe(true)
  })

  it('times out a request that never answers', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
        ),
    )

    const pending = captureError(request('/api/x', { timeoutMs: 1000 }))
    await vi.advanceTimersByTimeAsync(1000)

    expect((await pending).kind).toBe('timeout')
  })

  it('rethrows (not ApiError) when the caller cancels', async () => {
    const controller = new AbortController()
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
        ),
    )

    const pending = request('/api/x', { signal: controller.signal })
    controller.abort()

    await expect(pending).rejects.toBeInstanceOf(DOMException)
  })

  it('maps a 500 to a retryable server error without exposing server text', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { code: 'internal_error', message: 'stack trace…', details: [] } }, 500))

    const error = await captureError(request('/api/x'))

    expect(error.kind).toBe('server')
    expect(error.status).toBe(500)
    expect(error.message).toBe(MESSAGES.server)
  })

  it('handles a non-JSON error page (e.g. from a proxy)', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad Gateway</html>', { status: 502 }))

    const error = await captureError(request('/api/x'))

    expect(error.kind).toBe('server')
  })
})

describe('toApiError', () => {
  it('turns validation details into field errors', () => {
    const error = toApiError(422, {
      error: {
        code: 'validation_error',
        message: 'Some of the information provided is not valid.',
        details: [
          { field: 'severity', message: 'Severity must be between 1 and 10.' },
          { field: 'description', message: 'Description must not be empty.' },
          { field: null, message: 'General problem' },
        ],
      },
    })

    expect(error.kind).toBe('validation')
    expect(error.retryable).toBe(false)
    expect(error.fieldErrors).toEqual({
      severity: 'Severity must be between 1 and 10.',
      description: 'Description must not be empty.',
    })
  })

  it('maps 409 to a conflict using the server message', () => {
    const error = toApiError(409, { error: { code: 'duplicate_entry', message: 'Already logged.', details: [] } })

    expect(error.kind).toBe('conflict')
    expect(error.message).toBe('Already logged.')
  })

  it('falls back to a generic message for unexpected shapes', () => {
    expect(toApiError(418, 'teapot').message).toBe(MESSAGES.unknown)
  })
})
