/**
 * Planning de la semaine : répartit des recettes enregistrées sur les déjeuners et dîners,
 * ajuste les portions pour tenir l'objectif du jour, complète avec une collation protéinée,
 * et calcule la liste de courses (ingrédients regroupés et additionnés).
 * Calcul local : fonctionne hors connexion et donne toujours le même résultat.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { addEntry } from '../db/journal'
import { addItemsToJournal } from '../db/meals'
import type { DayKey, Goals, MealSlot, Nutrients, PlanMeal, Portion, Recipe, SavedMealItem, StockItem } from '../db/types'
import { addDays, todayKey } from './date'
import { fmt } from './format'
import { baseKcal, scale, sumNutrients } from './nutrition'
import { fmtQty, unitWord } from './portions'
import { normalize } from './search'

/** Part de l'objectif du jour pour chaque repas planifié (le reste : petit-déj et collation). */
const SHARE: Partial<Record<MealSlot, number>> = { lunch: 0.35, dinner: 0.35 }
/** Protéines attendues du petit-déjeuner et du reste de la journée (hors planning). */
const OTHER_PROTEIN = 0.25

/** Skyr nature (Ciqual) : la collation protéinée par défaut. */
const SKYR: SavedMealItem = {
  name: 'Skyr nature', source: 'ciqual', grams: 150,
  unit: { label: 'pot', plural: 'pots', grams: 150 },
  per100g: { kcal: 63, protein: 11, carbs: 3.9, fat: 0.2 },
}

const round05 = (n: number) => Math.round(n * 2) / 2

export const planTotals = (m: PlanMeal): Nutrients =>
  m.items ? sumNutrients(m.items.map((i) => scale(i.per100g, i.grams))) : scale(m.per, m.servings * 100)

/** Repas planifiés d'une semaine, en direct. */
export function usePlan(start: DayKey) {
  return useLiveQuery(() => db.plan.where('date').between(start, addDays(start, 6), true, true).sortBy('date'), [start])
}

/**
 * Crée le planning des jours restants de la semaine (à partir d'aujourd'hui) avec les recettes choisies,
 * en alternant pour ne pas manger la même chose deux repas de suite.
 */
export async function generatePlan(start: DayKey, recipes: Recipe[], goals: Goals): Promise<void> {
  if (!recipes.length) return
  const today = todayKey()
  const from = start > today ? start : today
  const end = addDays(start, 6)
  const days = new Map((await db.days.where('date').between(from, end, true, true).toArray()).map((d) => [d.date, d]))
  const out: PlanMeal[] = []
  let k = 0
  for (let date = from; date <= end; date = addDays(date, 1)) {
    const target = baseKcal(goals, days.get(date)?.training ?? false) + (days.get(date)?.kcalAdjust ?? 0)
    let protein = 0
    for (const meal of ['lunch', 'dinner'] as const) {
      const r = recipes[k++ % recipes.length]
      const budget = target * SHARE[meal]!
      // Portions pour coller à la part de l'objectif (entre 1 et 2, par demi-portion).
      const servings = r.perServing.kcal > 0 ? Math.min(2, Math.max(1, round05(budget / r.perServing.kcal))) : 1
      protein += r.perServing.protein * servings
      out.push({ date, meal, recipeId: r.id, name: r.name, servings, per: r.perServing })
    }
    // Protéines manquantes : une collation de skyr (1 ou 2 pots).
    const gap = goals.protein * (1 - OTHER_PROTEIN) - protein
    if (gap > 12) {
      const pots = gap > 25 ? 2 : 1
      const item = { ...SKYR, grams: SKYR.unit!.grams * pots }
      out.push({ date, meal: 'snack', name: pots > 1 ? '2 pots de skyr' : '1 pot de skyr', servings: 1, per: scale(item.per100g, item.grams), items: [item] })
    }
  }
  await db.transaction('rw', db.plan, async () => {
    await db.plan.where('date').between(from, end, true, true).delete()
    await db.plan.bulkAdd(out)
  })
}

/** Ajoute un repas planifié au journal (le jour prévu). */
export async function addPlannedToJournal(m: PlanMeal): Promise<void> {
  if (m.items) await addItemsToJournal(m.items, [m.date], m.meal)
  else await addEntry({ date: m.date, meal: m.meal, name: m.name, source: 'recipe', recipeId: m.recipeId, grams: m.servings * 100, per100g: m.per, portionOnly: true })
  await db.plan.update(m.id!, { addedAt: Date.now() })
}

/** Échange deux repas du planning (déplacer). */
export async function swapPlanned(a: PlanMeal, b: { date: DayKey; meal: MealSlot }): Promise<void> {
  await db.transaction('rw', db.plan, async () => {
    const other = await db.plan.where('date').equals(b.date).filter((x) => x.meal === b.meal).first()
    await db.plan.update(a.id!, { date: b.date, meal: b.meal })
    if (other) await db.plan.update(other.id!, { date: a.date, meal: a.meal })
  })
}

export async function replacePlanned(m: PlanMeal, r: Recipe): Promise<void> {
  await db.plan.update(m.id!, { recipeId: r.id, name: r.name, per: r.perServing, items: undefined, addedAt: undefined })
}

/* ---------- Liste de courses ---------- */

export interface ShoppingLine { name: string; grams: number; count?: number; unit?: Portion }

/** Ingrédients de tout le planning, regroupés par nom et additionnés (portions planifiées comprises). */
export async function shoppingList(meals: PlanMeal[]): Promise<ShoppingLine[]> {
  const recipes = new Map((await db.recipes.bulkGet([...new Set(meals.map((m) => m.recipeId).filter((x): x is number => !!x))])).filter(Boolean).map((r) => [r!.id!, r!]))
  const lines = new Map<string, ShoppingLine>()
  const add = (i: SavedMealItem, factor: number) => {
    if (i.portionOnly) return
    const key = normalize(i.name)
    const cur = lines.get(key) ?? { name: i.name, grams: 0 }
    cur.grams += i.grams * factor
    if (i.unit && (!cur.unit || cur.unit.label === i.unit.label)) {
      cur.unit = i.unit
      cur.count = (cur.count ?? 0) + (i.grams * factor) / i.unit.grams
    }
    lines.set(key, cur)
  }
  for (const m of meals) {
    if (m.items) m.items.forEach((i) => add(i, 1))
    else {
      const r = m.recipeId ? recipes.get(m.recipeId) : undefined
      if (r) r.ingredients.forEach((i) => add(i, m.servings / r.servings))
    }
  }
  return [...lines.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
}

export function shoppingText(lines: ShoppingLine[]): string {
  return lines.map((l) => {
    const q = l.unit && l.count ? `${fmtQty(Math.ceil(l.count * 2) / 2)} ${unitWord(l.unit, l.count)}` : `${fmt(Math.ceil(l.grams / 10) * 10)} ${l.unit?.ml ? 'ml' : 'g'}`
    return `- ${l.name} : ${q}`
  }).join('\n')
}

/* ---------- Achats protéinés ciblés ---------- */

/** Aliments riches en protéines, avec leur unité d'achat et les protéines par unité. */
const PROTEIN_BUYS = [
  { name: 'Skyr nature', unit: 'pot de 150 g', units: 'pots de 150 g', protein: 16.5 },
  { name: 'Blanc de poulet', unit: 'filet de 120 g', units: 'filets de 120 g', protein: 28 },
  { name: 'Œufs', unit: 'œuf', units: 'œufs', protein: 7.5 },
  { name: 'Thon au naturel', unit: 'boîte de 140 g', units: 'boîtes de 140 g', protein: 28 },
  { name: 'Whey', unit: 'dose de 30 g', units: 'doses de 30 g', protein: 24 },
]
/** Répartition du manque entre ces aliments. */
const SPLIT = [0.3, 0.3, 0.15, 0.15, 0.1]

/** Liste d'achats pour combler `gap` grammes de protéines (sur la semaine). */
export function proteinShopping(gap: number): string[] {
  if (gap <= 20) return []
  return PROTEIN_BUYS.map((b, i) => {
    const n = Math.ceil((gap * SPLIT[i]) / b.protein)
    return n > 0 ? `${b.name} : ${n} ${n > 1 ? b.units : b.unit}` : ''
  }).filter(Boolean)
}

/** Protéines planifiées vs objectif sur les jours planifiés (hors petit-déj et extras). */
export function planProteinGap(meals: PlanMeal[], goals: Goals): number {
  const dates = new Set(meals.map((m) => m.date))
  const planned = meals.reduce((s, m) => s + planTotals(m).protein, 0)
  return Math.round(goals.protein * (1 - OTHER_PROTEIN) * dates.size - planned)
}

/* ---------- Semaine Jow en un collage ---------- */

/** Adresses trouvées dans un texte collé (une ou plusieurs par ligne). */
export const extractUrls = (text: string) => [...new Set(text.match(/https?:\/\/[^\s<>"')]+/g) ?? [])]

/** Ingrédients du planning → produits à ajouter au stock (unités si on les compte, sinon poids). */
export function shoppingToStock(lines: ShoppingLine[]): StockItem[] {
  return lines.map((l) => (l.unit && l.count && !l.unit.ml
    ? { name: l.name, count: Math.ceil(l.count) }
    : { name: l.name, grams: Math.round(l.grams) }))
}
