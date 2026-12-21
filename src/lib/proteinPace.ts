/**
 * Rythme des protéines : objectif réparti linéairement entre 8 h et 21 h.
 * En retard de plus de 30 g : une idée simple tirée des aliments habituels (skyr, whey, œufs…).
 */
import type { Recent } from '../db/foods'
import { scale } from './nutrition'
import { quantityText } from './portions'

const START = 8
const END = 21
const BEHIND = 30

export function expectedProtein(goal: number, now = new Date()): number {
  const h = now.getHours() + now.getMinutes() / 60
  return goal * Math.min(1, Math.max(0, (h - START) / (END - START)))
}

export function proteinPace(goal: number, eaten: number, recents: Recent[], now = new Date()) {
  const expected = Math.round(expectedProtein(goal, now))
  const h = now.getHours()
  if (h < START || expected <= 0) return undefined
  const behind = Math.round(expected - eaten)
  let idea: string | undefined
  if (behind > BEHIND) {
    // Aliment habituel le plus riche en protéines pour ses calories (au moins 12 g par portion).
    const best = recents
      .filter((r) => !r.draft.portionOnly)
      .map((r) => ({ r, t: scale(r.draft.per100g, r.usual.grams) }))
      .filter(({ t }) => t.protein >= 12 && t.kcal > 0 && t.protein / t.kcal >= 0.08)
      .sort((a, b) => b.t.protein / b.t.kcal - a.t.protein / a.t.kcal)[0]
    idea = best
      ? `${best.r.draft.name} (${quantityText(best.r.usual)}, +${Math.round(best.t.protein)} g)`
      : 'un skyr, 2 œufs ou une dose de whey'
  }
  return { expected, behind, idea }
}
