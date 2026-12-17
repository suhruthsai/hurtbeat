import { describe, expect, it, vi } from 'vitest'

import { enqueue, isOutboxKey, readOutbox, remove, retryDelayMs, update, writeOutbox } from './outbox'

const entry = { patient_id: 'p1', description: 'Cough', severity: 3, timestamp: '2026-12-16T08:00:00.000Z' }

describe('outbox storage', () => {
  it('queues entries per patient and removes them', () => {
    enqueue('p1', 'key-aaaaaaaa', entry, new Date('2026-12-16T08:00:05Z'))
    enqueue('p2', 'key-bbbbbbbb', { ...entry, patient_id: 'p2' })

    expect(readOutbox('p1')).toEqual([
      { key: 'key-aaaaaaaa', entry, queuedAt: '2026-12-16T08:00:05.000Z', attempts: 0, status: 'pending' },
    ])
    expect(readOutbox('p2')).toHaveLength(1)

    remove('p1', 'key-aaaaaaaa')
    expect(readOutbox('p1')).toEqual([])
    expect(window.localStorage.getItem('hurtbeat.outbox.p1')).toBeNull() // no empty leftovers
  })

  it('re-queuing the same key replaces rather than duplicates', () => {
    enqueue('p1', 'key-aaaaaaaa', entry)
    enqueue('p1', 'key-aaaaaaaa', entry)

    expect(readOutbox('p1')).toHaveLength(1)
  })

  it('updates one item without touching others', () => {
    enqueue('p1', 'key-aaaaaaaa', entry)
    enqueue('p1', 'key-bbbbbbbb', entry)

    update('p1', 'key-aaaaaaaa', (i) => ({ ...i, status: 'failed', error: 'Nope' }))

    expect(readOutbox('p1').map((i) => [i.key, i.status])).toEqual([
      ['key-aaaaaaaa', 'failed'],
      ['key-bbbbbbbb', 'pending'],
    ])
  })

  it('treats corrupt or foreign data as empty instead of crashing', () => {
    window.localStorage.setItem('hurtbeat.outbox.p1', '{not json')
    expect(readOutbox('p1')).toEqual([])

    window.localStorage.setItem('hurtbeat.outbox.p1', JSON.stringify([{ key: 'x' }, 'junk', { ...{ key: 'k', entry, queuedAt: 'q', attempts: 0, status: 'pending' } }]))
    expect(readOutbox('p1').map((i) => i.key)).toEqual(['k'])
  })

  it('lets callers fall back when storage is full or blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError')
    })

    expect(() => writeOutbox('p1', [{ key: 'k', entry, queuedAt: 'q', attempts: 0, status: 'pending' }])).toThrow()
  })

  it('backs off 5s, 10s, 20s … up to 60s', () => {
    expect([1, 2, 3, 4, 5, 9].map(retryDelayMs)).toEqual([5_000, 10_000, 20_000, 40_000, 60_000, 60_000])
  })

  it('recognises its own storage key in storage events', () => {
    expect(isOutboxKey('p1', 'hurtbeat.outbox.p1')).toBe(true)
    expect(isOutboxKey('p1', 'hurtbeat.outbox.p2')).toBe(false)
    expect(isOutboxKey('p1', null)).toBe(false)
  })
})
