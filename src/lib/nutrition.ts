/** Calculs nutritionnels partagés. */
import type { Goals, Nutrients } from '../db/types'

export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const

/** Glucides = les calories restantes une fois protéines et lipides comptés. */
export function carbsGoal(kcal: number, protein: number, fat: number): number {
  return Math.max(0, Math.round((kcal - protein * KCAL_PER_G.protein - fat * KCAL_PER_G.fat) / KCAL_PER_G.carbs))
}

/** Calories déduites des macros (utile quand l'étiquette n'indique pas les kcal). */
export const kcalFromMacros = (p: number, c: number, f: number) =>
  Math.round(p * KCAL_PER_G.protein + c * KCAL_PER_G.carbs + f * KCAL_PER_G.fat)

const KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugars', 'salt', 'satFat'] as const

/** Valeurs pour une quantité donnée, à partir des valeurs pour 100 g. */
export function scale(per100g: Nutrients, grams: number): Nutrients {
  const f = grams / 100
  const out = {} as Nutrients
  for (const k of KEYS) {
    const v = per100g[k]
    if (v !== undefined) out[k] = Math.round(v * f * 10) / 10
  }
  return out
}

/** Somme d'une liste de valeurs (une valeur absente compte pour 0). */
export function sumNutrients(list: Nutrients[]): Required<Nutrients> {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugars: 0, salt: 0, satFat: 0 }
  for (const n of list) for (const k of KEYS) t[k] += n[k] ?? 0
  return t
}

export interface DayTargets {
  kcal: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  /** Repères de santé publique (pas des objectifs réglables). */
  sugars: number
  salt: number
  satFat: number
}

/** Plancher : jamais moins de 1 800 kcal par jour, même après un lissage de la semaine. */
export const MIN_DAY_KCAL = 1800

/** Objectif kcal de base d'un jour (sans lissage). */
export const baseKcal = (goals: Goals, training: boolean) => (training ? goals.kcalTraining : goals.kcalRest)

/**
 * Objectifs d'un jour, selon qu'il s'agit d'un jour de séance ou de repos,
 * avec l'éventuel ajustement de la semaine (jamais sous 1 800 kcal).
 */
export function dayTargets(goals: Goals, training: boolean, kcalAdjust = 0): DayTargets {
  const base = baseKcal(goals, training)
  const kcal = kcalAdjust ? Math.max(Math.min(base, MIN_DAY_KCAL), base + kcalAdjust) : base
  return {
    kcal,
    protein: goals.protein,
    fat: goals.fat,
    carbs: carbsGoal(kcal, goals.protein, goals.fat),
    fiber: goals.fiber,
    sugars: 50, // OMS : moins de 10 % des calories en sucres ajoutés ≈ 50 g
    salt: 5, // OMS : moins de 5 g de sel par jour
    satFat: Math.round((kcal * 0.1) / 9), // ANSES : graisses saturées < 10 % des calories
  }
}
