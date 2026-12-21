import { db } from '../../db/db'
import { DEFAULT_SETTINGS, useSettings } from '../../db/settings'
import type { DayKey } from '../../db/types'
import { fmt } from '../../lib/format'
import { todayKey } from '../../lib/date'
import { showToast } from '../../lib/toast'
import { applySmoothing, clearSmoothing, dayName, useWeekBudget } from '../../lib/week'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { addDays, fromKey } from '../../lib/date'
import { shortDate } from '../../lib/format'
import { TreatSheet } from './TreatSheet'

/**
 * Compteur de la semaine (lundi → dimanche) et, après un jour au-dessus de l'objectif,
 * proposition bienveillante de lisser le surplus sur les jours restants.
 */
export function WeekBudgetCard({ date }: { date: DayKey }) {
  const settings = useSettings()
  const w = useWeekBudget(date, settings.goals)
  const [treatOpen, setTreatOpen] = useState(false)
  const start = w?.start
  const treats = useLiveQuery(() => (start ? db.treats.where('date').between(start, addDays(start, 6), true, true).sortBy('date') : []), [start])
  if (!w) return null

  const pct = w.budget > 0 ? Math.min(100, (w.consumed / w.budget) * 100) : 0
  const over = w.consumed > w.budget
  const ignored = settings.budgetIgnored
  const isIgnored = ignored?.week === w.start && w.net <= ignored.net + 150
  const lastDay = w.remaining.length ? dayName(w.days[6].date) : ''
  const perDayApplied = w.remaining.length ? Math.round(w.applied / w.remaining.length / 10) * 10 : 0

  const ignore = async () => {
    const s = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
    await db.settings.put({ ...s, budgetIgnored: { week: w.start, net: w.net } })
  }
  const apply = async (perDay: number) => {
    await applySmoothing(w, perDay)
    showToast(`Objectif ajusté jusqu'à ${lastDay}`, { label: 'Annuler', run: () => clearSmoothing(w) })
  }

  return (
    <div className="rounded-2xl bg-card px-4 py-3.5">
      <div className="flex items-baseline justify-between">
        <p className="text-[15px] font-semibold">Semaine</p>
        <p className="tabular text-[15px]">
          <span className="font-semibold">{fmt(w.consumed)}</span>
          <span className="text-muted"> / {fmt(w.budget)} kcal</span>
        </p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/8">
        <div className="h-full rounded-full transition-[width]" style={{ width: `${pct}%`, background: over ? 'var(--color-carbs)' : 'var(--color-kcal)' }} />
      </div>
      <p className="tabular mt-1.5 text-[13px] text-muted">
        {over ? `Budget de la semaine dépassé de ${fmt(w.consumed - w.budget)} kcal` : `Il reste ${fmt(w.budget - w.consumed)} kcal sur la semaine`}
      </p>

      {w.proposal && !isIgnored && (
        <div className="mt-3 rounded-xl bg-white/6 p-3">
          <p className="text-[14px] leading-snug">
            Les jours passés font <span className="font-semibold">{fmt(w.net)} kcal</span> de plus que prévu, rien de grave.
            Pour rester dans ton budget, tu peux lisser : <span className="font-semibold">−{fmt(w.proposal.perDay)} kcal/jour</span>{' '}
            {w.remaining.length > 1 ? `jusqu'à ${lastDay}` : "aujourd'hui"}.
          </p>
          <p className="mt-1 text-[12px] text-muted">Jamais moins de 1 800 kcal par jour.</p>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button onClick={() => apply(w.proposal!.perDay)} className="pressable min-h-10 rounded-lg bg-white/12 text-[14px] font-semibold text-kcal">
              Appliquer
            </button>
            <button onClick={ignore} className="pressable min-h-10 rounded-lg bg-white/6 text-[14px] font-medium text-muted">
              Ignorer
            </button>
          </div>
        </div>
      )}
      {!w.proposal && w.applied > 0 && (
        <p className="mt-2 text-[13px] text-muted">
          Lissage en cours : −{fmt(perDayApplied)} kcal/jour {w.remaining.length > 1 ? `jusqu'à ${lastDay}` : "aujourd'hui"}.{' '}
          <button onClick={() => clearSmoothing(w)} className="pressable text-accent">Retirer</button>
        </p>
      )}

      {treats?.map((t) => {
        const cuts = w.days.filter((d) => d.date !== t.date && d.date >= t.createdOn && d.date >= todayKey())
        const isToday = t.date === date
        return (
          <p key={t.id} className="mt-2 text-[13px] leading-snug">
            🎉 <span className="font-medium">{t.label}</span> <span className="capitalize">{shortDate(fromKey(t.date))}</span> : +{fmt(t.kcal)} kcal
            {isToday ? " aujourd'hui, profite !" : cuts.length ? <span className="text-muted">, marge gardée sur les autres jours de la semaine.</span> : '.'}
          </p>
        )
      })}
      <button onClick={() => setTreatOpen(true)} className="pressable mt-2 min-h-9 text-[14px] font-medium text-accent">+ Prévoir un écart</button>
      <TreatSheet open={treatOpen} onClose={() => setTreatOpen(false)} />
    </div>
  )
}
