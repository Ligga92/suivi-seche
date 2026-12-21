/** Types des données stockées sur le téléphone (IndexedDB via Dexie). */

/** Date d'un jour au format « AAAA-MM-JJ » (heure locale). */
export type DayKey = string

export type MealSlot = 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'postWorkout'

export type FoodSource = 'ciqual' | 'off' | 'ai' | 'recipe' | 'user'

/** Valeurs nutritionnelles (pour 100 g dans un aliment, ou totales dans une entrée). */
export interface Nutrients {
  kcal: number
  protein: number
  carbs: number
  fat: number
  fiber?: number
  sugars?: number
  salt?: number
  satFat?: number
}

export interface Goals {
  kcalRest: number
  kcalTraining: number
  protein: number
  fat: number
  fiber: number
  waterMl: number
  steps: number
  targetWeightKg: number
}

export interface Profile {
  heightCm: number
  age: number
  sex: 'homme' | 'femme'
}

export type AiProvider = 'claude' | 'gemini'

/** Ligne unique (id « app ») contenant tous les réglages. */
export interface Settings {
  id: 'app'
  goals: Goals
  profile: Profile
  geminiApiKey?: string
  claudeApiKey?: string
  /** IA utilisée en premier (l'autre sert de secours). Claude par défaut. */
  aiPrimary?: AiProvider
  lastBackupAt?: number
}

export interface Portion {
  label: string
  grams: number
}

export interface Food {
  id?: number
  name: string
  brand?: string
  barcode?: string
  source: FoodSource
  /** Pour les aliments CIQUAL ajoutés à « Mes aliments » ou utilisés. */
  ciqualCode?: string
  per100g: Nutrients
  portions: Portion[]
  defaultGrams?: number
  imageUrl?: string
  favorite: 0 | 1
  useCount: number
  lastUsedAt?: number
}

/** Une ligne du journal. Valeurs figées au moment de l'ajout. */
export interface Entry {
  id?: number
  date: DayKey
  meal: MealSlot
  name: string
  brand?: string
  source: FoodSource
  foodId?: number
  ciqualCode?: string
  recipeId?: number
  grams: number
  /**
   * Ajout rapide sans poids : la quantité se compte en portions.
   * Convention : 1 portion = 100 « g » virtuels, et per100g = valeurs d'une portion.
   */
  portionOnly?: boolean
  /** Valeurs pour 100 g au moment de l'ajout (permet de recalculer si on change la quantité). */
  per100g: Nutrients
  /** Valeurs totales pour la quantité. */
  totals: Nutrients
  createdAt: number
}

export interface SavedMealItem {
  name: string
  brand?: string
  source: FoodSource
  foodId?: number
  ciqualCode?: string
  recipeId?: number
  grams: number
  /** Même convention que dans Entry (1 portion = 100 g virtuels). */
  portionOnly?: boolean
  per100g: Nutrients
}

export interface SavedMeal {
  id?: number
  name: string
  items: SavedMealItem[]
  createdAt: number
}

export interface Recipe {
  id?: number
  name: string
  ingredients: SavedMealItem[]
  servings: number
  /** Valeurs pour une portion. */
  perServing: Nutrients
  /** Poids d'une portion (somme des ingrédients ÷ portions). */
  servingGrams: number
  createdAt: number
}

export interface Day {
  date: DayKey
  training: boolean
  steps?: number
  waterMl: number
  sleepHours?: number
}

export interface Weight {
  id?: number
  date: DayKey
  kg: number
}

export interface Measurement {
  id?: number
  date: DayKey
  waistCm?: number
  hipsCm?: number
  chestCm?: number
  armCm?: number
  thighCm?: number
}

export type PhotoPose = 'face' | 'profil' | 'dos'

export interface ProgressPhoto {
  id?: number
  date: DayKey
  pose: PhotoPose
  blob: Blob
  createdAt: number
}

export interface ChatMessage {
  id?: number
  role: 'user' | 'model'
  text: string
  createdAt: number
}
