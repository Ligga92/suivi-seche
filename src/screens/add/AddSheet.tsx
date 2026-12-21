import { useMemo, useState, type ComponentType, type SVGProps } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { Chips } from '../../components/Chips'
import { PhotoBigButton } from '../photo/PhotoRouter'
import { IconBarcode, IconBolt, IconCamera, IconClose, IconLabel, IconPlus, IconSearch } from '../../components/icons'
import { addEntry, deleteEntries } from '../../db/journal'
import { addItemsToJournal, itemsTotals, useSavedMeals } from '../../db/meals'
import type { DayKey, MealSlot, SavedMeal, Usual } from '../../db/types'
import { cachedPortions, ensurePortions, usualPortion } from '../../lib/portions'
import { draftFromFood, draftFromRecipe, foodKey, type FoodDraft } from '../../lib/foodDraft'
import { fmt } from '../../lib/format'
import { MEAL_ORDER, MEAL_SHORT, MEAL_TO } from '../../lib/meals'
import { matchScore, queryTokens, tokenize } from '../../lib/search'
import { showToast } from '../../lib/toast'
import { useFoodSearch } from '../../lib/useFoodSearch'
import { FoodList, FoodRow } from './FoodRow'

type ListTab = 'recent' | 'favorites' | 'mine' | 'meals' | 'recipes'
const TABS: Array<{ value: ListTab; label: string }> = [
  { value: 'recent', label: 'Récents' },
  { value: 'favorites', label: 'Favoris' },
  { value: 'mine', label: 'Mes aliments' },
  { value: 'meals', label: 'Repas' },
  { value: 'recipes', label: 'Recettes' },
]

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
  onIdeas: () => void
  /** Ouvre la fiche aliment pour choisir la quantité. */
  onOpenFood: (d: FoodDraft) => void
  onOpenMeal: (m: SavedMeal) => void
  onNewMeal: () => void
  onNewRecipe: () => void
  onResto: () => void
  onAlcohol: () => void
  onPhoto: () => void
  onPlanning: () => void
}

/** Panneau « Ajouter au … » ouvert par le bouton +. */
export function AddSheet({ open, date, meal, onMealChange, onClose, onQuickAdd, onScan, onAiPhoto, onLabel, onIdeas, onOpenFood, onOpenMeal, onNewMeal, onNewRecipe, onResto, onPlanning, onAlcohol, onPhoto }: Props) {
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<ListTab>('recent')
  // Recherche instantanée : Mes aliments + CIQUAL + recettes (et les repas enregistrés, à part).
  const { results, usual, withUsage, recents, favorites, myFoods, recipes, ciqualReady } = useFoodSearch(query, { withRecipes: true })
  const meals = useSavedMeals()
  const mealResults = useMemo(() => {
    const q = queryTokens(query)
    if (!q.length) return []
    return (meals ?? []).filter((m) => matchScore(q, tokenize(m.name)) !== null)
  }, [query, meals])

  /** « + » : ajoute directement la portion habituelle, sans quitter le panneau. */
  const quickAdd = async (d: FoodDraft) => {
    let u: Usual = usual(d)
    // Aliment CIQUAL jamais ajouté : on fait d'abord estimer sa portion type par l'IA (8 s au plus).
    if (d.ciqualCode && (usual(d).from === 'guess' || usual(d).from === 'default')) {
      await Promise.race([ensurePortions([{ code: d.ciqualCode, name: d.name }]), new Promise((r) => setTimeout(r, 8000))])
      u = usualPortion(withUsage(d), await cachedPortions(d.ciqualCode))
    }
    await addEntry({
      date, meal, name: d.name, brand: d.brand, source: d.source, foodId: d.foodId, ciqualCode: d.ciqualCode,
      recipeId: d.recipeId, grams: u.grams, unit: u.unit, per100g: d.per100g, portionOnly: d.portionOnly,
    })
    showToast(`${d.name.length > 28 ? d.name.slice(0, 26) + '…' : d.name} ajouté ${MEAL_TO[meal]}`)
  }

  /** « + » d'un repas : ajoute tous ses aliments d'un coup. */
  const quickAddMeal = async (m: SavedMeal) => {
    const ids = await addItemsToJournal(m.items, [date], meal)
    showToast(`${m.name} ajouté ${MEAL_TO[meal]}`, { label: 'Annuler', run: () => deleteEntries(ids).then(() => undefined) })
  }

  const mealRows = (list: SavedMeal[]) => (
    <FoodList>
      {list.map((m) => <MealRow key={m.id} meal={m} onOpen={() => onOpenMeal(m)} onQuickAdd={() => quickAddMeal(m)} />)}
    </FoodList>
  )

  const rows = (drafts: FoodDraft[]) => (
    <FoodList>
      {drafts.map((d) => (
        <FoodRow
          key={foodKey(d)}
          draft={d}
          usual={usual(d)}
          onOpen={() => onOpenFood(withUsage(d))}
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
            {mealResults.length > 0 && <div className="mb-3">{mealRows(mealResults)}</div>}
            {!ciqualReady && <p className="py-6 text-center text-[15px] text-muted">Chargement de la base CIQUAL…</p>}
            {ciqualReady && results.length === 0 && !mealResults.length && (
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
            <div className="mt-2"><PhotoBigButton onClick={onPhoto} /></div>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              <Action Icon={IconBarcode} label="Scanner un code-barres" color="var(--color-carbs)" onClick={onScan} />
              <Action Icon={IconCamera} label="Photo IA" color="var(--color-fiber)" sub="ou décrire en texte" onClick={onAiPhoto} />
              <Action Icon={IconLabel} label="Scanner une étiquette" color="var(--color-protein)" onClick={onLabel} />
              <Action Icon={IconBolt} label="Ajout rapide" color="var(--color-kcal)" onClick={onQuickAdd} />
            </div>
            <IdeasButton onClick={onIdeas} />
            <div className="grid grid-cols-2 gap-2.5">
              <WideAction emoji="🍽️" title="Carte de resto" sub="3 meilleurs choix" onClick={onResto} />
              <WideAction emoji="🍺" title="Alcool" sub="En un tap" onClick={onAlcohol} />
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
            {tab === 'meals' && (
              <>
                <div className="mb-3"><NewButton label="Nouveau repas" onClick={onNewMeal} /></div>
                {meals?.length
                  ? mealRows(meals)
                  : <Empty text="Enregistre un repas depuis le menu « … » d'une section du journal, ou crée-le ici." />}
              </>
            )}
            {tab === 'recipes' && (
              <>
                <div className="mb-3 grid grid-cols-2 gap-2">
                  <NewButton label="Nouvelle recette" onClick={onNewRecipe} />
                  <button onClick={onPlanning} className="pressable flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-white/8 text-[16px] font-semibold text-accent">
                    📅 Planning
                  </button>
                </div>
                {recipes?.length
                  ? rows(recipes.map((r) => draftFromRecipe(r)))
                  : <Empty text="Colle le texte d'une recette ou prends-la en photo : l'IA calcule les valeurs par portion." />}
              </>
            )}
          </>
        )}
      </div>
    </BottomSheet>
  )
}

/** Action pleine largeur (Que manger ?, Carte de resto…). */
export const WideAction = ({ emoji, title, sub, onClick }: { emoji: string; title: string; sub: string; onClick: () => void }) => (
  <button onClick={onClick} className="pressable mt-2.5 flex min-h-[58px] w-full items-center gap-3 rounded-2xl bg-card px-3.5 text-left">
    <span className="grid size-9 shrink-0 place-items-center rounded-full text-[19px]" style={{ background: 'color-mix(in srgb, var(--color-accent) 18%, transparent)' }}>{emoji}</span>
    <span className="text-[15px] leading-tight font-semibold">
      {title}
      <span className="block text-[12px] font-normal text-muted">{sub}</span>
    </span>
  </button>
)

/** 5e action : « Que manger ? » (idées de plats avec ce que j'ai). */
export const IdeasButton = ({ onClick }: { onClick: () => void }) => (
  <WideAction emoji="🍳" title="Que manger ?" sub="3 idées avec ce que tu as dans ton frigo" onClick={onClick} />
)

const NewButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button onClick={onClick} className="pressable flex min-h-12 w-full items-center justify-center gap-1.5 rounded-2xl bg-white/8 text-[16px] font-semibold text-accent">
    <IconPlus width={18} height={18} strokeWidth={2.6} /> {label}
  </button>
)

/** Ligne d'un repas enregistré : tap = fiche repas, « + » = tout ajouter. */
function MealRow({ meal, onOpen, onQuickAdd }: { meal: SavedMeal; onOpen: () => void; onQuickAdd: () => void }) {
  const n = meal.items.length
  return (
    <div className="flex min-h-[58px] items-center">
      <button onClick={onOpen} className="row-press flex min-w-0 flex-1 flex-col items-start px-4 py-2 text-left">
        <span className="w-full truncate text-[16px]">{meal.name}</span>
        <span className="tabular mt-0.5 text-[13px] text-muted">
          Repas · {n} aliment{n > 1 ? 's' : ''} · {fmt(itemsTotals(meal.items).kcal)} kcal
        </span>
      </button>
      <button onClick={onQuickAdd} aria-label={`Ajouter ${meal.name}`} className="pressable mr-2 grid size-11 shrink-0 place-items-center">
        <span className="grid size-8 place-items-center rounded-full bg-accent/15 text-accent">
          <IconPlus width={18} height={18} strokeWidth={2.6} />
        </span>
      </button>
    </div>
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
