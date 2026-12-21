import { useLiveQuery } from 'dexie-react-hooks'
import { BottomSheet } from '../../components/BottomSheet'
import { db } from '../../db/db'
import { addEntry, deleteEntries } from '../../db/journal'
import type { DayKey, MealSlot, Nutrients } from '../../db/types'
import { fmt } from '../../lib/format'
import { MEAL_TO } from '../../lib/meals'
import { showToast } from '../../lib/toast'

/** Boissons alcoolisées courantes, valeurs habituelles par verre. */
export const DRINKS: Array<{ name: string; emoji: string; sub: string; per: Nutrients }> = [
  { name: 'Bière 25 cl', emoji: '🍺', sub: 'demi', per: { kcal: 105, protein: 0.9, carbs: 9, fat: 0 } },
  { name: 'Bière 33 cl', emoji: '🍺', sub: 'bouteille', per: { kcal: 140, protein: 1.2, carbs: 12, fat: 0 } },
  { name: 'Bière 50 cl', emoji: '🍺', sub: 'grande', per: { kcal: 210, protein: 1.8, carbs: 18, fat: 0 } },
  { name: 'Pinte', emoji: '🍺', sub: '56,8 cl', per: { kcal: 240, protein: 2, carbs: 20, fat: 0 } },
  { name: 'Verre de vin', emoji: '🍷', sub: '12 cl', per: { kcal: 85, protein: 0.1, carbs: 2, fat: 0 } },
  { name: 'Champagne', emoji: '🥂', sub: 'coupe 12 cl', per: { kcal: 90, protein: 0.2, carbs: 1.5, fat: 0 } },
  { name: 'Cocktail', emoji: '🍹', sub: 'mojito, spritz…', per: { kcal: 190, protein: 0, carbs: 18, fat: 0 } },
  { name: 'Shot', emoji: '🥃', sub: '4 cl', per: { kcal: 90, protein: 0, carbs: 0, fat: 0 } },
]

/** Alcool en un tap : chaque tap ajoute un verre au journal. */
export function AlcoholSheet({ open, date, meal, onClose }: { open: boolean; date: DayKey; meal: MealSlot; onClose: () => void }) {
  const today = useLiveQuery(() => db.entries.where('date').equals(date).filter((e) => !!e.alcohol).toArray(), [date])
  const glasses = (today ?? []).reduce((s, e) => s + e.grams / 100, 0)
  const kcal = (today ?? []).reduce((s, e) => s + e.totals.kcal, 0)

  const add = async (d: (typeof DRINKS)[number]) => {
    const id = await addEntry({
      date, meal, name: d.name, source: 'user', grams: 100, portionOnly: true, alcohol: true,
      unit: { label: 'verre', plural: 'verres', grams: 100 }, per100g: d.per,
    })
    showToast(`${d.name} ajouté ${MEAL_TO[meal]}`, { label: 'Annuler', run: () => deleteEntries([id]).then(() => undefined) })
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Alcool">
      <div className="pt-1 pb-2">
        <div className="grid grid-cols-2 gap-2">
          {DRINKS.map((d) => (
            <button key={d.name} onClick={() => add(d)} className="pressable flex min-h-[64px] items-center gap-2.5 rounded-2xl bg-card px-3 text-left">
              <span className="text-[24px]">{d.emoji}</span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block text-[15px] font-semibold">{d.name}</span>
                <span className="block text-[12px] text-muted">{d.sub} · {fmt(d.per.kcal)} kcal</span>
              </span>
            </button>
          ))}
        </div>
        <p className="tabular mt-3 text-center text-[14px] text-muted">
          {glasses > 0 ? `Ce jour-là : ${fmt(glasses)} verre${glasses > 1 ? 's' : ''} · ${fmt(kcal)} kcal` : 'Chaque tap ajoute un verre.'}
        </p>
        <button onClick={onClose} className="pressable mt-3 min-h-[52px] w-full rounded-2xl bg-white/8 text-[17px] font-semibold">Terminé</button>
      </div>
    </BottomSheet>
  )
}
