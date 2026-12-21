/** Repas enregistrés et recettes. */
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { addEntry } from './journal'
import type { DayKey, Entry, MealSlot, Recipe, SavedMeal, SavedMealItem } from './types'
import { scale, sumNutrients } from '../lib/nutrition'

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'fr')

export function useSavedMeals(): SavedMeal[] | undefined {
  return useLiveQuery(async () => (await db.meals.toArray()).sort(byName), [])
}

export function useRecipes(): Recipe[] | undefined {
  return useLiveQuery(async () => (await db.recipes.toArray()).sort(byName), [])
}

/** Totaux d'une liste d'aliments. */
export const itemsTotals = (items: SavedMealItem[]) => sumNutrients(items.map((i) => scale(i.per100g, i.grams)))

/** Les entrées d'une section du journal → aliments d'un repas enregistré (valeurs figées recopiées). */
export const itemsFromEntries = (entries: Entry[]): SavedMealItem[] =>
  entries.map((e) => ({
    name: e.name, brand: e.brand, source: e.source, foodId: e.foodId, ciqualCode: e.ciqualCode,
    recipeId: e.recipeId, grams: e.grams, portionOnly: e.portionOnly, unit: e.unit, per100g: e.per100g,
  }))

export async function saveMeal(m: { id?: number; name: string; items: SavedMealItem[] }): Promise<SavedMeal> {
  if (m.id) {
    await db.meals.update(m.id, { name: m.name, items: m.items })
    return (await db.meals.get(m.id))!
  }
  const meal: SavedMeal = { name: m.name, items: m.items, createdAt: Date.now() }
  meal.id = (await db.meals.add(meal)) as number
  return meal
}

export const deleteMeal = (id: number) => db.meals.delete(id)

/** Ajoute des aliments au journal, à chaque date choisie. Renvoie les identifiants créés (pour annuler). */
export async function addItemsToJournal(items: SavedMealItem[], dates: DayKey[], meal: MealSlot): Promise<number[]> {
  const ids: number[] = []
  for (const date of dates) for (const i of items) ids.push(await addEntry({ ...i, date, meal }))
  return ids
}

/** Enregistre une recette : valeurs et poids d'une portion calculés à partir des ingrédients. */
export async function saveRecipe(r: { id?: number; name: string; ingredients: SavedMealItem[]; servings: number }): Promise<Recipe> {
  const servings = Math.max(0.5, r.servings)
  const t = itemsTotals(r.ingredients)
  const perServing = Object.fromEntries(
    Object.entries(t).map(([k, v]) => [k, Math.round((v / servings) * 10) / 10]),
  ) as unknown as Recipe['perServing']
  const totalGrams = r.ingredients.reduce((s, i) => s + (i.portionOnly ? 0 : i.grams), 0)
  const data = {
    name: r.name, ingredients: r.ingredients, servings, perServing,
    servingGrams: Math.round(totalGrams / servings),
  }
  if (r.id) {
    await db.recipes.update(r.id, data)
    return (await db.recipes.get(r.id))!
  }
  const recipe: Recipe = { ...data, createdAt: Date.now() }
  recipe.id = (await db.recipes.add(recipe)) as number
  return recipe
}

/** Les entrées déjà notées gardent leurs valeurs figées. */
export const deleteRecipe = (id: number) => db.recipes.delete(id)
