import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { DayKey } from '../../db/types'
import { fmt } from '../../lib/format'
import { MEAL_SHORT, MEAL_TO } from '../../lib/meals'
import { addPlannedToJournal, planTotals } from '../../lib/plan'
import { showToast } from '../../lib/toast'

/** Repas du planning prévus ce jour-là et pas encore notés : ajout en un tap. */
export function PlannedToday({ date }: { date: DayKey }) {
  const meals = useLiveQuery(() => db.plan.where('date').equals(date).filter((m) => !m.addedAt).toArray(), [date])
  if (!meals?.length) return null
  return (
    <div className="overflow-hidden rounded-2xl bg-card">
      <p className="px-4 pt-3 pb-1 text-[15px] font-semibold">📅 Prévu au planning</p>
      {meals.map((m) => (
        <div key={m.id} className="flex min-h-12 items-center gap-3 border-t border-sep px-4 py-2">
          <span className="w-[72px] shrink-0 text-[13px] text-muted">{MEAL_SHORT[m.meal]}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px]">{m.name}</span>
            <span className="tabular text-[12px] text-muted">{fmt(planTotals(m).kcal)} kcal · {fmt(planTotals(m).protein)} g prot.</span>
          </span>
          <button
            onClick={async () => { await addPlannedToJournal(m); showToast(`${m.name} ajouté ${MEAL_TO[m.meal]}`) }}
            className="pressable min-h-9 rounded-full bg-white/10 px-3.5 text-[14px] font-semibold text-accent"
          >
            Ajouter
          </button>
        </div>
      ))}
    </div>
  )
}
