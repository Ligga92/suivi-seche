import type { MealSlot } from '../db/types'

export const MEAL_LABELS: Record<MealSlot, string> = {
  breakfast: 'Petit-déjeuner',
  lunch: 'Déjeuner',
  snack: 'Collation',
  dinner: 'Dîner',
  postWorkout: 'Après séance',
}

/** Moment de repas probable selon l'heure (modifiable ensuite par l'utilisateur). */
export function mealForHour(h: number): MealSlot {
  if (h < 10.5) return 'breakfast'
  if (h < 15) return 'lunch'
  if (h < 18.5) return 'snack'
  return 'dinner'
}
