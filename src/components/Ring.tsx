import type { ReactNode } from 'react'

interface Props {
  value: number
  goal: number
  color: string
  size: number
  stroke: number
  children?: ReactNode
}

/** Anneau de progression. Passe en rouge (plein) quand l'objectif est dépassé. */
export function Ring({ value, goal, color, size, stroke, children }: Props) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const ratio = goal > 0 ? value / goal : 0
  const over = ratio > 1
  const shown = Math.min(1, Math.max(0, ratio))
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={0.18} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={over ? 'var(--color-fat)' : color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - shown)}
          style={{ transition: 'stroke-dashoffset 0.6s cubic-bezier(0.32,0.72,0,1), stroke 0.3s' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}
