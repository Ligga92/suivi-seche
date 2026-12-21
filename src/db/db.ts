import Dexie, { type EntityTable } from 'dexie'
import type {
  ChatMessage, Day, Entry, Food, Measurement, PlanMeal, PlannedTreat, PortionCacheRow, ProgressPhoto, Recipe, SavedMeal, Settings, WeekReview, Weight,
} from './types'

/**
 * Base de données locale. Tout reste sur le téléphone.
 * La chaîne de chaque table liste la clé primaire puis les champs indexés (recherche/tri).
 */
export const db = new Dexie('suivi-seche') as Dexie & {
  settings: EntityTable<Settings, 'id'>
  foods: EntityTable<Food, 'id'>
  entries: EntityTable<Entry, 'id'>
  meals: EntityTable<SavedMeal, 'id'>
  recipes: EntityTable<Recipe, 'id'>
  days: EntityTable<Day, 'date'>
  weights: EntityTable<Weight, 'id'>
  measurements: EntityTable<Measurement, 'id'>
  photos: EntityTable<ProgressPhoto, 'id'>
  chat: EntityTable<ChatMessage, 'id'>
  portionCache: EntityTable<PortionCacheRow, 'code'>
  reviews: EntityTable<WeekReview, 'week'>
  plan: EntityTable<PlanMeal, 'id'>
  treats: EntityTable<PlannedTreat, 'id'>
}

db.version(1).stores({
  settings: 'id',
  foods: '++id, name, barcode, ciqualCode, source, favorite, useCount, lastUsedAt',
  entries: '++id, date, [date+meal], foodId, createdAt',
  meals: '++id, name',
  recipes: '++id, name',
  days: 'date',
  weights: '++id, &date',
  measurements: '++id, date',
  photos: '++id, date, pose',
  chat: '++id, createdAt',
})

// v2 : portions types estimées par l'IA pour les aliments CIQUAL (simple cache, non sauvegardé).
db.version(2).stores({ portionCache: 'code' })

// v3 : bilans de la semaine.
db.version(3).stores({ reviews: 'week' })

// v4 : planning des repas de la semaine.
db.version(4).stores({ plan: '++id, date' })

// v5 : écarts planifiés.
db.version(5).stores({ treats: '++id, date' })

/**
 * Demande au navigateur de ne pas effacer nos données en cas de manque de place.
 * Sur iPhone, c'est accordé aux apps installées sur l'écran d'accueil.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}
