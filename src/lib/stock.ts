/**
 * « Mon stock » automatique : quantités ajoutées depuis une commande collée (Carrefour, Jow…),
 * déduites quand un aliment du stock est ajouté au journal, rendues si on supprime l'entrée.
 * Les produits épuisés ou ajoutés il y a plus de 10 jours sont signalés.
 */
import { db } from '../db/db'
import { DEFAULT_SETTINGS } from '../db/settings'
import type { Entry, StockItem } from '../db/types'
import { fmt } from './format'
import { normalize } from './search'

export const OLD_DAYS = 10

/** Mots trop vagues pour rapprocher un aliment du journal d'un produit du stock. */
const VAGUE = new Set(['blanc', 'nature', 'frais', 'fraiche', 'bio', 'maison', 'entier', 'entiere', 'demi', 'ecreme', 'allege', 'light', 'cuit', 'cru', 'surgele', 'paquet', 'sachet', 'boite', 'filet', 'tranche', 'sans', 'avec', 'sauce', 'pour', 'plat'])
const tokens = (s: string) => normalize(s).split(/[^a-z0-9œæ]+/).filter((t) => t.length >= 3 && !VAGUE.has(t))
/** « tomates » ≈ « tomate », « poulets » ≈ « poulet ». */
const same = (a: string, b: string) =>
  a === b || a === `${b}s` || b === `${a}s` || a === `${b}x` || b === `${a}x` ||
  (a.length >= 5 && b.length >= 5 && a.startsWith(b.slice(0, 5)) && b.startsWith(a.slice(0, 5)))

/**
 * Poids cuit → poids cru du stock : féculents ×2,5 à la cuisson, viandes et poissons −25 %.
 */
function rawGrams(entryName: string, stockName: string, grams: number): number {
  const st = normalize(stockName)
  // Seulement si l'aliment noté est cuit et que le stock est cru (cas habituel).
  if (!/\bcuit/.test(normalize(entryName)) || /\bcuit/.test(st)) return grams
  if (/riz|pate|semoule|quinoa|lentille|boulgour|pois chiche|haricot sec/.test(st)) return grams / 2.5
  if (/poulet|dinde|boeuf|porc|veau|steak|saumon|cabillaud|poisson|viande/.test(st)) return grams / 0.75
  return grams
}

/** Produit du stock qui correspond le mieux à un nom d'aliment (ou -1). */
export function matchStock(items: StockItem[], name: string): number {
  const t = tokens(name)
  let best = -1
  let score = 0
  items.forEach((it, i) => {
    const st = tokens(it.name)
    if (!st.length) return
    const n = st.filter((x) => t.some((y) => same(x, y))).length
    // Il faut au moins le mot principal ; on préfère le produit dont le plus de mots correspondent.
    const sc = n / st.length
    if (n > 0 && sc >= 0.5 && sc > score) { score = sc; best = i }
  })
  return best
}

export const isEmpty = (it: StockItem) => (it.grams !== undefined && it.grams <= 0) || (it.count !== undefined && it.count <= 0)
export const isOld = (it: StockItem, now = Date.now()) => !!it.addedAt && now - it.addedAt > OLD_DAYS * 86400000

/** Quantité affichée : ce qui reste si on le suit, sinon la quantité libre. */
export function stockQty(it: StockItem): string | undefined {
  if (it.count !== undefined) return `${fmt(Math.max(0, it.count))}`
  if (it.grams !== undefined) {
    const g = Math.max(0, it.grams)
    return g >= 1000 ? `${String(Math.round(g / 100) / 10).replace('.', ',')} kg` : `${fmt(g)} g`
  }
  return it.qty
}

/** Ajoute des produits au stock sans doublon ; les quantités d'un même produit s'additionnent. */
export function mergeStock(stock: StockItem[], extra: StockItem[], now = Date.now()): StockItem[] {
  const out = [...stock]
  const index = new Map(out.map((s, i) => [normalize(s.name), i]))
  for (const e of extra) {
    const k = normalize(e.name)
    if (!k) continue
    const i = index.get(k)
    if (i === undefined) { index.set(k, out.length); out.push({ ...e, addedAt: e.addedAt ?? now }); continue }
    const cur = out[i]
    out[i] = {
      ...cur,
      qty: e.qty ?? cur.qty,
      grams: e.grams !== undefined ? Math.max(0, cur.grams ?? 0) + e.grams : cur.grams,
      count: e.count !== undefined ? Math.max(0, cur.count ?? 0) + e.count : cur.count,
      addedAt: e.grams !== undefined || e.count !== undefined || e.qty ? now : cur.addedAt,
    }
  }
  return out
}

async function writeStock(fn: (items: StockItem[]) => StockItem[] | null): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const s = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
    const items = fn(s.stock?.items ?? [])
    if (items) await db.settings.put({ ...s, stock: { items, updatedAt: Date.now() } })
  })
}

/** Déduit du stock l'aliment ajouté au journal (si on suit sa quantité). Renvoie ce qui a été pris. */
export async function takeFromStock(e: Pick<Entry, 'name' | 'grams' | 'unit' | 'portionOnly' | 'alcohol'>): Promise<Entry['stockTaken']> {
  if (e.alcohol) return undefined
  let taken: Entry['stockTaken']
  await writeStock((items) => {
    const i = matchStock(items, e.name)
    if (i < 0) return null
    const it = items[i]
    if (it.count !== undefined) {
      // En unités : « 2 œufs » = 2 ; sinon 1 unité par ajout.
      const n = e.unit && !e.portionOnly ? Math.max(0.5, Math.round((e.grams / e.unit.grams) * 2) / 2) : 1
      taken = { name: it.name, count: n }
      return items.map((x, j) => (j === i ? { ...x, count: (x.count ?? 0) - n } : x))
    }
    if (it.grams !== undefined && !e.portionOnly) {
      const g = Math.round(rawGrams(e.name, it.name, e.grams))
      taken = { name: it.name, grams: g }
      return items.map((x, j) => (j === i ? { ...x, grams: (x.grams ?? 0) - g } : x))
    }
    return null
  })
  return taken
}

/** Rend au stock ce qu'avaient pris des entrées supprimées. */
export async function giveBackToStock(entries: Entry[], sign = 1): Promise<void> {
  const back = entries.map((e) => e.stockTaken).filter((x): x is NonNullable<Entry['stockTaken']> => !!x)
  if (!back.length) return
  await writeStock((items) => items.map((it) => {
    const mine = back.filter((b) => normalize(b.name) === normalize(it.name))
    if (!mine.length) return it
    return {
      ...it,
      grams: it.grams !== undefined ? it.grams + sign * mine.reduce((s, b) => s + (b.grams ?? 0), 0) : it.grams,
      count: it.count !== undefined ? it.count + sign * mine.reduce((s, b) => s + (b.count ?? 0), 0) : it.count,
    }
  }))
}
