import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import type { BodyArea } from '../types'
import { BodyHeatMap, BodyMap } from './BodyMap'

function Controlled({ onChange = vi.fn() }: { onChange?: (area: BodyArea | null) => void }) {
  const [value, setValue] = useState<BodyArea | null>(null)
  return (
    <BodyMap
      value={value}
      onChange={(area) => {
        setValue(area)
        onChange(area)
      }}
    />
  )
}

const region = (container: HTMLElement, title: string, index = 0) =>
  [...container.querySelectorAll('path')].filter((p) => p.querySelector('title')?.textContent === title)[index]!

describe('BodyMap', () => {
  it('selects an area by tapping the figure, highlighting it on both views', async () => {
    const user = userEvent.setup()
    const { container } = render(<Controlled />)

    await user.click(region(container, 'Head'))

    expect(screen.getByRole('radio', { name: 'Head' })).toBeChecked()
    expect(region(container, 'Head', 0)).toHaveClass('is-selected')
    expect(region(container, 'Head', 1)).toHaveClass('is-selected') // back view too
    expect(screen.getByText('Head', { selector: 'strong' })).toBeInTheDocument()
  })

  it('tapping the selected area again clears it', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    const { container } = render(<Controlled onChange={onChange} />)

    await user.click(region(container, 'Chest'))
    await user.click(region(container, 'Chest'))

    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(screen.getByRole('radio', { name: 'Not specified' })).toBeChecked()
  })

  it('maps the front view as the patient facing you (their right on your left)', () => {
    const { container } = render(<Controlled />)
    const [front, back] = [...container.querySelectorAll('svg')]
    const xOf = (svg: Element, title: string) =>
      [...svg.querySelectorAll('path')].find((p) => p.querySelector('title')?.textContent === title)!.getAttribute('d')!

    expect(xOf(front!, 'Right arm').startsWith('M23,40')).toBe(true) // viewer's left
    expect(xOf(back!, 'Left arm').startsWith('M23,40')).toBe(true) // viewer's left from behind
  })

  it('is fully usable from the keyboard via the radio group', async () => {
    const user = userEvent.setup()
    render(<Controlled />)

    await user.click(screen.getByRole('radio', { name: 'Not specified' }))
    await user.keyboard('{ArrowDown}')

    expect(screen.getByRole('radio', { name: 'Head' })).toBeChecked()
  })

  it('offers whole-body as an explicit choice', async () => {
    const user = userEvent.setup()
    render(<Controlled />)

    await user.click(screen.getByText('Whole body / not one place', { selector: 'button' }))

    expect(screen.getByRole('radio', { name: 'Whole body / not one place' })).toBeChecked()
  })
})

describe('BodyMap: taps that miss the thin parts', () => {
  // jsdom has no layout, so give the front figure a real size: 100 x 228 px,
  // which makes screen pixels equal to viewBox units.
  function renderSized(onChange = vi.fn()) {
    const utils = render(<Controlled onChange={onChange} />)
    const front = utils.container.querySelector('svg')!
    vi.spyOn(front, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 228))
    return { ...utils, front, onChange }
  }

  it('a tap in the gap beside an arm picks the arm', () => {
    const { front, onChange } = renderSized()

    fireEvent.click(front, { clientX: 14, clientY: 70 })

    expect(onChange).toHaveBeenLastCalledWith('right_arm')
    expect(screen.getByRole('radio', { name: 'Right arm' })).toBeChecked()
  })

  it('highlights the part a pointer is aiming at, and clears it on leave', () => {
    const { container, front } = renderSized()

    fireEvent.pointerMove(front, { clientX: 58, clientY: 34 })
    expect(region(container, 'Neck')).toHaveClass('is-hovered')
    expect(front).toHaveClass('is-aiming')

    fireEvent.pointerLeave(front)
    expect(region(container, 'Neck')).not.toHaveClass('is-hovered')
  })

  it('a tap far from every part does nothing', () => {
    const { front, onChange } = renderSized()

    fireEvent.pointerMove(front, { clientX: 2, clientY: 2 })
    fireEvent.click(front, { clientX: 2, clientY: 2 })

    expect(onChange).not.toHaveBeenCalled()
    expect(front).not.toHaveClass('is-aiming')
  })

  it('ignores taps when disabled, and when the figure has no size yet', () => {
    const onChange = vi.fn()
    const { container, rerender } = render(<BodyMap value={null} onChange={onChange} disabled />)
    const front = container.querySelector('svg')!

    fireEvent.click(front, { clientX: 50, clientY: 18 })
    rerender(<BodyMap value={null} onChange={onChange} />)
    fireEvent.click(container.querySelector('svg')!, { clientX: 50, clientY: 18 }) // jsdom: zero-size box

    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('BodyHeatMap', () => {
  it('shades areas by how often they were logged and describes them', () => {
    const { container } = render(
      <BodyHeatMap counts={[
        { area: 'head', count: 10 },
        { area: 'neck', count: 5 },
      ]} />,
    )

    expect(screen.getByRole('img')).toHaveAccessibleName('Where symptoms are felt: Head 10, Neck 5')
    expect(region(container, 'Head')).toHaveStyle({ fillOpacity: '1' })
    expect(region(container, 'Neck')).toHaveStyle({ fillOpacity: '0.6' })
    expect(region(container, 'Chest')).not.toHaveClass('is-hot')
  })
})
