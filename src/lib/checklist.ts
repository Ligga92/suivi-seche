/**
 * Checklist du jour : compléments, pesée, eau, pas. Les éléments « auto » se cochent tout seuls
 * (eau et pas quand l'objectif est atteint, pesée quand une pesée est notée ce jour-là).
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { DEFAULT_GOALS } from '../db/settings'
import type { ChecklistItem, Day, DayKey, Goals } from '../db/types'
import { addDays, todayKey } from './date'

export const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: 'creatine', label: 'Créatine' },
  { id: 'omega3', label: 'Oméga 3' },
  { id: 'vitamins', label: 'Vitamines' },
  { id: 'weigh', label: 'Pesée', auto: 'weight' },
  { id: 'water', label: 'Eau', auto: 'water' },
  { id: 'steps', label: 'Pas', auto: 'steps' },
]

/** Un élément est-il coché ce jour-là ? */
export function isChecked(item: ChecklistItem, day: Day | undefined, weighed: boolean, goals: Goals): boolean {
  if (day?.checks?.includes(item.id)) return true
  if (item.auto === 'water') return (day?.waterMl ?? 0) >= goals.waterMl
  if (item.auto === 'steps') return (day?.steps ?? 0) >= goals.steps
  if (item.auto === 'weight') return weighed
  return false
}

/** Coche ou décoche un élément manuel. */
export async function toggleCheck(date: DayKey, id: string): Promise<void> {
  await db.transaction('rw', db.days, async () => {
    const d = await db.days.get(date)
    const checks = new Set(d?.checks ?? [])
    if (checks.has(id)) checks.delete(id)
    else checks.add(id)
    await db.days.put({ date, training: false, waterMl: 0, ...d, checks: [...checks] })
  })
}

/** Série de jours où tout est coché (aujourd'hui pas encore fini ne casse pas la série). */
export function useChecklistStreak(items: ChecklistItem[]): number | undefined {
  return useLiveQuery(async () => {
    if (!items.length) return 0
    const today = todayKey()
    const from = addDays(today, -365)
    const [days, weights, s] = await Promise.all([
      db.days.where('date').between(from, today, true, true).toArray(),
      db.weights.where('date').between(from, today, true, true).toArray(),
      db.settings.get('app'),
    ])
    const goals = { ...DEFAULT_GOALS, ...s?.goals }
    const dayMap = new Map(days.map((d) => [d.date, d]))
    const weighed = new Set(weights.map((w) => w.date))
    const full = (d: DayKey) => items.every((i) => isChecked(i, dayMap.get(d), weighed.has(d), goals))
    let d = today
    if (!full(d)) d = addDays(d, -1)
    let n = 0
    while (d >= from && full(d)) { n++; d = addDays(d, -1) }
    return n
  }, [items.map((i) => i.id + (i.auto ?? '')).join()])
}
