/** Lecture et écriture du journal (entrées et données du jour). */
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import type { Day, DayKey, Entry, MealSlot, Portion } from './types'
import { scale } from '../lib/nutrition'
import { addDays } from '../lib/date'
import { treatAdjustments } from '../lib/treats'
import { weekStart } from '../lib/week'
import { DEFAULT_GOALS } from './settings'
import { giveBackToStock, takeFromStock } from '../lib/stock'

/** Entrées d'un jour, en direct. `undefined` pendant le chargement. */
export function useEntries(date: DayKey): Entry[] | undefined {
  return useLiveQuery(() => db.entries.where('date').equals(date).sortBy('createdAt'), [date])
}

/**
 * Données du jour (séance, eau, pas, sommeil), avec des valeurs par défaut. `kcalAdjust` inclut aussi l'effet des écarts planifiés de la semaine
 * (valeur calculée : ne pas réécrire cet objet tel quel dans la base).
 */
export function useDay(date: DayKey): Day {
  const r = useLiveQuery(async () => {
    const start = weekStart(date)
    const [d, treats] = await Promise.all([db.days.get(date), db.treats.where('date').between(start, addDays(start, 6), true, true).toArray()])
    if (!treats.length) return { d, treat: 0 }
    const [rows, s] = await Promise.all([db.days.where('date').between(start, addDays(start, 6), true, true).toArray(), db.settings.get('app')])
    const training = new Map(rows.map((x) => [x.date, x.training]))
    const adj = treatAdjustments(treats, start, { ...DEFAULT_GOALS, ...s?.goals }, (k) => training.get(k) ?? false)
    return { d, treat: adj.get(date) ?? 0 }
  }, [date])
  const day: Day = { date, training: false, waterMl: 0, ...r?.d }
  if (r?.treat) day.kcalAdjust = (day.kcalAdjust ?? 0) + r.treat
  return day
}

export async function patchDay(date: DayKey, patch: Partial<Omit<Day, 'date'>>): Promise<void> {
  await db.transaction('rw', db.days, async () => {
    const d = await db.days.get(date)
    await db.days.put({ date, training: false, waterMl: 0, ...d, ...patch })
  })
}

/** Ce qu'il faut pour créer une entrée ; les totaux sont calculés ici. */
export type NewEntry = Omit<Entry, 'id' | 'createdAt' | 'totals'>

export async function addEntry(e: NewEntry): Promise<number> {
  const id = await addEntryOnly(e)
  // « Mon stock » : on déduit la quantité si on la suit (sans bloquer l'ajout).
  takeFromStock(e).then((stockTaken) => stockTaken && db.entries.update(id, { stockTaken })).catch(() => undefined)
  return id
}

async function addEntryOnly(e: NewEntry): Promise<number> {
  return db.transaction('rw', db.entries, db.foods, async () => {
    const id = await db.entries.add({ ...e, totals: scale(e.per100g, e.grams), createdAt: Date.now() })
    // Statistiques d'usage de l'aliment (pour « Récents » et le tri).
    const f = e.foodId
      ? await db.foods.get(e.foodId)
      : e.ciqualCode
        ? await db.foods.where('ciqualCode').equals(e.ciqualCode).first()
        : undefined
    if (f) await db.foods.update(f.id!, { useCount: f.useCount + 1, lastUsedAt: Date.now() })
    return id as number
  })
}

/**
 * Modifie quantité, unité et/ou moment. Les valeurs pour 100 g restent celles figées à l'ajout.
 * `unit: null` repasse la quantité en grammes.
 */
export async function updateEntry(id: number, patch: { grams?: number; meal?: MealSlot; unit?: Portion | null }): Promise<void> {
  const e = await db.entries.get(id)
  if (!e) return
  const grams = patch.grams ?? e.grams
  const { unit, ...rest } = patch
  await db.entries.update(id, {
    ...rest, grams, totals: scale(e.per100g, grams),
    ...(unit !== undefined ? { unit: unit ?? undefined } : {}),
  })
}

export async function deleteEntries(ids: number[]): Promise<Entry[]> {
  return db.transaction('rw', db.entries, async () => {
    const removed = (await db.entries.bulkGet(ids)).filter((e): e is Entry => !!e)
    await db.entries.bulkDelete(ids)
    return removed
  }).then(async (removed) => {
    await giveBackToStock(removed).catch(() => undefined)
    return removed
  })
}

/** Remet des entrées supprimées (bouton « Annuler »). */
export async function restoreEntries(entries: Entry[]): Promise<void> {
  await db.entries.bulkPut(entries)
  await giveBackToStock(entries, -1).catch(() => undefined)
}

/** Copie toutes les entrées d'un jour vers un autre (nouvelles entrées, mêmes moments). */
export async function copyDay(from: DayKey, to: DayKey): Promise<number> {
  const src = await db.entries.where('date').equals(from).sortBy('createdAt')
  const now = Date.now()
  await db.entries.bulkAdd(src.map(({ id: _id, stockTaken: _s, ...e }, i) => ({ ...e, date: to, createdAt: now + i })))
  return src.length
}

/**
 * Copie les aliments d'un moment de repas vers une ou plusieurs dates (et éventuellement un autre moment).
 * Renvoie les identifiants créés, pour pouvoir annuler.
 */
export async function copyMeal(from: DayKey, slot: MealSlot, to: DayKey[], toSlot: MealSlot = slot): Promise<number[]> {
  const src = await db.entries.where('[date+meal]').equals([from, slot]).sortBy('createdAt')
  const now = Date.now()
  const rows = to.flatMap((date) => src.map(({ id: _id, stockTaken: _s, ...e }, i) => ({ ...e, date, meal: toSlot, createdAt: now + i })))
  return (await db.entries.bulkAdd(rows, { allKeys: true })) as number[]
}

export async function hasEntries(date: DayKey): Promise<boolean> {
  return (await db.entries.where('date').equals(date).count()) > 0
}
