/** Accès à la table CIQUAL embarquée (chargée à la demande, puis gardée en mémoire). */
import { useEffect, useState } from 'react'
import type { Nutrients } from '../db/types'
import { tokenize } from './search'

export interface CiqualFood {
  code: string
  name: string
  group: string
  per100g: Nutrients
  /** Mots normalisés du nom, pour la recherche. */
  words: string[]
}

type Raw = { version: string; groups: string[]; foods: Array<[string, string, number, number, number, number, number, ...(number | null)[]]> }

let loading: Promise<CiqualFood[]> | null = null
let loaded: CiqualFood[] | null = null
let byCode: Map<string, CiqualFood> | null = null
export let CIQUAL_VERSION = ''

const opt = (v: number | null | undefined) => (v === null || v === undefined ? undefined : v)

/** Charge la table (≈ 90 Ko compressés), une seule fois. Mise en cache hors ligne par le service worker. */
export function loadCiqual(): Promise<CiqualFood[]> {
  loading ??= import('../data/ciqual.json').then((m) => {
    const raw = m.default as unknown as Raw
    CIQUAL_VERSION = raw.version
    loaded = raw.foods.map(([code, name, g, kcal, protein, carbs, fat, fiber, sugars, salt, satFat]) => ({
      code,
      name,
      group: raw.groups[g],
      per100g: { kcal, protein, carbs, fat, fiber: opt(fiber), sugars: opt(sugars), salt: opt(salt), satFat: opt(satFat) },
      words: tokenize(name),
    }))
    byCode = new Map(loaded.map((f) => [f.code, f]))
    return loaded
  })
  return loading
}

export function useCiqual(): CiqualFood[] | null {
  const [data, setData] = useState(loaded)
  useEffect(() => {
    if (!data) void loadCiqual().then(setData)
  }, [data])
  return data
}

export async function getCiqual(code: string): Promise<CiqualFood | undefined> {
  await loadCiqual()
  return byCode!.get(code)
}
