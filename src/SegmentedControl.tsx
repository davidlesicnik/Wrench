import type { CSSProperties, ReactNode } from 'react'
import { playHaptic } from './haptics'

export function SegmentedControl<T extends string>({ label, options, value, select, renderLabel, haptics = true }: {
  label: string
  options: readonly T[]
  value: T
  select: (value: T) => void
  renderLabel?: (value: T) => ReactNode
  haptics?: boolean
}) {
  const style = {
    '--segment-count': options.length,
    '--segment-index': options.indexOf(value)
  } as CSSProperties

  return <div className="segmented-control" role="group" aria-label={label} style={style}>
    <span className="segmented-control-pill" aria-hidden="true"/>
    {options.map(option => <button type="button" key={option} aria-pressed={option === value} onClick={() => {
      if (haptics && option !== value) playHaptic('selection')
      select(option)
    }}>{renderLabel ? renderLabel(option) : option}</button>)}
  </div>
}
