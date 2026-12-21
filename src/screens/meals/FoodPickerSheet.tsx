import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { IconClose, IconSearch } from '../../components/icons'
import type { Usual } from '../../db/types'
import { draftFromFood, type FoodDraft } from '../../lib/foodDraft'
import { foodKey } from '../../lib/foodDraft'
import { useFoodSearch } from '../../lib/useFoodSearch'
import { FoodList, FoodRow } from '../add/FoodRow'

/** Choisir un aliment (CIQUAL, Mes aliments, récents) pour un repas ou une recette. */
export function FoodPickerSheet({ open, title, onClose, onPick, onManual }: {
  open: boolean
  title: string
  onClose: () => void
  onPick: (d: FoodDraft, usual: Usual) => void
  /** « Saisir à la main » : crée une ligne vide (avec le texte cherché comme nom). */
  onManual?: (name: string) => void
}) {
  const [query, setQuery] = useState('')
  useEffect(() => { if (open) setQuery('') }, [open])
  const { results, usual, withUsage, recents, myFoods, ciqualReady } = useFoodSearch(query)

  // Sans recherche : les récents (hors recettes), puis Mes aliments.
  const idle: FoodDraft[] = []
  const seen = new Set<string>()
  for (const d of [...(recents?.list.map((r) => r.draft) ?? []), ...(myFoods ?? []).map((f) => draftFromFood(f))]) {
    const k = foodKey(d)
    if (d.recipeId || seen.has(k)) continue
    seen.add(k)
    idle.push(d)
  }
  const list = results ?? idle

  return (
    <BottomSheet open={open} onClose={onClose} title={title} height="92dvh">
      <div className="sticky top-0 z-10 -mx-4 bg-card2 px-4 pt-1 pb-2">
        <div className="flex h-11 items-center gap-2 rounded-xl bg-white/8 px-3">
          <IconSearch width={19} height={19} className="shrink-0 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher dans CIQUAL et Mes aliments"
            enterKeyHint="search"
            autoCorrect="off"
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted"
          />
          {query && (
            <button onClick={() => setQuery('')} aria-label="Effacer" className="pressable -mr-1 grid size-8 place-items-center rounded-full text-muted">
              <IconClose width={16} height={16} strokeWidth={2.4} />
            </button>
          )}
        </div>
      </div>

      {results && !ciqualReady && <p className="py-6 text-center text-[15px] text-muted">Chargement de la base CIQUAL…</p>}
      {!results && <p className="mt-1 mb-2 px-1 text-[13px] font-medium tracking-wide text-muted uppercase">Récents et Mes aliments</p>}
      {list.length > 0 ? (
        <FoodList>
          {list.map((d) => (
            <FoodRow key={foodKey(d)} draft={d} usual={usual(d)} onOpen={() => onPick(withUsage(d), usual(d))} onQuickAdd={() => onPick(withUsage(d), usual(d))} />
          ))}
        </FoodList>
      ) : (
        <p className="px-6 py-8 text-center text-[15px] leading-snug text-muted">
          {results ? `Aucun aliment trouvé pour « ${query} ».` : 'Cherche un aliment ci-dessus.'}
        </p>
      )}
      {onManual && (
        <button onClick={() => onManual(query.trim())} className="pressable mt-3 min-h-11 w-full rounded-xl bg-white/8 text-[15px] font-semibold text-accent">
          Saisir à la main{query.trim() ? ` « ${query.trim()} »` : ''}
        </button>
      )}
    </BottomSheet>
  )
}
