/**
 * Budget de la semaine (lundi → dimanche) : somme des objectifs de chaque jour (repos ou séance),
 * et lissage d'un surplus sur les jours restants (jamais sous 1 800 kcal par jour).
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { DayKey, Goals } from '../db/types'
import { addDays, fromKey, todayKey } from './date'
import { baseKcal, MIN_DAY_KCAL } from './nutrition'
import { treatAdjustments } from './treats'

/** Lundi de la semaine d'une date. */
export function weekStart(date: DayKey): DayKey {
  const dow = (fromKey(date).getDay() + 6) % 7 // lundi = 0
  return addDays(date, -dow)
}

export interface WeekDay {
  date: DayKey
  /** Objectif de base (sans lissage). */
  base: number
  adjust: number
  eaten: number
  logged: boolean
}

export interface WeekBudget {
  start: DayKey
  days: WeekDay[]
  /** Somme des objectifs de base de la semaine. */
  budget: number
  /** Kcal notées sur la semaine. */
  consumed: number
  /** Écart (notés − objectifs) des jours passés notés : > 0 = surplus. */
  net: number
  /** Jours restants (aujourd'hui compris) si c'est la semaine en cours. */
  remaining: WeekDay[]
  /** Lissage déjà appliqué sur les jours restants (kcal en moins au total). */
  applied: number
  /** Proposition : kcal en moins par jour restant (après plancher), ou undefined. */
  proposal?: { perDay: number; total: number }
}

const SMOOTH_MIN = 100 // en dessous, on ne propose rien

export function computeWeek(start: DayKey, goals: Goals, rows: { date: DayKey; training: boolean; kcalAdjust?: number }[], eatenBy: Map<DayKey, number>, today = todayKey(), treatAdj = new Map<DayKey, number>()): WeekBudget {
  const dayMap = new Map(rows.map((r) => [r.date, r]))
  const days: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i)
    const r = dayMap.get(date)
    return {
      date,
      // Objectif du jour, écarts planifiés compris (le jour J plus haut, les jours d'avant un peu plus bas).
      base: baseKcal(goals, r?.training ?? false) + (treatAdj.get(date) ?? 0),
      adjust: r?.kcalAdjust ?? 0,
      eaten: eatenBy.get(date) ?? 0,
      logged: eatenBy.has(date),
    }
  })
  const budget = days.reduce((s, d) => s + d.base, 0)
  const consumed = days.reduce((s, d) => s + d.eaten, 0)
  // Seuls les jours passés notés comptent : un jour oublié n'est pas un jour à 0 kcal.
  const net = days.filter((d) => d.date < today && d.logged).reduce((s, d) => s + d.eaten - d.base, 0)
  const remaining = days.filter((d) => d.date >= today)
  const applied = -remaining.reduce((s, d) => s + Math.min(0, d.adjust), 0)

  let proposal: WeekBudget['proposal']
  if (remaining.length && net > SMOOTH_MIN) {
    const room = remaining.reduce((s, d) => s + Math.max(0, d.base - MIN_DAY_KCAL), 0)
    const total = Math.min(net, room)
    const perDay = Math.ceil(total / remaining.length / 10) * 10
    if (perDay >= 10 && Math.abs(total - applied) > 80) proposal = { perDay, total }
  }
  return { start, days, budget, consumed, net, remaining, applied, proposal }
}

/** Budget de la semaine qui contient `date`, en direct. */
export function useWeekBudget(date: DayKey, goals: Goals): WeekBudget | undefined {
  const start = weekStart(date)
  const end = addDays(start, 6)
  const data = useLiveQuery(async () => {
    const [entries, rows, treats] = await Promise.all([
      db.entries.where('date').between(start, end, true, true).toArray(),
      db.days.where('date').between(start, end, true, true).toArray(),
      db.treats.where('date').between(start, end, true, true).toArray(),
    ])
    const by = new Map<DayKey, number>()
    for (const e of entries) by.set(e.date, (by.get(e.date) ?? 0) + e.totals.kcal)
    return { rows, by, treats }
  }, [start, end])
  if (!data) return undefined
  const training = new Map(data.rows.map((r) => [r.date, r.training]))
  const adj = treatAdjustments(data.treats, start, goals, (d) => training.get(d) ?? false)
  return computeWeek(start, goals, data.rows, data.by, undefined, adj)
}

/** Applique le lissage : chaque jour restant baisse de `perDay` kcal, sans passer sous 1 800 kcal. */
export async function applySmoothing(w: WeekBudget, perDay: number): Promise<void> {
  await db.transaction('rw', db.days, async () => {
    for (const d of w.remaining) {
      const adjust = -Math.min(perDay, Math.max(0, d.base - MIN_DAY_KCAL))
      const cur = await db.days.get(d.date)
      await db.days.put({ date: d.date, training: false, waterMl: 0, ...cur, kcalAdjust: adjust || undefined })
    }
  })
}

/** Retire le lissage des jours restants. */
export async function clearSmoothing(w: WeekBudget): Promise<void> {
  await db.transaction('rw', db.days, async () => {
    for (const d of w.remaining) {
      const cur = await db.days.get(d.date)
      if (cur?.kcalAdjust) await db.days.put({ ...cur, kcalAdjust: undefined })
    }
  })
}

const DAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
export const dayName = (date: DayKey) => DAY_NAMES[fromKey(date).getDay()]

