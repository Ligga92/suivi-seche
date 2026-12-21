/**
 * Écarts planifiés : l'objectif du jour J monte de l'estimation, et les jours d'avant de la même semaine
 * (à partir du jour de l'annonce) baissent un peu pour garder la marge, jamais sous 1 800 kcal.
 * S'il ne reste aucun jour avant dans la semaine, la baisse se fait sur les jours d'après.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { DayKey, Goals, PlannedTreat } from '../db/types'
import { addDays, todayKey } from './date'
import { baseKcal, MIN_DAY_KCAL } from './nutrition'
import { weekStart } from './week'

/** Ajustements (kcal) par date dus aux écarts de la liste, pour la semaine qui commence `start`. */
export function treatAdjustments(treats: PlannedTreat[], start: DayKey, goals: Goals, trainingOf: (d: DayKey) => boolean): Map<DayKey, number> {
  const out = new Map<DayKey, number>()
  const add = (d: DayKey, n: number) => out.set(d, (out.get(d) ?? 0) + n)
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const events = treats.filter((t) => t.date >= start && t.date <= week[6]).sort((a, b) => a.date.localeCompare(b.date))
  const eventDays = new Set(events.map((t) => t.date))
  // Marge encore disponible par jour (au-dessus de 1 800).
  const room = new Map(week.map((d) => [d, Math.max(0, baseKcal(goals, trainingOf(d)) - MIN_DAY_KCAL)]))

  for (const t of events) {
    add(t.date, t.kcal)
    const ok = (d: DayKey) => d >= t.createdOn && !eventDays.has(d)
    // D'abord les jours d'avant ; ce qui ne rentre pas (plancher de 1 800 kcal) va sur les jours d'après.
    let left = t.kcal
    for (const days of [week.filter((d) => d < t.date && ok(d)), week.filter((d) => d > t.date && ok(d))]) {
      // Répartition équitable, en reportant ce qui ne rentre pas sur les jours qui ont encore de la marge.
      for (let pass = 0; pass < 4 && left > 1; pass++) {
        const open = days.filter((d) => room.get(d)! > 0)
        if (!open.length) break
        const share = left / open.length
        for (const d of open) {
          const cut = Math.min(share, room.get(d)!)
          room.set(d, room.get(d)! - cut)
          add(d, -cut)
          left -= cut
        }
      }
    }
  }
  for (const [d, n] of out) out.set(d, Math.round(n / 10) * 10)
  return out
}

/** Écarts à venir (aujourd'hui compris), en direct. */
export const useUpcomingTreats = () => useLiveQuery(() => db.treats.where('date').aboveOrEqual(todayKey()).sortBy('date'), [])

/** Écarts de la semaine qui contient `date`. */
export async function weekTreats(date: DayKey): Promise<PlannedTreat[]> {
  const start = weekStart(date)
  return db.treats.where('date').between(start, addDays(start, 6), true, true).toArray()
}

export async function addTreat(t: Omit<PlannedTreat, 'id' | 'createdOn'>): Promise<number> {
  return (await db.treats.add({ ...t, createdOn: todayKey() }))!
}
export const deleteTreat = (id: number) => db.treats.delete(id)
