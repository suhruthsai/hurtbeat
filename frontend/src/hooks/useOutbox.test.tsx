import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, MESSAGES } from '../api/client'
import { symptomsApi } from '../api/symptoms'
import { enqueue, readOutbox } from '../lib/outbox'
import { makeLog } from '../test/fixtures'
import { MAX_SERVER_ATTEMPTS, useOutbox } from './useOutbox'

const entry = { patient_id: 'p1', description: 'Cough', severity: 3, timestamp: '2026-12-16T08:00:00.000Z' }
const networkDown = () => new ApiError('network', MESSAGES.network)

afterEach(() => vi.useRealTimers())

function setup() {
  const onSaved = vi.fn()
  const hook = renderHook(({ patient }) => useOutbox(patient, onSaved), { initialProps: { patient: 'p1' } })
  return { ...hook, onSaved }
}

describe('useOutbox', () => {
  it('sends waiting entries on load with their original key, then forgets them', async () => {
    enqueue('p1', 'key-aaaaaaaa', entry)
    const create = vi.spyOn(symptomsApi, 'create').mockResolvedValue({ message: 'ok', data: makeLog({ id: 5 }) })

    const { result, onSaved } = setup()

    await waitFor(() => expect(result.current.items).toEqual([]))
    expect(create).toHaveBeenCalledWith(entry, { idempotencyKey: 'key-aaaaaaaa' })
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }))
    expect(readOutbox('p1')).toEqual([])
  })

  it('keeps entries while offline and retries with back-off, then on reconnect', async () => {
    vi.useFakeTimers()
    const create = vi.spyOn(symptomsApi, 'create').mockRejectedValue(networkDown())
    const { result } = setup()

    act(() => result.current.add('key-aaaaaaaa', entry))
    await act(() => vi.advanceTimersByTimeAsync(5_000)) // first automatic try
    expect(create).toHaveBeenCalledTimes(1)
    expect(result.current.items[0]).toMatchObject({ status: 'pending', attempts: 1 })

    await act(() => vi.advanceTimersByTimeAsync(5_000)) // next retry waits 5s
    expect(create).toHaveBeenCalledTimes(2)

    create.mockResolvedValue({ message: 'ok', data: makeLog() })
    await act(async () => {
      window.dispatchEvent(new Event('online'))
      await vi.runOnlyPendingTimersAsync()
    })
    expect(result.current.items).toEqual([])
  })

  it('gives up on repeated server errors and lets the patient retry', async () => {
    vi.useFakeTimers()
    const create = vi.spyOn(symptomsApi, 'create').mockRejectedValue(new ApiError('server', MESSAGES.server, { status: 500 }))
    enqueue('p1', 'key-aaaaaaaa', entry)
    const { result } = setup()

    for (let i = 0; i < MAX_SERVER_ATTEMPTS + 2; i += 1) {
      await act(() => vi.advanceTimersByTimeAsync(60_000))
    }

    expect(create).toHaveBeenCalledTimes(MAX_SERVER_ATTEMPTS)
    expect(result.current.items[0]).toMatchObject({ status: 'failed', error: 'The server kept failing to save this entry.' })

    create.mockResolvedValue({ message: 'ok', data: makeLog() })
    await act(async () => {
      result.current.retry('key-aaaaaaaa')
      await vi.advanceTimersByTimeAsync(0) // fake timers: flush the sync instead of waitFor
    })
    expect(result.current.items).toEqual([])
  })

  it('marks entries the server rejects as failed, without retrying', async () => {
    const create = vi.spyOn(symptomsApi, 'create').mockRejectedValue(
      new ApiError('validation', 'Invalid', { status: 422, fieldErrors: { timestamp: 'Timestamp cannot be in the future.' } }),
    )
    enqueue('p1', 'key-aaaaaaaa', entry)
    enqueue('p1', 'key-bbbbbbbb', { ...entry, description: 'Second' })
    const { result } = setup()

    await waitFor(() => expect(result.current.items.every((i) => i.status === 'failed')).toBe(true))
    expect(result.current.items[0]!.error).toBe('Timestamp cannot be in the future.')
    expect(create).toHaveBeenCalledTimes(2) // a rejected entry doesn't block the next one

    act(() => result.current.discard('key-aaaaaaaa'))
    expect(readOutbox('p1').map((i) => i.key)).toEqual(['key-bbbbbbbb'])
  })

  it('stops at the first unreachable entry instead of failing every one', async () => {
    const create = vi.spyOn(symptomsApi, 'create').mockRejectedValue(networkDown())
    enqueue('p1', 'key-aaaaaaaa', entry)
    enqueue('p1', 'key-bbbbbbbb', entry)

    const { result } = setup()

    await waitFor(() => expect(result.current.items.map((i) => i.attempts)).toEqual([1, 0]))
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('picks up changes made in another tab', async () => {
    vi.spyOn(symptomsApi, 'create').mockRejectedValue(networkDown())
    const { result } = setup()

    enqueue('p1', 'key-zzzzzzzz', entry) // as another tab would
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'hurtbeat.outbox.p1' })))

    expect(result.current.items.map((i) => i.key)).toEqual(['key-zzzzzzzz'])
  })

  it('shows the outbox of the patient currently selected', () => {
    vi.spyOn(symptomsApi, 'create').mockRejectedValue(networkDown())
    enqueue('p2', 'key-cccccccc', { ...entry, patient_id: 'p2' })
    const { result, rerender } = setup()
    expect(result.current.items).toEqual([])

    rerender({ patient: 'p2' })

    expect(result.current.items.map((i) => i.key)).toEqual(['key-cccccccc'])
  })
})
