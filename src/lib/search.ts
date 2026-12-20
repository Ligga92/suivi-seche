/** Recherche d'aliments : insensible aux accents, à la casse et aux pluriels. */

const STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'a', 'au', 'aux', 'et', 'en', 'l', 'd', 'un', 'une', 'avec'])

/** « Œufs brouillés » → « oeufs brouilles » */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Pluriel simple : « oeufs » → « oeuf », « gateaux » → « gateau ». */
const stem = (w: string) => (w.length > 3 ? w.replace(/[sx]$/, '') : w)

export function tokenize(s: string): string[] {
  return normalize(s).split(' ').filter(Boolean).map(stem)
}

/** Mots utiles d'une requête (sans « de », « la »… sauf si la requête n'a que ça). */
export function queryTokens(q: string): string[] {
  const all = tokenize(q)
  const useful = all.filter((t) => !STOP.has(t))
  return useful.length ? useful : all
}

/**
 * Score de pertinence d'un nom pour une requête, ou `null` si ça ne correspond pas.
 * Chaque mot de la requête doit être le début d'un mot du nom.
 */
export function matchScore(q: string[], words: string[]): number | null {
  if (!q.length) return null
  let score = 0
  for (let i = 0; i < q.length; i++) {
    const t = q[i]
    const pos = words.findIndex((w) => w.startsWith(t))
    if (pos < 0) return null
    score += words[pos] === t ? 12 : 6 // mot entier > début de mot
    score -= pos * 3 // plus le mot est tôt dans le nom, mieux c'est
    if (i === 0 && pos === 0) score += 40 // « poulet » → « Poulet, filet… » avant « Salade de poulet »
  }
  return score - words.length * 1.5 // les noms courts (aliments simples) d'abord
}
