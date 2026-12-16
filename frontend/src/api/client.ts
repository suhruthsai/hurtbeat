/**
 * Thin fetch wrapper that turns every failure into a typed `ApiError`.
 *
 * Components never inspect raw responses or exceptions. They get one of a few
 * error kinds, a patient-readable message, and per-field messages to show next
 * to inputs. That keeps the UI's error handling small and consistent.
 */
import type { ApiErrorEnvelope } from '../types'

export type ApiErrorKind = 'network' | 'timeout' | 'validation' | 'conflict' | 'server' | 'unknown'

export const MESSAGES = {
  network: "We couldn't reach HealthTrack. Check your internet connection and try again — your entry has not been saved yet.",
  timeout: 'The server is taking too long to respond. Your entry may not have been saved; please try again.',
  server: 'The server ran into a problem and nothing was saved. Please try again in a moment.',
  validation: 'Please check the highlighted fields.',
  unknown: 'Something unexpected happened. Please try again.',
} as const

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status: number | undefined
  /** Field name -> message, from the server's validation details. */
  readonly fieldErrors: Readonly<Record<string, string>>

  constructor(
    kind: ApiErrorKind,
    message: string,
    options: { status?: number; fieldErrors?: Record<string, string> } = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = options.status
    this.fieldErrors = options.fieldErrors ?? {}
  }

  /** Transient failures worth offering a "Try again" button for. */
  get retryable(): boolean {
    return this.kind === 'network' || this.kind === 'timeout' || this.kind === 'server'
  }
}

export const DEFAULT_TIMEOUT_MS = 10_000
const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? ''

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  json?: unknown
  timeoutMs?: number
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { json, timeoutMs = DEFAULT_TIMEOUT_MS, signal: callerSignal, headers, ...init } = options

  // Our own controller lets us enforce a timeout; the caller's signal (e.g. a
  // component unmounting) is chained into it.
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)
  const forwardAbort = () => controller.abort()
  callerSignal?.addEventListener('abort', forwardAbort)

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: json !== undefined ? JSON.stringify(json) : undefined,
    })
  } catch (cause) {
    if (callerSignal?.aborted) throw cause // cancelled on purpose: not a user-facing error
    if (timedOut) throw new ApiError('timeout', MESSAGES.timeout)
    throw new ApiError('network', MESSAGES.network)
  } finally {
    clearTimeout(timer)
    callerSignal?.removeEventListener('abort', forwardAbort)
  }

  const body = await readJson(response)
  if (response.ok) return body as T
  throw toApiError(response.status, body)
}

async function readJson(response: Response): Promise<unknown> {
  // A proxy or crashed server may answer with HTML or nothing at all.
  try {
    return await response.json()
  } catch {
    return null
  }
}

function isEnvelope(body: unknown): body is ApiErrorEnvelope {
  if (typeof body !== 'object' || body === null || !('error' in body)) return false
  const error = (body as { error: unknown }).error
  return typeof error === 'object' && error !== null && typeof (error as { message?: unknown }).message === 'string'
}

export function toApiError(status: number, body: unknown): ApiError {
  const envelope = isEnvelope(body) ? body.error : null
  const fieldErrors: Record<string, string> = {}
  for (const detail of envelope?.details ?? []) {
    if (detail.field && !(detail.field in fieldErrors)) fieldErrors[detail.field] = detail.message
  }

  if (status === 400 || status === 422) {
    return new ApiError('validation', envelope?.message ?? MESSAGES.validation, { status, fieldErrors })
  }
  if (status === 409) {
    return new ApiError('conflict', envelope?.message ?? MESSAGES.unknown, { status, fieldErrors })
  }
  if (status >= 500) {
    // Deliberately ignore any server text for 5xx: it may come from a proxy.
    return new ApiError('server', MESSAGES.server, { status })
  }
  return new ApiError('unknown', envelope?.message ?? MESSAGES.unknown, { status, fieldErrors })
}
