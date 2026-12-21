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
  /** « Mon stock » pour « Que manger ? ». */
  stock?: { items: StockItem[]; updatedAt: number }
  /** Proposition de lissage ignorée (semaine et surplus à ce moment-là). */
  budgetIgnored?: { week: DayKey; net: number }
  /** Dernier import Apple Santé (pas et sommeil). */
  healthImportedAt?: number
  /** Checklist du jour personnalisée (sinon celle par défaut). */
  checklist?: ChecklistItem[]
  /** Rappel photos et mensurations repoussé jusqu'à cette date. */
  photoReminderSnooze?: DayKey
  /** Repas habituels désactivés (clés de routine). */
  routinesOff?: string[]
  /** Repas habituels ignorés pour la journée. */
  routineSkip?: { date: DayKey; keys: string[] }
  /** Ajustement mensuel automatique des calories (dernier contrôle et dernier changement). */
  autoAdjust?: {
    checkedOn: DayKey
    last?: {
      date: DayKey
      kgPerWeek: number
      tdee: number
      before: { kcalRest: number; kcalTraining: number }
      after: { kcalRest: number; kcalTraining: number }
      seen?: boolean
      undone?: boolean
    }
  }
  lastBackupAt?: number
}

/**
 * Unité naturelle d'un aliment : « tasse » (150 ml), « œuf » (60 g), « pot » (125 g)…
 * `grams` est le poids d'une unité (les ml sont comptés comme des g).
 */
export interface Portion {
  /** Nom au singulier, sans le « 1 » : « tasse », « œuf », « c. à soupe ». */
  label: string
  grams: number
  /** Pluriel (« œufs ») ; à défaut, le singulier est gardé. */
  plural?: string
  /** Liquide : afficher en ml. */
  ml?: boolean
}

/** Quantité habituellement prise d'un aliment, avec l'unité choisie. */
export interface Usual {
  grams: number
  unit?: Portion
}

/** Portions types estimées par l'IA pour un aliment CIQUAL (cache local). */
export interface PortionCacheRow {
  code: string
  portions: Portion[]
  createdAt: number
}

/** Un aliment de « Mon stock » (frigo, placards, courses). */
export interface StockItem {
  name: string
  /** Quantité libre : « 500 g », « 6 », « 1 paquet ». */
  qty?: string
  /** Quantité restante en g (ou ml), si connue : déduite à chaque ajout au journal. */
  grams?: number
  /** Nombre d'unités restantes (œufs, pots…), si connu. */
  count?: number
  /** Date d'ajout au stock (signalé au-delà de 10 jours). */
  addedAt?: number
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
  /** Valeurs d'un plat entier sans poids connu : per100g = valeurs pour 1 portion (voir Entry.portionOnly). */
  portionOnly?: boolean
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
  /** Unité dans laquelle la quantité a été choisie (« 2 œufs »). `grams` reste la référence. */
  unit?: Portion
  /** Valeurs pour 100 g au moment de l'ajout (permet de recalculer si on change la quantité). */
  per100g: Nutrients
  /** Valeurs totales pour la quantité. */
  totals: Nutrients
  /** Boisson alcoolisée (compte des verres dans Tendances). */
  alcohol?: boolean
  /** Quantité déduite de « Mon stock » à l'ajout (rendue si on supprime l'entrée). */
  stockTaken?: { name: string; grams?: number; count?: number }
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
  unit?: Portion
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
  /** Ajustement de l'objectif kcal du jour (négatif), pour lisser un surplus sur la semaine. */
  kcalAdjust?: number
  /** Éléments de la checklist cochés à la main ce jour-là (ids). */
  checks?: string[]
}

/** Écart planifié (soirée, resto, anniversaire) : objectif +kcal le jour J, un peu moins les jours d'avant. */
export interface PlannedTreat {
  id?: number
  date: DayKey
  label: string
  kcal: number
  /** Jour où l'écart a été annoncé : les jours d'avant celui-ci ne sont pas réduits. */
  createdOn: DayKey
}

/** Élément de la checklist du jour. `auto` : coché tout seul quand l'objectif est atteint. */
export interface ChecklistItem {
  id: string
  label: string
  auto?: 'water' | 'steps' | 'weight'
}

/** Un repas du planning de la semaine (recette, ou collation protéinée ajoutée par l'app). */
export interface PlanMeal {
  id?: number
  date: DayKey
  meal: MealSlot
  recipeId?: number
  name: string
  /** Nombre de portions (recette) ; 1 pour une collation. */
  servings: number
  /** Valeurs d'une portion. */
  per: Nutrients
  /** Contenu d'une collation (aliments). */
  items?: SavedMealItem[]
  /** Déjà ajouté au journal. */
  addedAt?: number
}

/** Chiffres d'un bilan de semaine (lundi → dimanche). */
export interface ReviewStats {
  weightAvg?: number
  weightPrevAvg?: number
  kcalAvg?: number
  proteinAvg?: number
  kcalTargetAvg: number
  proteinTarget: number
  logged: number
  onTarget: number
  sessions: number
  stepsAvg?: number
}

/** Bilan d'une semaine, créé au début de la semaine suivante. */
export interface WeekReview {
  /** Lundi de la semaine résumée. */
  week: DayKey
  stats: ReviewStats
  /** Les 3 phrases de l'IA. */
  ai?: { worked: string; stuck: string; action: string }
  /** Nouveaux objectifs proposés d'après la dépense réelle (TDEE adaptatif). */
  suggestion?: { kcalRest: number; kcalTraining: number; tdee: number }
  createdAt: number
  /** Carte fermée dans le Journal. */
  dismissed?: boolean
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
