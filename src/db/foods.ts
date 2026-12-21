/** Aliments enregistrés (Mes aliments, favoris) et aliments récents. */
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import type { Food, Usual } from './types'
import { barcodeVariants } from '../lib/barcode'
import { draftFromEntry, foodKey, type FoodDraft } from '../lib/foodDraft'

export interface Recent {
  key: string
  draft: FoodDraft
  /** Dernière quantité utilisée = portion habituelle. */
  usual: Usual
}

/**
 * Aliments récents, tirés des dernières entrées du journal (un seul exemplaire par aliment).
 * Renvoie aussi la portion habituelle de chaque aliment, utilisée partout ailleurs.
 */
export function useRecents(limit = 40): { list: Recent[]; habitual: Map<string, Usual> } | undefined {
  return useLiveQuery(async () => {
    const entries = await db.entries.orderBy('createdAt').reverse().limit(400).toArray()
    const habitual = new Map<string, Usual>()
    const list: Recent[] = []
    for (const e of entries) {
      const key = foodKey(e)
      if (habitual.has(key)) continue
      const usual = { grams: e.grams, unit: e.unit }
      habitual.set(key, usual)
      if (list.length < limit) list.push({ key, draft: draftFromEntry(e), usual })
    }
    return { list, habitual }
  }, [limit])
}

export function useFavorites(): Food[] | undefined {
  return useLiveQuery(async () => (await db.foods.where('favorite').equals(1).toArray()).sort(byName), [])
}

/** Mes aliments : créés à la main, scannés ou lus par l'IA (pas les copies CIQUAL). */
export function useMyFoods(): Food[] | undefined {
  return useLiveQuery(async () => (await db.foods.where('source').noneOf(['ciqual']).toArray()).sort(byName), [])
}

const byName = (a: Food, b: Food) => a.name.localeCompare(b.name, 'fr')

/** L'aliment enregistré correspondant à un brouillon (par id, ou par code CIQUAL). */
export async function findFood(d: Pick<FoodDraft, 'foodId' | 'ciqualCode'>): Promise<Food | undefined> {
  if (d.foodId) return db.foods.get(d.foodId)
  if (d.ciqualCode) return db.foods.where('ciqualCode').equals(d.ciqualCode).first()
  return undefined
}

/** Ajoute/retire des favoris. Un aliment CIQUAL est copié dans la base la première fois. */
export async function toggleFavorite(d: FoodDraft): Promise<void> {
  const f = await findFood(d)
  if (f) {
    await db.foods.update(f.id!, { favorite: f.favorite ? 0 : 1 })
  } else if (d.ciqualCode) {
    await db.foods.add({
      name: d.name, source: 'ciqual', ciqualCode: d.ciqualCode, per100g: d.per100g,
      portions: [], favorite: 1, useCount: 0,
    })
  }
}

/** Un produit déjà scanné ou créé avec ce code-barres ? */
export async function findByBarcode(code: string): Promise<Food | undefined> {
  return db.foods.where('barcode').anyOf(barcodeVariants(code)).first()
}

/** Enregistre un produit Open Food Facts dans Mes aliments (pour ne plus jamais le redemander). */
export async function saveFood(food: Omit<Food, 'id'>): Promise<Food> {
  const id = (await db.foods.add(food)) as number
  return { ...food, id }
}

export async function deleteFood(id: number): Promise<void> {
  // Les entrées du journal gardent leurs valeurs figées : rien d'autre à modifier.
  await db.foods.delete(id)
}
