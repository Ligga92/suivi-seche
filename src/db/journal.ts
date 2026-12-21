/** Lecture et écriture du journal (entrées et données du jour). */
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import type { Day, DayKey, Entry, MealSlot, Portion } from './types'
import { scale } from '../lib/nutrition'

/** Entrées d'un jour, en direct. `undefined` pendant le chargement. */
export function useEntries(date: DayKey): Entry[] | undefined {
  return useLiveQuery(() => db.entries.where('date').equals(date).sortBy('createdAt'), [date])
}

/** Données du jour (séance, eau, pas, sommeil), avec des valeurs par défaut. */
export function useDay(date: DayKey): Day {
  const d = useLiveQuery(() => db.days.get(date), [date])
  return { date, training: false, waterMl: 0, ...d }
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
  })
}

/** Remet des entrées supprimées (bouton « Annuler »). */
export async function restoreEntries(entries: Entry[]): Promise<void> {
  await db.entries.bulkPut(entries)
}

/** Copie toutes les entrées d'un jour vers un autre (nouvelles entrées, mêmes moments). */
export async function copyDay(from: DayKey, to: DayKey): Promise<number> {
  const src = await db.entries.where('date').equals(from).sortBy('createdAt')
  const now = Date.now()
  await db.entries.bulkAdd(src.map(({ id: _id, ...e }, i) => ({ ...e, date: to, createdAt: now + i })))
  return src.length
}

/**
 * Copie les aliments d'un moment de repas vers une ou plusieurs dates (et éventuellement un autre moment).
 * Renvoie les identifiants créés, pour pouvoir annuler.
 */
export async function copyMeal(from: DayKey, slot: MealSlot, to: DayKey[], toSlot: MealSlot = slot): Promise<number[]> {
  const src = await db.entries.where('[date+meal]').equals([from, slot]).sortBy('createdAt')
  const now = Date.now()
  const rows = to.flatMap((date) => src.map(({ id: _id, ...e }, i) => ({ ...e, date, meal: toSlot, createdAt: now + i })))
  return (await db.entries.bulkAdd(rows, { allKeys: true })) as number[]
}

export async function hasEntries(date: DayKey): Promise<boolean> {
  return (await db.entries.where('date').equals(date).count()) > 0
}
