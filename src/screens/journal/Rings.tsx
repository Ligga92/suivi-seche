import { Ring } from '../../components/Ring'
import { fmt } from '../../lib/format'
import type { DayTargets } from '../../lib/nutrition'

interface Totals { kcal: number; protein: number; carbs: number; fat: number }

/** Les 4 anneaux : un grand pour les calories, trois petits pour les macros. */
export interface Pace {
  /** Protéines attendues à cette heure-ci. */
  expected: number
  /** Retard de plus de 30 g : idée simple tirée de mes aliments habituels. */
  idea?: string
  behind: number
}

export function Rings({ totals, targets, pace }: { totals: Totals; targets: DayTargets; pace?: Pace }) {
  const left = Math.round(targets.kcal - totals.kcal)
  const over = left < 0
  return (
    <div className="rounded-2xl bg-card px-4 pt-5 pb-4">
      <div className="flex items-center justify-between px-1">
        <Stat label="Mangé" value={fmt(totals.kcal)} />
        <Ring value={totals.kcal} goal={targets.kcal} color="var(--color-kcal)" size={164} stroke={14}>
          <span className={`tabular text-[34px] leading-none font-bold tracking-tight ${over ? 'text-fat' : ''}`}>
            {over ? `+${fmt(-left)}` : fmt(left)}
          </span>
          <span className="mt-1 text-[13px] text-muted">{over ? 'kcal de trop' : 'kcal restantes'}</span>
          <span className="tabular mt-0.5 text-[12px] text-muted/80">sur {fmt(targets.kcal)}</span>
        </Ring>
        <Stat label="Objectif" value={fmt(targets.kcal)} />
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2">
        <Macro label="Protéines" value={totals.protein} goal={targets.protein} color="var(--color-protein)"
          note={pace ? `repère : ~${fmt(pace.expected)} g à cette heure` : undefined} />
        <Macro label="Glucides" value={totals.carbs} goal={targets.carbs} color="var(--color-carbs)" />
        <Macro label="Lipides" value={totals.fat} goal={targets.fat} color="var(--color-fat)" />
      </div>
      {pace?.idea && (
        <p className="mt-3 rounded-xl bg-protein/12 px-3 py-2 text-[13px] leading-snug">
          ~{fmt(pace.behind)} g de protéines de retard sur le rythme. Une idée simple : {pace.idea}.
        </p>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="w-16 text-center">
      <p className="tabular text-[17px] font-semibold">{value}</p>
      <p className="text-[12px] text-muted">{label}</p>
    </div>
  )
}

function Macro({ label, value, goal, color, note }: { label: string; value: number; goal: number; color: string; note?: string }) {
  const left = Math.round(goal - value)
  return (
    <div className="flex flex-col items-center text-center">
      <Ring value={value} goal={goal} color={color} size={74} stroke={8}>
        <span className="tabular text-[17px] leading-none font-semibold">{fmt(value)}</span>
        <span className="text-[11px] text-muted">/ {fmt(goal)} g</span>
      </Ring>
      <p className="mt-2 text-[13px] font-medium">{label}</p>
      <p className={`tabular text-[12px] ${left < 0 ? 'text-fat' : 'text-muted'}`}>
        {left < 0 ? `${fmt(-left)} g de trop` : `${fmt(left)} g restants`}
      </p>
      {note && <p className="tabular mt-0.5 text-[11px] leading-tight text-protein">{note}</p>}
    </div>
  )
}
