/**
 * Portions intelligentes : chaque aliment est proposé dans une unité naturelle
 * (« 1 tasse (150 ml) », « 1 œuf (60 g) »…) plutôt qu'en 100 g.
 *
 * Portion proposée, par ordre de priorité :
 * 1. la dernière quantité utilisée pour cet aliment (avec son unité) ;
 * 2. la portion indiquée par le produit (Open Food Facts, étiquette) ;
 * 3. la portion type estimée par l'IA (aliments CIQUAL, en cache sur le téléphone) ;
 * 4. une portion type connue d'avance (règles ci-dessous, hors connexion) ;
 * 5. 100 g, en dernier recours.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { Portion, Usual } from '../db/types'
import { fmt, fmt1 } from './format'
import type { FoodDraft } from './foodDraft'
import { normalize } from './search'

/* ---------- Affichage ---------- */

/** 0,5 → « ½ », 1,5 → « 1 ½ », 2 → « 2 », 0,3 → « 0,3 ». */
export function fmtQty(n: number): string {
  const whole = Math.floor(n)
  if (Math.abs(n - whole - 0.5) < 0.001) return whole ? `${whole} ½` : '½'
  return fmt1(n)
}

export const unitWord = (u: Portion, n: number) => (n > 1 ? u.plural || u.label : u.label)

/** « 2 œufs », « ½ banane ». */
export const unitQty = (u: Portion, n: number) => `${fmtQty(n)} ${unitWord(u, n)}`

/** « 150 ml » ou « 60 g ». */
export const weightText = (grams: number, ml?: boolean) => `${fmt(grams)} ${ml ? 'ml' : 'g'}`

/** Puce d'unité : « 1 tasse (150 ml) ». */
export const unitChip = (u: Portion) => `1 ${u.label} (${weightText(u.grams, u.ml)})`

/** Quantité lisible d'une entrée : « 2 œufs · 120 g », « 150 g », « 1,5 portion ». */
export function quantityText(e: { grams: number; portionOnly?: boolean; unit?: Portion }): string {
  if (e.portionOnly) {
    const n = e.grams / 100
    return `${fmtQty(n)} portion${n > 1 ? 's' : ''}`
  }
  if (e.unit && e.unit.grams > 0) return `${unitQty(e.unit, e.grams / e.unit.grams)} · ${weightText(e.grams, e.unit.ml)}`
  return `${fmt(e.grams)} g`
}

/* ---------- Portions types connues d'avance ---------- */

const P = (label: string, grams: number, plural?: string, ml?: boolean): Portion => ({ label, grams, plural, ml })
const CS = (g: number) => P('c. à soupe', g, 'c. à soupe')
const CC = (g: number) => P('c. à café', g, 'c. à café')

/** Règles sur le nom normalisé (sans accents, minuscules) ; la première qui correspond gagne. */
const RULES: Array<[RegExp, Portion[], RegExp?]> = [
  [/chewing|gomme a macher/, [P('dragée', 1.5, 'dragées')]],
  [/^cafe.*(poudre|soluble|grain|moulu)/, [CC(2)]],
  [/expresso|espresso|ristretto/, [P('expresso', 40, 'expressos', true)]],
  [/^cafe/, [P('tasse', 150, 'tasses', true), P('expresso', 40, 'expressos', true)]],
  [/^(the|tisane|infusion)\b/, [P('tasse', 250, 'tasses', true)]],
  [/blanc d oeuf/, [P('blanc', 33, 'blancs')]],
  [/jaune d oeuf/, [P('jaune', 18, 'jaunes')]],
  [/^oeuf/, [P('œuf', 60, 'œufs')]],
  [/whey|proteine.*poudre|poudre.*proteine|isolat/, [P('dose', 30, 'doses')]],
  [/^huile/, [CS(10), CC(4)]],
  [/^beurre/, [P('noisette', 10, 'noisettes'), CS(15)]],
  [/^sucre/, [CC(5), P('morceau', 5, 'morceaux')]],
  [/^(miel|confiture|pate a tartiner|sirop)/, [CC(8), CS(20)]],
  [/^(sauce|ketchup|mayonnaise|moutarde|vinaigrette|pesto)/, [CS(15)]],
  [/^creme (fraiche|legere|epaisse|liquide)/, [CS(15)]],
  [/^banane/, [P('banane', 120, 'bananes')]],
  [/^pomme de terre/, [P('pomme de terre', 150, 'pommes de terre')]],
  [/^pomme/, [P('pomme', 150, 'pommes')], /compote|jus/],
  [/^poire/, [P('poire', 160, 'poires')]],
  [/^orange/, [P('orange', 150, 'oranges')], /jus/],
  [/^kiwi/, [P('kiwi', 75, 'kiwis')]],
  [/^(clementine|mandarine)/, [P('clémentine', 70, 'clémentines')]],
  [/^(peche|nectarine)/, [P('pêche', 150, 'pêches')]],
  [/^abricot/, [P('abricot', 45, 'abricots')], /sec/],
  [/^avocat/, [P('avocat', 150, 'avocats'), P('demi-avocat', 75, 'demi-avocats')]],
  [/^tomate/, [P('tomate', 120, 'tomates')], /sauce|concentre|coulis|seche/],
  [/^carotte/, [P('carotte', 100, 'carottes')]],
  [/^courgette/, [P('courgette', 250, 'courgettes')]],
  [/^(salade|laitue|mache|roquette|mesclun)/, [P('bol', 50, 'bols')]],
  [/^skyr/, [P('pot', 150, 'pots')]],
  [/^(yaourt|yogourt|fromage frais|dessert lacte|creme dessert|liegeois)/, [P('pot', 125, 'pots')]],
  [/^petit suisse/, [P('pot', 60, 'pots')]],
  [/^fromage blanc/, [P('portion', 100, 'portions')]],
  [/^compote/, [P('pot', 100, 'pots')]],
  [/^(jambon cru|jambon sec|bacon|coppa|bresaola|lard)/, [P('tranche', 15, 'tranches')]],
  [/^jambon/, [P('tranche', 40, 'tranches')]],
  [/^(blanc de (dinde|poulet)|filet de (dinde|poulet) (en )?tranche)/, [P('tranche', 30, 'tranches')]],
  [/^pain de mie/, [P('tranche', 25, 'tranches')]],
  [/^(pain|baguette)/, [P('tranche', 35, 'tranches'), P('baguette', 250, 'baguettes')], /epice|chocolat|raisin|lait/],
  [/^pain au chocolat/, [P('pain au chocolat', 60, 'pains au chocolat')]],
  [/^croissant/, [P('croissant', 50, 'croissants')]],
  [/^brioche/, [P('tranche', 30, 'tranches')]],
  [/^(biscotte)/, [P('biscotte', 9, 'biscottes')]],
  [/^galette de (riz|mais)/, [P('galette', 9, 'galettes')]],
  [/^(biscuit|cookie|petit beurre|sable|gateau sec)/, [P('biscuit', 10, 'biscuits')]],
  [/^chocolat/, [P('carré', 5, 'carrés')], /boisson|chaud|poudre|lait$/],
  [/^(amande|noix|noisette|cacahuete|arachide|pistache|cajou)/, [P('poignée', 30, 'poignées')], /lait|huile|puree|beurre/],
  [/^(cereales|muesli|flocon|granola)/, [P('bol', 40, 'bols')]],
  [/^lait/, [P('verre', 200, 'verres', true), P('bol', 250, 'bols', true)], /poudre|concentre|coco/],
  [/^(boisson (vegetale|au soja|a l avoine|a l amande))/, [P('verre', 200, 'verres', true)]],
  [/^jus/, [P('verre', 200, 'verres', true)]],
  [/^biere/, [P('canette', 330, 'canettes', true), P('demi', 250, 'demis', true)]],
  [/^vin/, [P('verre', 125, 'verres', true)]],
  [/^(boisson|soda|cola|limonade|eau aromatisee)/, [P('canette', 330, 'canettes', true)]],
  [/^(soupe|veloute|potage|bouillon)/, [P('bol', 250, 'bols', true)]],
  [/(pates|spaghetti|tagliatelle|macaroni|penne|coquillette|riz|semoule|quinoa|boulgour|ble|lentille|pois chiche|haricot).*cuit/, [P('assiette', 200, 'assiettes')]],
  [/(pates|spaghetti|tagliatelle|macaroni|penne|coquillette|riz|semoule|quinoa|boulgour|lentille).*(cru|sec)/, [P('portion', 80, 'portions')]],
  [/^(emmental|comte|camembert|brie|chevre|parmesan|cheddar|roquefort|raclette|feta|gouda|beaufort|reblochon|fromage)/, [P('portion', 30, 'portions')]],
  [/^mozzarella/, [P('boule', 125, 'boules'), P('portion', 30, 'portions')]],
  [/^steak hache/, [P('steak', 100, 'steaks')]],
  [/^(boeuf.*steak|steak|entrecote|bavette)/, [P('steak', 150, 'steaks')]],
  [/^(poulet|dinde).*(filet|escalope|blanc)/, [P('filet', 120, 'filets')]],
  [/^saumon/, [P('pavé', 125, 'pavés')], /fume/],
  [/^saumon fume/, [P('tranche', 25, 'tranches')]],
  [/^thon.*(conserve|naturel|huile|appertise)/, [P('boîte égouttée', 112, 'boîtes égouttées')]],
  [/^(cabillaud|colin|merlu|lieu|dos de|filet de poisson|poisson)/, [P('filet', 120, 'filets')]],
  [/^pizza/, [P('part', 125, 'parts')]],
  [/^(glace|creme glacee|sorbet)/, [P('boule', 50, 'boules')]],
]

/** Portions types connues d'avance pour ce nom (liste vide si rien de connu). */
export function guessPortions(name: string): Portion[] {
  const n = normalize(name)
  for (const [re, portions, not] of RULES) if (re.test(n) && !(not && not.test(n))) return portions
  return []
}

/* ---------- Choix de la portion ---------- */

export type UsualFrom = 'recent' | 'product' | 'ai' | 'guess' | 'default'

/** Portion proposée pour un aliment, selon l'ordre de priorité décrit en tête de fichier. */
export function usualPortion(d: FoodDraft, cached?: Portion[]): Usual & { from: UsualFrom } {
  if (d.lastUsed) return { ...d.lastUsed, from: 'recent' }
  if (d.portionOnly) return { grams: d.defaultGrams ?? 100, from: 'product' }
  if (d.source !== 'ciqual' && d.portions.length) {
    const p = d.portions.find((x) => x.grams === d.defaultGrams) ?? d.portions[0]
    return { grams: p.grams, unit: p, from: 'product' }
  }
  if (d.defaultGrams) return { grams: d.defaultGrams, from: 'product' }
  if (cached?.length) return { grams: cached[0].grams, unit: cached[0], from: 'ai' }
  const g = guessPortions(d.name)[0]
  if (g) return { grams: g.grams, unit: g, from: 'guess' }
  return { grams: 100, from: 'default' }
}

/** Toutes les unités proposées pour un aliment (sans doublon). */
export function portionsFor(d: FoodDraft, cached?: Portion[]): Portion[] {
  const list = [...d.portions, ...(cached ?? [])]
  if (!list.length) list.push(...guessPortions(d.name))
  if (d.lastUsed?.unit) list.unshift(d.lastUsed.unit)
  const seen = new Set<string>()
  return list.filter((p) => p.grams > 0 && !seen.has(p.label + p.grams) && !!seen.add(p.label + p.grams))
}

/* ---------- Cache des portions estimées par l'IA (aliments CIQUAL) ---------- */

/** Toutes les portions en cache, en direct (code CIQUAL → unités). */
export function usePortionCache(): Map<string, Portion[]> | undefined {
  return useLiveQuery(async () => new Map((await db.portionCache.toArray()).map((r) => [r.code, r.portions])), [])
}

interface Candidate { code: string; name: string }

/** Autres aliments CIQUAL visibles à l'écran : estimés dans le même appel (« en lot »). */
let candidates: Candidate[] = []
export const setPortionCandidates = (list: Candidate[]) => { candidates = list }

const inflight = new Map<string, Promise<void>>()

/**
 * Fait estimer par l'IA les portions des aliments CIQUAL qui n'en ont pas encore,
 * avec les autres aliments visibles dans le même appel. Silencieux en cas d'échec
 * (pas de clé, hors connexion, quota) : on se rabat alors sur les portions connues ou 100 g.
 */
export async function ensurePortions(foods: Candidate[]): Promise<void> {
  const settings = await db.settings.get('app')
  if (!settings?.claudeApiKey && !settings?.geminiApiKey) return
  if (!navigator.onLine) return
  const all = [...foods, ...candidates]
  const done = new Set((await db.portionCache.bulkGet(all.map((f) => f.code))).filter(Boolean).map((r) => r!.code))
  const seen = new Set<string>()
  const todo = all.filter((f) => !done.has(f.code) && !inflight.has(f.code) && !seen.has(f.code) && !!seen.add(f.code)).slice(0, 12)
  const waits = foods.map((f) => inflight.get(f.code)).filter(Boolean)
  if (todo.length) {
    const run = (async () => {
      try {
        const { estimatePortions } = await import('./ai')
        const found = await estimatePortions(todo)
        const now = Date.now()
        await db.portionCache.bulkPut(found.filter((f) => f.portions.length).map((f) => ({ ...f, createdAt: now })))
      } catch { /* on réessaiera à la prochaine ouverture */ }
      finally { for (const t of todo) inflight.delete(t.code) }
    })()
    for (const t of todo) inflight.set(t.code, run)
    waits.push(run)
  }
  await Promise.all(waits)
}

/** Portions en cache pour un code (après une éventuelle estimation). */
export async function cachedPortions(code: string): Promise<Portion[] | undefined> {
  return (await db.portionCache.get(code))?.portions
}
