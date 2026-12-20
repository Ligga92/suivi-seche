/** « Brouillon » d'aliment : ce qu'il faut savoir pour l'ajouter au journal, quelle que soit sa source. */
import type { Entry, Food, FoodSource, Nutrients, Portion } from '../db/types'
import type { CiqualFood } from './ciqual'

export interface FoodDraft {
  name: string
  brand?: string
  source: FoodSource
  per100g: Nutrients
  portions: Portion[]
  /** Quantité proposée par défaut (portion habituelle). */
  defaultGrams?: number
  foodId?: number
  ciqualCode?: string
  portionOnly?: boolean
  imageUrl?: string
}

export const draftFromCiqual = (c: CiqualFood, grams?: number): FoodDraft => ({
  name: c.name, source: 'ciqual', per100g: c.per100g, portions: [], ciqualCode: c.code, defaultGrams: grams,
})

export const draftFromFood = (f: Food, grams?: number): FoodDraft => ({
  name: f.name, brand: f.brand, source: f.source, per100g: f.per100g, portions: f.portions,
  defaultGrams: grams ?? f.defaultGrams, foodId: f.id, ciqualCode: f.ciqualCode, imageUrl: f.imageUrl,
})

export const draftFromEntry = (e: Entry): FoodDraft => ({
  name: e.name, brand: e.brand, source: e.source, per100g: e.per100g, portions: [],
  defaultGrams: e.grams, foodId: e.foodId, ciqualCode: e.ciqualCode, portionOnly: e.portionOnly,
})

/** Identifiant stable d'un aliment, quelle que soit sa source. */
export function foodKey(d: { foodId?: number; ciqualCode?: string; name: string; source: FoodSource }): string {
  if (d.foodId) return `f${d.foodId}`
  if (d.ciqualCode) return `c${d.ciqualCode}`
  return `n${d.source}:${d.name}`
}
