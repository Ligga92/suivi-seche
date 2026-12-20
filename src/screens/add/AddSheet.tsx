import { useMemo, useState, type ComponentType, type SVGProps } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { Chips } from '../../components/Chips'
import { IconBarcode, IconBolt, IconCamera, IconClose, IconLabel, IconSearch } from '../../components/icons'
import { useFavorites, useMyFoods, useRecents } from '../../db/foods'
import { addEntry } from '../../db/journal'
import type { DayKey, MealSlot } from '../../db/types'
import { useCiqual } from '../../lib/ciqual'
import { draftFromCiqual, draftFromFood, foodKey, type FoodDraft } from '../../lib/foodDraft'
import { MEAL_ORDER, MEAL_SHORT, MEAL_TO } from '../../lib/meals'
import { matchScore, queryTokens, tokenize } from '../../lib/search'
import { showToast } from '../../lib/toast'
import { FoodList, FoodRow } from './FoodRow'

type ListTab = 'recent' | 'favorites' | 'mine' | 'meals' | 'recipes'
const TABS: Array<{ value: ListTab; label: string }> = [
  { value: 'recent', label: 'Récents' },
  { value: 'favorites', label: 'Favoris' },
  { value: 'mine', label: 'Mes aliments' },
  { value: 'meals', label: 'Repas' },
  { value: 'recipes', label: 'Recettes' },
]

/** Les aliments simples passent avant les plats préparés et les petits pots. */
const GROUP_PENALTY: Record<string, number> = {
  'entrées et plats composés': -8,
  'aliments infantiles': -20,
}

interface Props {
  open: boolean
  date: DayKey
  meal: MealSlot
  onMealChange: (m: MealSlot) => void
  onClose: () => void
  onQuickAdd: () => void
  onScan: () => void
  onAiPhoto: () => void
  onLabel: () => void
  /** Ouvre la fiche aliment pour choisir la quantité. */
  onOpenFood: (d: FoodDraft) => void
}

/** Panneau « Ajouter au … » ouvert par le bouton +. */
export function AddSheet({ open, date, meal, onMealChange, onClose, onQuickAdd, onScan, onAiPhoto, onLabel, onOpenFood }: Props) {
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<ListTab>('recent')
  const recents = useRecents()
  const favorites = useFavorites()
  const myFoods = useMyFoods()
  const ciqual = useCiqual()

  const habitual = (d: FoodDraft) => recents?.habitual.get(foodKey(d)) ?? d.defaultGrams ?? 100

  /** « + » : ajoute directement la portion habituelle, sans quitter le panneau. */
  const quickAdd = async (d: FoodDraft) => {
    await addEntry({
      date, meal, name: d.name, brand: d.brand, source: d.source, foodId: d.foodId, ciqualCode: d.ciqualCode,
      grams: habitual(d), per100g: d.per100g, portionOnly: d.portionOnly,
    })
    showToast(`${d.name.length > 28 ? d.name.slice(0, 26) + '…' : d.name} ajouté ${MEAL_TO[meal]}`)
  }

  // Recherche instantanée dans Mes aliments + CIQUAL.
  const results = useMemo(() => {
    const q = queryTokens(query)
    if (!q.length) return null
    const used = recents?.habitual
    const scored: Array<{ d: FoodDraft; s: number }> = []
    const seenCiqual = new Set<string>()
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
  }, [query, myFoods, favorites, ciqual, recents])

  const rows = (drafts: FoodDraft[]) => (
    <FoodList>
      {drafts.map((d) => (
        <FoodRow
          key={foodKey(d)}
          draft={d}
          grams={habitual(d)}
          onOpen={() => onOpenFood({ ...d, defaultGrams: habitual(d) })}
          onQuickAdd={() => quickAdd(d)}
        />
      ))}
    </FoodList>
  )

  const close = () => {
    setQuery('')
    onClose()
  }

  return (
    <BottomSheet open={open} onClose={close} title={`Ajouter ${MEAL_TO[meal]}`} height="92dvh">
      <div className="pt-1">
        <Chips value={meal} onChange={onMealChange} options={MEAL_ORDER.map((m) => ({ value: m, label: MEAL_SHORT[m] }))} />

        {/* Champ de recherche, collé en haut quand on fait défiler */}
        <div className="sticky top-0 z-10 -mx-4 bg-card2 px-4 pt-3 pb-2">
          <div className="flex h-11 items-center gap-2 rounded-xl bg-white/8 px-3">
            <IconSearch width={19} height={19} className="shrink-0 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un aliment"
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

        {results ? (
          <div className="pt-1">
            {!ciqual && <p className="py-6 text-center text-[15px] text-muted">Chargement de la base CIQUAL…</p>}
            {ciqual && results.length === 0 && (
              <div className="py-8 text-center">
                <p className="text-[15px] text-muted">Aucun aliment trouvé pour « {query} ».</p>
                <button onClick={onQuickAdd} className="pressable mt-3 min-h-11 rounded-full bg-white/8 px-5 text-[15px] font-semibold text-accent">
                  Ajout rapide
                </button>
              </div>
            )}
            {results.length > 0 && rows(results)}
          </div>
        ) : (
          <>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <Action Icon={IconBarcode} label="Scanner un code-barres" color="var(--color-carbs)" onClick={onScan} />
              <Action Icon={IconCamera} label="Photo IA" color="var(--color-fiber)" sub="ou décrire en texte" onClick={onAiPhoto} />
              <Action Icon={IconLabel} label="Scanner une étiquette" color="var(--color-protein)" onClick={onLabel} />
              <Action Icon={IconBolt} label="Ajout rapide" color="var(--color-kcal)" onClick={onQuickAdd} />
            </div>

            <div className="mt-5 mb-3">
              <Chips value={tab} onChange={setTab} options={TABS} />
            </div>

            {tab === 'recent' && (recents?.list.length
              ? rows(recents.list.map((r) => r.draft))
              : <Empty text="Les aliments que tu ajoutes apparaîtront ici." />)}
            {tab === 'favorites' && (favorites?.length
              ? rows(favorites.map((f) => draftFromFood(f)))
              : <Empty text="Touche l'étoile d'un aliment pour le retrouver ici." />)}
            {tab === 'mine' && (myFoods?.length
              ? rows(myFoods.map((f) => draftFromFood(f)))
              : <Empty text="Tes aliments perso (ajout rapide enregistré, produits scannés) apparaîtront ici." />)}
            {tab === 'meals' && <Empty text="Les repas enregistrés arrivent à la phase 7." />}
            {tab === 'recipes' && <Empty text="Les recettes arrivent à la phase 7." />}
          </>
        )}
      </div>
    </BottomSheet>
  )
}

const Empty = ({ text }: { text: string }) => <p className="px-6 py-8 text-center text-[15px] leading-snug text-muted">{text}</p>

function Action({ Icon, label, color, onClick, sub }: {
  Icon: ComponentType<SVGProps<SVGSVGElement>>
  label: string
  color: string
  onClick?: () => void
  sub?: string
}) {
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className="pressable flex min-h-[80px] flex-col items-start justify-between rounded-2xl bg-card p-3.5 text-left disabled:opacity-45"
    >
      <span className="grid size-9 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)`, color }}>
        <Icon width={21} height={21} />
      </span>
      <span className="mt-2 text-[15px] leading-tight font-semibold">
        {label}
        {sub && <span className="block text-[12px] font-normal text-muted">{sub}</span>}
      </span>
    </button>
  )
}
