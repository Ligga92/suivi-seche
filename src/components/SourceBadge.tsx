import type { FoodSource } from '../db/types'

const STYLE: Record<FoodSource, { label: string; color: string }> = {
  ciqual: { label: 'CIQUAL', color: '#34C759' },
  off: { label: 'OFF', color: '#FF9F0A' },
  ai: { label: 'IA', color: '#BF5AF2' },
  recipe: { label: 'Recette', color: '#64D2FF' },
  user: { label: 'Moi', color: '#8E8E93' },
}

/** Petite étiquette indiquant d'où viennent les valeurs nutritionnelles. */
export function SourceBadge({ source }: { source: FoodSource }) {
  const s = STYLE[source]
  return (
    <span
      className="inline-flex h-[17px] items-center rounded-[5px] px-1.5 text-[10px] font-semibold tracking-wide"
      style={{ color: s.color, background: `${s.color}22` }}
    >
      {s.label}
    </span>
  )
}
