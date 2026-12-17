import { render, screen } from '@testing-library/react'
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
