/** Calculs nutritionnels partagés. */

export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const

/** Glucides = les calories restantes une fois protéines et lipides comptés. */
export function carbsGoal(kcal: number, protein: number, fat: number): number {
  return Math.max(0, Math.round((kcal - protein * KCAL_PER_G.protein - fat * KCAL_PER_G.fat) / KCAL_PER_G.carbs))
}
