import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import type { AiProvider, Goals, Profile, Settings, StockItem } from './types'

export const DEFAULT_GOALS: Goals = {
  kcalRest: 2100,
  kcalTraining: 2250,
  protein: 180,
  fat: 65,
  fiber: 30,
  waterMl: 3000,
  steps: 10000,
  targetWeightKg: 81,
}

export const DEFAULT_PROFILE: Profile = { heightCm: 190, age: 28, sex: 'homme' }

export const DEFAULT_SETTINGS: Settings = { id: 'app', goals: DEFAULT_GOALS, profile: DEFAULT_PROFILE }

/** Crée la ligne de réglages au premier lancement. */
export async function ensureSettings(): Promise<void> {
  const existing = await db.settings.get('app')
  if (!existing) await db.settings.put(DEFAULT_SETTINGS)
}

/** Réglages en direct : le composant se met à jour dès qu'ils changent. */
export function useSettings(): Settings {
  const s = useLiveQuery(() => db.settings.get('app'), [])
  // Fusion avec les valeurs par défaut : un champ ajouté plus tard aura toujours une valeur.
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    goals: { ...DEFAULT_GOALS, ...s?.goals },
    profile: { ...DEFAULT_PROFILE, ...s?.profile },
  }
}

export async function updateGoals(patch: Partial<Goals>): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const s = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
    await db.settings.put({ ...s, goals: { ...DEFAULT_GOALS, ...s.goals, ...patch } })
  })
}

export async function updateProfile(patch: Partial<Profile>): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const s = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
    await db.settings.put({ ...s, profile: { ...DEFAULT_PROFILE, ...s.profile, ...patch } })
  })
}

/** Enregistre (ou efface, avec une chaîne vide) une clé API. Elle ne quitte jamais le téléphone. */
export async function setApiKey(provider: AiProvider, key: string): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const s = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
    // Espaces et caractères invisibles retirés (même règle que cleanApiKey dans lib/aiError.ts).
    const clean = key.replace(/[^\x21-\x7E]/g, '') || undefined
    await db.settings.put({ ...s, ...(provider === 'claude' ? { claudeApiKey: clean } : { geminiApiKey: clean }) })
  })
}

/** Choisit l'IA principale (l'autre sert de secours). */
export async function setAiPrimary(aiPrimary: AiProvider): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const s = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
    await db.settings.put({ ...s, aiPrimary })
  })
}

/** Enregistre « Mon stock » (liste réutilisée par « Que manger ? »). */
export async function setStock(items: StockItem[]): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const s = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
    await db.settings.put({ ...s, stock: { items, updatedAt: Date.now() } })
  })
}
