import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { Chips } from '../../components/Chips'
import { DateChips } from '../../components/DateChips'
import { IconChevronDown } from '../../components/icons'
import { SourceBadge } from '../../components/SourceBadge'
import { deleteEntries } from '../../db/journal'
import { addItemsToJournal, deleteMeal, itemsTotals } from '../../db/meals'
import type { DayKey, MealSlot, SavedMeal } from '../../db/types'
import { fmt } from '../../lib/format'
import { MEAL_ORDER, MEAL_SHORT, MEAL_TO } from '../../lib/meals'
import { scale } from '../../lib/nutrition'
import { showToast } from '../../lib/toast'
import { Label, NutrientTiles } from '../add/FoodSheet'
import { quantityLabel } from '../journal/EntryRow'

/** Fiche d'un repas enregistré : aliments, totaux, moment, dates, « Tout ajouter ». */
export function MealSheet({ meal, date, slot, onClose, onAdded, onEdit }: {
  meal: SavedMeal | null
  date: DayKey
  slot: MealSlot
  onClose: () => void
  onAdded: () => void
  onEdit: (m: SavedMeal) => void
}) {
  // On garde le dernier contenu pendant l'animation de fermeture.
  const [last, setLast] = useState(meal)
  useEffect(() => { if (meal) setLast(meal) }, [meal])
  return (
    <BottomSheet open={!!meal} onClose={onClose}>
      {last && <Body key={last.id} meal={last} date={date} initialSlot={slot} onClose={onClose} onAdded={onAdded} onEdit={onEdit} />}
    </BottomSheet>
  )
}

function Body({ meal, date, initialSlot, onClose, onAdded, onEdit }: {
  meal: SavedMeal
  date: DayKey
  initialSlot: MealSlot
  onClose: () => void
  onAdded: () => void
  onEdit: (m: SavedMeal) => void
}) {
  const [slot, setSlot] = useState(initialSlot)
  const [dates, setDates] = useState<DayKey[]>([date])
  const [list, setList] = useState(true)
  const totals = itemsTotals(meal.items)
  const n = meal.items.length

  const addAll = async () => {
    const ids = await addItemsToJournal(meal.items, dates, slot)
    showToast(dates.length > 1 ? `${meal.name} ajouté sur ${dates.length} jours` : `${meal.name} ajouté ${MEAL_TO[slot]}`, {
      label: 'Annuler',
      run: () => deleteEntries(ids).then(() => undefined),
    })
    onClose()
    onAdded()
  }

  const remove = async () => {
    if (!confirm(`Supprimer le repas « ${meal.name} » ? Ton journal n'est pas modifié.`)) return
    await deleteMeal(meal.id!)
    onClose()
    showToast('Repas supprimé')
  }

  return (
    <div className="pt-2">
      <h2 className="text-[22px] leading-tight font-bold">{meal.name}</h2>
      <p className="mt-1 text-[15px] text-muted">
        Repas enregistré · {n} aliment{n > 1 ? 's' : ''}
      </p>

      <button onClick={() => setList(!list)} className="pressable mt-4 flex min-h-11 w-full items-center justify-between px-1 text-[15px] font-medium">
        <span>Aliments</span>
        <IconChevronDown width={18} height={18} strokeWidth={2.4} className={`text-muted transition-transform ${list ? 'rotate-180' : ''}`} />
      </button>
      {list && (
        <div className="animate-fade-in overflow-hidden rounded-2xl bg-card">
          {meal.items.map((i, k) => (
            <div key={k} className={`flex min-h-[52px] items-center gap-3 px-4 py-2 ${k < n - 1 ? 'border-b border-sep' : ''}`}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[16px]">{i.name}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted">
                  <span className="tabular">{quantityLabel(i)}</span>
                  <SourceBadge source={i.source} />
                </p>
              </div>
              <span className="tabular text-[15px] font-semibold">{fmt(scale(i.per100g, i.grams).kcal)}</span>
            </div>
          ))}
        </div>
      )}

      <NutrientTiles totals={totals} date={date} />

      <Label>Moment</Label>
      <Chips value={slot} onChange={setSlot} options={MEAL_ORDER.map((m) => ({ value: m, label: MEAL_SHORT[m] }))} />

      <Label>Ajouter à plusieurs dates</Label>
      <DateChips base={date} value={dates} onChange={setDates} />

      <div className="sticky bottom-0 -mx-4 mt-4 bg-card2 px-4 pt-2 pb-1">
        <button onClick={addAll} disabled={!n} className="pressable min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40">
          Tout ajouter ({n} aliment{n > 1 ? 's' : ''}){dates.length > 1 ? ` · ${dates.length} jours` : ''}
        </button>
        <div className="flex">
          <button onClick={() => { onClose(); onEdit(meal) }} className="pressable mt-1 min-h-11 flex-1 text-[15px] text-accent">
            Modifier
          </button>
          <button onClick={remove} className="pressable mt-1 min-h-11 flex-1 text-[15px] text-fat">
            Supprimer
          </button>
        </div>
      </div>
    </div>
  )
}
