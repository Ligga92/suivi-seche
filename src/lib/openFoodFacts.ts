/**
 * Open Food Facts : produits emballés, par code-barres.
 * L'API autorise les appels depuis le navigateur (CORS « * »). Limite ≈ 15 requêtes/min :
 * on ne l'appelle que sur un scan ou une saisie de code, jamais pendant la frappe.
 */
import type { Food, Nutrients, Portion } from '../db/types'

const FIELDS = 'product_name,product_name_fr,brands,nutriments,serving_size,serving_quantity,image_front_small_url'

export type OffResult =
  | { kind: 'found'; food: Omit<Food, 'id'> }
  | { kind: 'notFound' }
  /** Produit connu mais sans valeurs nutritionnelles exploitables. */
  | { kind: 'noNutrition'; name?: string; brand?: string }

export class OffError extends Error {}

type OffNutriments = Record<string, number | string | undefined>

const n = (v: unknown): number | undefined => {
  const x = typeof v === 'string' ? Number(v.replace(',', '.')) : v
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : undefined
}

/** Valeurs pour 100 g à partir des « nutriments » Open Food Facts. */
function per100g(nu: OffNutriments): Nutrients | null {
  const protein = n(nu['proteins_100g'])
  const carbs = n(nu['carbohydrates_100g'])
  const fat = n(nu['fat_100g'])
  // kcal : directes, sinon converties depuis les kJ.
  let kcal = n(nu['energy-kcal_100g'])
  const kj = n(nu['energy-kj_100g']) ?? n(nu['energy_100g'])
  if (kcal === undefined && kj !== undefined) kcal = kj / 4.184
  if (kcal === undefined && protein !== undefined && carbs !== undefined && fat !== undefined) {
    kcal = protein * 4 + carbs * 4 + fat * 9
  }
  if (kcal === undefined) return null
  const r = (v: number | undefined) => (v === undefined ? undefined : Math.round(v * 100) / 100)
  return {
    kcal: Math.round(kcal * 10) / 10,
    protein: r(protein) ?? 0,
    carbs: r(carbs) ?? 0,
    fat: r(fat) ?? 0,
    fiber: r(n(nu['fiber_100g'])),
    sugars: r(n(nu['sugars_100g'])),
    salt: r(n(nu['salt_100g'])),
    satFat: r(n(nu['saturated-fat_100g'])),
  }
}

/**
 * Portion du produit à partir de « serving_size » : « 1 pot (125 g) » → unité « pot » de 125 g,
 * « 2 biscuits (25 g) » → « biscuit » de 12,5 g, « 30 g » → « portion » de 30 g.
 */
export function servingPortion(size: string, grams: number): Portion {
  const ml = /\bml\b|\bcl\b|\bl\b/i.test(size)
  const m = size.match(/^\s*(\d+(?:[.,]\d+)?)?\s*([a-zA-ZÀ-ÿœ.' -]+?)\s*\(/)
  const count = m?.[1] ? Number(m[1].replace(',', '.')) : 1
  const word = m?.[2]?.trim().toLowerCase()
  if (word && word.length >= 2 && !/^(portion|serving|g|ml)$/.test(word) && count > 0) {
    const label = count > 1 ? word.replace(/s$/, '') : word
    return { label, plural: label.endsWith('s') || label.endsWith('x') ? label : `${label}s`, grams: Math.round((grams / count) * 10) / 10, ml: ml || undefined }
  }
  return { label: 'portion', plural: 'portions', grams, ml: ml || undefined }
}

export async function fetchOpenFoodFacts(code: string): Promise<OffResult> {
  if (!navigator.onLine) throw new OffError('Pas de connexion internet : impossible d’interroger Open Food Facts.')
  let res: Response
  try {
    res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${FIELDS}`, {
      signal: AbortSignal.timeout(12000),
    })
  } catch {
    throw new OffError('Open Food Facts ne répond pas. Vérifie ta connexion et réessaie.')
  }
  if (res.status === 429) throw new OffError('Trop de recherches d’un coup : attends une minute avant de rescanner.')
  if (res.status === 404) return { kind: 'notFound' }
  if (!res.ok) throw new OffError(`Open Food Facts est indisponible (erreur ${res.status}). Réessaie plus tard.`)

  const json = await res.json()
  if (json.status !== 1 || !json.product) return { kind: 'notFound' }
  const p = json.product
  const name = String(p.product_name_fr || p.product_name || '').trim() || undefined
  const brand = String(p.brands || '').split(',')[0]?.trim() || undefined
  const values = per100g(p.nutriments ?? {})
  if (!values) return { kind: 'noNutrition', name, brand }

  const serving = n(p.serving_quantity)
  const portion = serving && serving > 0 ? servingPortion(String(p.serving_size ?? ''), Math.round(serving * 10) / 10) : undefined
  return {
    kind: 'found',
    food: {
      name: name ?? 'Produit sans nom',
      brand,
      barcode: code,
      source: 'off',
      per100g: values,
      portions: portion ? [portion] : [],
      defaultGrams: portion?.grams,
      imageUrl: p.image_front_small_url || undefined,
      favorite: 0,
      useCount: 0,
    },
  }
}
