/** « Brouillon » d'aliment : ce qu'il faut savoir pour l'ajouter au journal, quelle que soit sa source. */
import type { Entry, Food, FoodSource, Nutrients, Portion, Recipe, Usual } from '../db/types'
import type { CiqualFood } from './ciqual'

export interface FoodDraft {
  name: string
  brand?: string
  source: FoodSource
  per100g: Nutrients
  portions: Portion[]
  /** Quantité proposée par le produit (portion indiquée sur l'emballage). */
  defaultGrams?: number
  /** Dernière quantité que j'ai utilisée pour cet aliment (prioritaire). */
  lastUsed?: Usual
  foodId?: number
  ciqualCode?: string
  recipeId?: number
  portionOnly?: boolean
  imageUrl?: string
}

export const draftFromCiqual = (c: CiqualFood, grams?: number): FoodDraft => ({
  name: c.name, source: 'ciqual', per100g: c.per100g, portions: [], ciqualCode: c.code, defaultGrams: grams,
})

export const draftFromFood = (f: Food, grams?: number): FoodDraft => ({
  name: f.name, brand: f.brand, source: f.source, per100g: f.per100g, portions: f.portions,
  defaultGrams: grams ?? f.defaultGrams, foodId: f.id, ciqualCode: f.ciqualCode, imageUrl: f.imageUrl,
  portionOnly: f.portionOnly,
})

export const draftFromEntry = (e: Entry): FoodDraft => ({
  name: e.name, brand: e.brand, source: e.source, per100g: e.per100g, portions: [],
  lastUsed: { grams: e.grams, unit: e.unit }, foodId: e.foodId, ciqualCode: e.ciqualCode, recipeId: e.recipeId, portionOnly: e.portionOnly,
})

/**
 * Une recette s'ajoute en portions : même convention que l'ajout rapide sans poids
 * (1 portion = 100 g virtuels, et per100g = valeurs d'une portion).
 */
export const draftFromRecipe = (r: Recipe, grams?: number): FoodDraft => ({
  name: r.name, source: 'recipe', per100g: r.perServing, portions: [], portionOnly: true,
  recipeId: r.id, defaultGrams: grams ?? 100,
})

/** Identifiant stable d'un aliment, quelle que soit sa source. */
export function foodKey(d: { foodId?: number; ciqualCode?: string; recipeId?: number; name: string; source: FoodSource }): string {
  if (d.recipeId) return `r${d.recipeId}`
  if (d.foodId) return `f${d.foodId}`
  if (d.ciqualCode) return `c${d.ciqualCode}`
  return `n${d.source}:${d.name}`
}
