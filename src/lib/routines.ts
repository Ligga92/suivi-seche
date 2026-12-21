/**
 * Repas habituels : même repas (mêmes aliments) au même moment, plusieurs jours.
 * À l'heure habituelle, le Journal propose « Ton petit-déj habituel ? » avec un bouton Ajouter.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { DayKey, Entry, MealSlot } from '../db/types'
import { addDays, todayKey } from './date'
import { normalize } from './search'

const WINDOW = 21 // jours regardés
const MIN_DAYS = 3 // occurrences pour parler de routine
const RECENT = 10 // au moins une fois sur les 10 derniers jours

export interface Routine {
  key: string
  meal: MealSlot
  /** Entrées de la dernière fois (quantités comprises). */
  entries: Entry[]
  days: number
  /** Heure habituelle (décimale). */
  hour: number
  kcal: number
}

const foodKey = (e: Entry) => e.ciqualCode ? `c${e.ciqualCode}` : e.foodId ? `f${e.foodId}` : e.recipeId ? `r${e.recipeId}` : `n${normalize(e.name)}`

export function detectRoutines(entries: Entry[], today = todayKey()): Routine[] {
  // Regroupe par (jour, moment).
  const groups = new Map<string, Entry[]>()
  for (const e of entries) {
    if (e.date >= today) continue
    const k = `${e.date}|${e.meal}`
    groups.set(k, [...(groups.get(k) ?? []), e])
  }
  // Même signature (ensemble d'aliments) pour un même moment = même repas.
  const bySig = new Map<string, Array<{ date: DayKey; list: Entry[] }>>()
  for (const [k, list] of groups) {
    const [date, meal] = k.split('|')
    const sig = `${meal}:${[...new Set(list.map(foodKey))].sort().join('+')}`
    bySig.set(sig, [...(bySig.get(sig) ?? []), { date, list }])
  }
  const out: Routine[] = []
  for (const [key, occ] of bySig) {
    if (occ.length < MIN_DAYS) continue
    occ.sort((a, b) => a.date.localeCompare(b.date))
    const last = occ.at(-1)!
    if (last.date < addDays(today, -RECENT)) continue
    const hours = occ.map((o) => Math.min(...o.list.map((e) => { const d = new Date(e.createdAt); return d.getHours() + d.getMinutes() / 60 }))).sort((a, b) => a - b)
    out.push({
      key,
      meal: last.list[0].meal,
      entries: last.list,
      days: occ.length,
      hour: hours[Math.floor(hours.length / 2)],
      kcal: Math.round(last.list.reduce((s, e) => s + e.totals.kcal, 0)),
    })
  }
  // Pour un même moment, la routine la plus fréquente d'abord.
  return out.sort((a, b) => b.days - a.days)
}

/** Routines en direct (21 derniers jours). */
export function useRoutines(): Routine[] | undefined {
  const today = todayKey()
  return useLiveQuery(async () => detectRoutines(await db.entries.where('date').between(addDays(today, -WINDOW), today, true, false).toArray(), today), [today])
}

export const ROUTINE_TITLE: Record<MealSlot, string> = {
  breakfast: 'Ton petit-déj habituel ?',
  lunch: 'Ton déjeuner habituel ?',
  snack: 'Ta collation habituelle ?',
  dinner: 'Ton dîner habituel ?',
  postWorkout: 'Ton après-séance habituel ?',
}
