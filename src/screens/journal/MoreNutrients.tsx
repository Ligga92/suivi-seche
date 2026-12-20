import { useState } from 'react'
import { IconChevronDown } from '../../components/icons'
import { fmt1 } from '../../lib/format'

export interface NutrientBar {
  label: string
  value: number
  goal: number
  unit: string
  color: string
  /** « objectif » (réglable) ou « repère » (recommandation de santé). */
  kind: 'objectif' | 'repère'
  /** Pour un repère, on cherche à rester en dessous. */
  max?: boolean
}

/** Bouton « Plus de nutriments ⌄ » qui déplie des barres de progression. */
export function MoreNutrients({ bars }: { bars: NutrientBar[] }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button onClick={() => setOpen(!open)} className="pressable mx-auto flex min-h-11 items-center gap-1 px-3 text-[15px] text-muted">
        Plus de nutriments
        <IconChevronDown width={16} height={16} strokeWidth={2.4} className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="animate-fade-in space-y-3.5 rounded-2xl bg-card p-4">
          {bars.map((b) => <Bar key={b.label} {...b} />)}
        </div>
      )}
    </div>
  )
}

export function Bar({ label, value, goal, unit, color, kind, max }: NutrientBar) {
  const ratio = goal > 0 ? value / goal : 0
  const bad = max && ratio > 1
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-[15px]">
        <span>{label}</span>
        <span className="tabular text-muted">
          <span className={`font-semibold ${bad ? 'text-fat' : 'text-white'}`}>{fmt1(value)}</span> / {fmt1(goal)} {unit}
          <span className="ml-1.5 text-[12px]">{max ? `${kind} max` : kind}</span>
        </span>
      </div>
      <ProgressBar ratio={ratio} color={bad ? 'var(--color-fat)' : color} />
    </div>
  )
}

export function ProgressBar({ ratio, color }: { ratio: number; color: string }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)` }}>
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${Math.min(100, ratio * 100)}%`, background: color }}
      />
    </div>
  )
}
