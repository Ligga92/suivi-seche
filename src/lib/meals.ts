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

export const MEAL_ORDER: MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner', 'postWorkout']

/** Libellés courts pour les puces. */
export const MEAL_SHORT: Record<MealSlot, string> = {
  breakfast: 'Petit-déj',
  lunch: 'Déjeuner',
  snack: 'Collation',
  dinner: 'Dîner',
  postWorkout: 'Après séance',
}

/** « au Déjeuner », « à la Collation »… */
export const MEAL_TO: Record<MealSlot, string> = {
  breakfast: 'au Petit-déjeuner',
  lunch: 'au Déjeuner',
  snack: 'à la Collation',
  dinner: 'au Dîner',
  postWorkout: "à l'Après séance",
}

/** « le Déjeuner », « la Collation »… */
export const MEAL_THE: Record<MealSlot, string> = {
  breakfast: 'le Petit-déjeuner',
  lunch: 'le Déjeuner',
  snack: 'la Collation',
  dinner: 'le Dîner',
  postWorkout: "l'Après séance",
}
