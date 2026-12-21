import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { Chips } from '../../components/Chips'
import { IconChevronDown, IconMinus, IconPlus, IconStar } from '../../components/icons'
import { DateChips } from '../../components/DateChips'
import { SourceBadge } from '../../components/SourceBadge'
import { addEntry, deleteEntries, restoreEntries, updateEntry, useDay } from '../../db/journal'
import { useSettings } from '../../db/settings'
import type { DayKey, Entry, MealSlot, Nutrients, Portion, Usual } from '../../db/types'
import { db } from '../../db/db'
import { ensurePortions, portionsFor, unitChip, unitWord, usualPortion, weightText } from '../../lib/portions'
import { deleteFood, findFood, toggleFavorite } from '../../db/foods'
import { deleteRecipe } from '../../db/meals'
import type { FoodDraft } from '../../lib/foodDraft'
import { foodKey } from '../../lib/foodDraft'
import { fmt, fmt1 } from '../../lib/format'
import { MEAL_ORDER, MEAL_SHORT, MEAL_TO } from '../../lib/meals'
import { dayTargets, scale } from '../../lib/nutrition'
import { showToast } from '../../lib/toast'

export type { FoodDraft }

export type FoodTarget =
  | { kind: 'add'; draft: FoodDraft; date: DayKey; meal: MealSlot }
  | { kind: 'edit'; entry: Entry }

interface Unit { key: string; label: string; grams: number; portion?: Portion }

const GRAMS: Unit = { key: 'g', label: 'Grammes', grams: 1 }
const unitKey = (p: Portion) => `p:${p.label}:${p.grams}`

function unitsFor(d: FoodDraft, cached?: Portion[]): Unit[] {
  if (d.portionOnly) return [{ key: 'portion', label: 'Portion', grams: 100 }]
  return [...portionsFor(d, cached).map((p) => ({ key: unitKey(p), label: unitChip(p), grams: p.grams, portion: p })), GRAMS]
}

/** Unité et quantité de départ, selon la portion proposée. */
function startFrom(u: Usual, units: Unit[]): { unit: Unit; qty: number } {
  const unit = u.unit ? units.find((x) => x.key === unitKey(u.unit!)) : undefined
  if (unit) return { unit, qty: Math.round((u.grams / unit.grams) * 100) / 100 }
  return { unit: GRAMS, qty: Math.round(u.grams * 10) / 10 }
}

const parse = (s: string) => {
  const n = Number(s.replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}
const show = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')

/**
 * Fiche aliment : choisir moment et quantité, voir l'apport et le % de l'objectif du jour.
 * Sert à ajouter un aliment (mode « add ») ou à modifier une entrée du journal (mode « edit »).
 */
export function FoodSheet({ target, onClose, onSaved, onEditRecipe }: {
  target: FoodTarget | null
  onClose: () => void
  /** Appelé après un ajout réussi (ex. fermer aussi le panneau « Ajouter »). */
  onSaved?: () => void
  /** Ouvre l'éditeur de recette (fiche d'une recette). */
  onEditRecipe?: (id: number) => void
}) {
  // On garde le dernier contenu pendant l'animation de fermeture.
  const [last, setLast] = useState<FoodTarget | null>(target)
  useEffect(() => { if (target) setLast(target) }, [target])
  return (
    <BottomSheet open={!!target} onClose={onClose}>
      {last && (
        <FoodSheetBody
          key={last.kind === 'edit' ? `e${last.entry.id}` : `a${foodKey(last.draft)}`}
          target={last}
          onClose={onClose}
          onSaved={onSaved}
          onEditRecipe={onEditRecipe}
        />
      )}
    </BottomSheet>
  )
}

function FoodSheetBody({ target, onClose, onSaved, onEditRecipe }: {
  target: FoodTarget
  onClose: () => void
  onSaved?: () => void
  onEditRecipe?: (id: number) => void
}) {
  const draft: FoodDraft = target.kind === 'add'
    ? target.draft
    : { ...target.entry, portions: [], lastUsed: { grams: target.entry.grams, unit: target.entry.unit } }
  const date = target.kind === 'add' ? target.date : target.entry.date

  // Portions types estimées par l'IA (aliments CIQUAL), en cache sur le téléphone.
  const code = draft.ciqualCode
  const cacheRow = useLiveQuery(() => (code ? db.portionCache.get(code) : undefined), [code])
  const cached = cacheRow?.portions
  const units = useMemo(() => unitsFor(draft, cached), [draft, cached])

  // Unité et quantité de départ (portion proposée : dernière utilisée, produit, IA, connue, 100 g).
  const initial = useMemo(() => {
    const u = usualPortion(draft, cached)
    return { ...startFrom(u, units), from: u.from }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const [unit, setUnit] = useState<Unit>(initial.unit)
  const [qtyText, setQtyText] = useState(show(initial.qty))
  // Tant que je n'ai pas touché à la quantité, une portion estimée par l'IA arrivée entre-temps la remplace.
  const [touched, setTouched] = useState(false)
  const [estimating, setEstimating] = useState(false)
  useEffect(() => {
    if (!code || target.kind !== 'add' || cacheRow !== undefined) return
    if (initial.from === 'recent' || initial.from === 'product') return
    let live = true
    setEstimating(true)
    void ensurePortions([{ code, name: draft.name }]).finally(() => live && setEstimating(false))
    return () => { live = false }
  }, [code, cacheRow]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (touched || !cached?.length || (initial.from !== 'guess' && initial.from !== 'default')) return
    const s = startFrom({ grams: cached[0].grams, unit: cached[0] }, units)
    setUnit(s.unit)
    setQtyText(show(s.qty))
  }, [cached]) // eslint-disable-line react-hooks/exhaustive-deps
  const [meal, setMeal] = useState<MealSlot>(target.kind === 'add' ? target.meal : target.entry.meal)
  const [more, setMore] = useState(false)
  // Ajout à plusieurs dates (meal prep) : la date du journal est cochée par défaut.
  const [dates, setDates] = useState<DayKey[]>([date])

  const qty = parse(qtyText)
  const grams = Math.round(qty * unit.grams * 10) / 10
  const totals = scale(draft.per100g, grams)


  // Aliment enregistré correspondant (favori, Mes aliments), s'il existe.
  const food = useLiveQuery(() => findFood(draft), [draft.foodId, draft.ciqualCode])
  const canStar = !!(draft.foodId || draft.ciqualCode)
  const isMine = target.kind === 'add' && food && food.source !== 'ciqual'

  const removeFood = async () => {
    if (!food || !confirm(`Supprimer « ${food.name} » de Mes aliments ? Ton journal n'est pas modifié.`)) return
    await deleteFood(food.id!)
    onClose()
    showToast('Supprimé de Mes aliments')
  }

  // Changer d'unité garde le même poids (ex. 150 g → 1,5 × 100 g).
  const pickUnit = (key: string) => {
    const u = units.find((x) => x.key === key)!
    setTouched(true)
    // Passage à une unité : 1 unité ; passage aux grammes : même poids.
    setQtyText(show(u.portion ? Math.max(0.5, Math.round((grams / u.grams) * 2) / 2) : Math.round(grams)))
    setUnit(u)
  }
  const step = unit.grams === 1 ? 10 : 0.5
  const bump = (dir: 1 | -1) => {
    setTouched(true)
    setQtyText(show(Math.max(0, Math.round((qty + dir * step) / step) * step)))
  }

  const save = async () => {
    if (grams <= 0) return
    if (target.kind === 'add') {
      const d = target.draft
      for (const day of dates) {
        await addEntry({
          date: day, meal, name: d.name, brand: d.brand, source: d.source, foodId: d.foodId,
          ciqualCode: d.ciqualCode, recipeId: d.recipeId, grams, per100g: d.per100g, portionOnly: d.portionOnly,
          unit: unit.portion,
        })
      }
      showToast(dates.length > 1 ? `Ajouté ${MEAL_TO[meal]} de ${dates.length} jours` : `Ajouté ${MEAL_TO[meal]}`)
    } else {
      await updateEntry(target.entry.id!, { grams, meal, unit: unit.portion ?? null })
    }
    onClose()
    onSaved?.()
  }

  const remove = async () => {
    if (target.kind !== 'edit') return
    const removed = await deleteEntries([target.entry.id!])
    onClose()
    showToast('Aliment supprimé', { label: 'Annuler', run: () => restoreEntries(removed) })
  }

  const recipeId = target.kind === 'add' ? draft.recipeId : undefined
  const removeRecipe = async () => {
    if (!recipeId || !confirm(`Supprimer la recette « ${draft.name} » ? Ton journal n'est pas modifié.`)) return
    await deleteRecipe(recipeId)
    onClose()
    showToast('Recette supprimée')
  }

  return (
    <div className="pt-2">
      {/* En-tête */}
      <div className="flex items-start gap-3">
        {draft.imageUrl && (
          <img
            src={draft.imageUrl}
            alt=""
            className="size-14 shrink-0 rounded-xl bg-white object-contain"
            onError={(e) => (e.currentTarget.style.display = 'none')} // hors connexion : on masque
          />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-[22px] leading-tight font-bold">{draft.name}</h2>
          <div className="mt-1 flex items-center gap-2 text-[15px] text-muted">
            {draft.brand && <span className="truncate">{draft.brand}</span>}
            <SourceBadge source={draft.source} />
          </div>
        </div>
        {canStar && (
          <button
            onClick={() => toggleFavorite(draft)}
            aria-label={food?.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
            className={`pressable -mt-1 -mr-2 grid size-11 place-items-center ${food?.favorite ? 'text-carbs' : 'text-muted'}`}
          >
            <IconStar filled={!!food?.favorite} width={26} height={26} />
          </button>
        )}
      </div>

      <Label>Moment</Label>
      <Chips value={meal} onChange={setMeal} options={MEAL_ORDER.map((m) => ({ value: m, label: MEAL_SHORT[m] }))} />

      <Label>Portion</Label>
      {units.length > 1 && <Chips value={unit.key} onChange={pickUnit} options={units.map((u) => ({ value: u.key, label: u.label }))} />}
      <div className="mt-3 flex items-center gap-3 rounded-2xl bg-card p-2">
        <button onClick={() => bump(-1)} aria-label="Moins" className="pressable grid size-11 place-items-center rounded-xl bg-white/8">
          <IconMinus width={20} height={20} strokeWidth={2.4} />
        </button>
        <div className="flex flex-1 items-baseline justify-center gap-1.5">
          <input
            value={qtyText}
            onChange={(e) => { setTouched(true); setQtyText(e.target.value.replace(/[^\d.,]/g, '')) }}
            onFocus={(e) => e.currentTarget.select()}
            inputMode="decimal"
            aria-label="Quantité"
            className="tabular w-24 bg-transparent text-center text-[28px] font-semibold outline-none"
          />
          <span className="text-[15px] text-muted">
            {unit.key === 'g' ? 'g' : unit.key === 'portion' ? (qty > 1 ? 'portions' : 'portion') : unitWord(unit.portion!, qty)}
          </span>
        </div>
        <button onClick={() => bump(1)} aria-label="Plus" className="pressable grid size-11 place-items-center rounded-xl bg-white/8">
          <IconPlus width={20} height={20} strokeWidth={2.4} />
        </button>
      </div>
      {unit.portion && <p className="tabular mt-1.5 text-center text-[13px] text-muted">= {weightText(grams, unit.portion.ml)}</p>}
      {estimating && !touched && <p className="mt-1.5 text-center text-[12px] text-muted">Recherche de la portion habituelle…</p>}

      {target.kind === 'add' && (
        <>
          <Label>Ajouter à plusieurs dates</Label>
          <DateChips base={date} value={dates} onChange={setDates} />
        </>
      )}

      {/* Récap : apport et % de l'objectif du jour */}
      <NutrientTiles totals={totals} date={date} />

      <button onClick={() => setMore(!more)} className="pressable mx-auto mt-1 flex min-h-11 items-center gap-1 px-3 text-[15px] text-muted">
        Plus de nutriments
        <IconChevronDown width={16} height={16} strokeWidth={2.4} className={`transition-transform ${more ? 'rotate-180' : ''}`} />
      </button>
      {more && (
        <div className="animate-fade-in overflow-hidden rounded-2xl bg-card text-[15px]">
          <NutrientLine label="Fibres" v={totals.fiber} />
          <NutrientLine label="Sucres" v={totals.sugars} />
          <NutrientLine label="Graisses saturées" v={totals.satFat} />
          <NutrientLine label="Sel" v={totals.salt} last />
        </div>
      )}

      {/* Actions, collées en bas du panneau */}
      <div className="sticky bottom-0 -mx-4 mt-4 bg-card2 px-4 pt-2 pb-1">
        <button
          onClick={save}
          disabled={grams <= 0}
          className="pressable min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40"
        >
          {target.kind === 'edit' ? 'Enregistrer' : dates.length > 1 ? `Ajouter à ${dates.length} jours` : 'Ajouter'}
        </button>
        {target.kind === 'edit' && (
          <button onClick={remove} className="pressable mt-1 min-h-11 w-full text-[17px] text-fat">
            Supprimer du journal
          </button>
        )}
        {recipeId && onEditRecipe && (
          <button onClick={() => { onClose(); onEditRecipe(recipeId) }} className="pressable mt-1 min-h-11 w-full text-[15px] text-accent">
            Modifier la recette
          </button>
        )}
        {recipeId && (
          <button onClick={removeRecipe} className="pressable min-h-11 w-full text-[15px] text-muted">
            Supprimer la recette
          </button>
        )}
        {isMine && (
          <button onClick={removeFood} className="pressable mt-1 min-h-11 w-full text-[15px] text-muted">
            Supprimer de Mes aliments
          </button>
        )}
      </div>
    </div>
  )
}

/** Récap kcal / macros avec le % de l'objectif du jour (fiche aliment, fiche repas). */
export function NutrientTiles({ totals, date }: { totals: Nutrients; date: DayKey }) {
  const { goals } = useSettings()
  const day = useDay(date)
  const t = dayTargets(goals, day.training, day.kcalAdjust)
  const pct = (v: number, goal: number) => (goal > 0 ? Math.round((v / goal) * 100) : 0)
  return (
    <>
      <div className="mt-5 grid grid-cols-4 gap-2">
        <Tile label="Calories" value={fmt(totals.kcal)} unit="kcal" pct={pct(totals.kcal, t.kcal)} color="var(--color-kcal)" />
        <Tile label="Protéines" value={fmt1(totals.protein)} unit="g" pct={pct(totals.protein, t.protein)} color="var(--color-protein)" />
        <Tile label="Glucides" value={fmt1(totals.carbs)} unit="g" pct={pct(totals.carbs, t.carbs)} color="var(--color-carbs)" />
        <Tile label="Lipides" value={fmt1(totals.fat)} unit="g" pct={pct(totals.fat, t.fat)} color="var(--color-fat)" />
      </div>
      <p className="mt-1.5 text-center text-[12px] text-muted">% de l'objectif du jour</p>
    </>
  )
}

export const Label = ({ children }: { children: string }) => (
  <p className="mt-5 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">{children}</p>
)

function Tile({ label, value, unit, pct, color }: { label: string; value: string; unit: string; pct: number; color: string }) {
  return (
    <div className="rounded-xl bg-card px-1 py-2.5 text-center">
      <p className="text-[11px] font-medium" style={{ color }}>{label}</p>
      <p className="tabular mt-0.5 text-[17px] leading-tight font-semibold">{value}</p>
      <p className="text-[11px] text-muted">{unit}</p>
      <p className="tabular mt-1 text-[12px] font-semibold text-white/80">{pct} %</p>
    </div>
  )
}

function NutrientLine({ label, v, last }: { label: string; v?: number; last?: boolean }) {
  return (
    <div className={`flex min-h-11 items-center justify-between px-4 ${last ? '' : 'border-b border-sep'}`}>
      <span>{label}</span>
      <span className="tabular text-muted">{v === undefined ? '—' : `${fmt1(v)} g`}</span>
    </div>
  )
}
