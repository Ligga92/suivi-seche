/** Recherche instantanée d'aliments : Mes aliments + CIQUAL (+ recettes en option). */
import { useMemo } from 'react'
import { useFavorites, useMyFoods, useRecents } from '../db/foods'
import { useRecipes } from '../db/meals'
import { useCiqual } from './ciqual'
import { draftFromCiqual, draftFromFood, draftFromRecipe, foodKey, type FoodDraft } from './foodDraft'
import { matchScore, queryTokens, tokenize } from './search'

/** Les aliments simples passent avant les plats préparés et les petits pots. */
const GROUP_PENALTY: Record<string, number> = {
  'entrées et plats composés': -8,
  'aliments infantiles': -20,
}

export function useFoodSearch(query: string, { withRecipes = false } = {}) {
  const recents = useRecents()
  const favorites = useFavorites()
  const myFoods = useMyFoods()
  const recipes = useRecipes()
  const ciqual = useCiqual()

  /** Portion habituelle : dernière quantité utilisée, sinon portion par défaut, sinon 100 g. */
  const habitual = (d: FoodDraft) => recents?.habitual.get(foodKey(d)) ?? d.defaultGrams ?? 100

  const results = useMemo(() => {
    const q = queryTokens(query)
    if (!q.length) return null
    const used = recents?.habitual
    const scored: Array<{ d: FoodDraft; s: number }> = []
    const seenCiqual = new Set<string>()
    if (withRecipes) {
      for (const r of recipes ?? []) {
        const s = matchScore(q, tokenize(r.name))
        if (s !== null) scored.push({ d: draftFromRecipe(r), s: s + 30 })
      }
    }
    for (const f of myFoods ?? []) {
      const s = matchScore(q, tokenize(`${f.name} ${f.brand ?? ''}`))
      if (s !== null) scored.push({ d: draftFromFood(f), s: s + 30 + Math.min(f.useCount, 20) })
    }
    for (const f of favorites ?? []) if (f.ciqualCode) seenCiqual.add(f.ciqualCode)
    for (const c of ciqual ?? []) {
      const s = matchScore(q, c.words)
      if (s === null) continue
      const d = draftFromCiqual(c)
      // Bonus pour ce qu'on a déjà mangé ou mis en favori.
      const bonus = (used?.has(foodKey(d)) ? 25 : 0) + (seenCiqual.has(c.code) ? 15 : 0) + (GROUP_PENALTY[c.group] ?? 0)
      scored.push({ d, s: s + bonus })
    }
    return scored.sort((a, b) => b.s - a.s).slice(0, 60).map((x) => x.d)
  }, [query, myFoods, favorites, ciqual, recents, recipes, withRecipes])

  return { results, habitual, recents, favorites, myFoods, recipes, ciqualReady: !!ciqual }
}
