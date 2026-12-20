import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { FormField } from '../../components/FormField'
import { saveMeal } from '../../db/meals'
import type { SavedMeal, SavedMealItem } from '../../db/types'
import { fmt } from '../../lib/format'
import { scale, sumNutrients } from '../../lib/nutrition'
import { showToast } from '../../lib/toast'
import { MacroDots } from '../journal/EntryRow'
import { itemFromRow, ItemsEditor, rowFromItem, rowGrams, useRowPicker, validRows, type ItemRow } from './ItemsEditor'

/** Ce que l'éditeur ouvre : un repas existant, ou un nouveau (vide ou pré-rempli depuis le journal). */
export type MealDraft = { meal?: SavedMeal; items?: SavedMealItem[]; name?: string }

/** Créer ou modifier un repas enregistré : nom + liste d'aliments. */
export function MealEditorSheet({ draft, onClose, onSaved }: {
  draft: MealDraft | null
  onClose: () => void
  onSaved?: (m: SavedMeal) => void
}) {
  const [name, setName] = useState('')
  const [rows, setRows] = useState<ItemRow[]>([])
  const picker = useRowPicker(setRows)

  useEffect(() => {
    if (!draft) return
    setName(draft.meal?.name ?? draft.name ?? '')
    setRows((draft.meal?.items ?? draft.items ?? []).map(rowFromItem))
  }, [draft])

  const valid = validRows(rows)
  const totals = sumNutrients(valid.map((r) => scale(r.per100g, rowGrams(r))))
  const canSave = !!name.trim() && valid.length > 0

  const save = async () => {
    if (!canSave) return
    const m = await saveMeal({ id: draft?.meal?.id, name: name.trim(), items: valid.map(itemFromRow) })
    showToast(draft?.meal ? 'Repas modifié' : `Repas « ${m.name} » enregistré`)
    onClose()
    onSaved?.(m)
  }

  return (
    <>
      <BottomSheet open={!!draft} onClose={onClose} title={draft?.meal ? 'Modifier le repas' : 'Nouveau repas'} height="92dvh">
        <div className="pt-1">
          <div className="overflow-hidden rounded-2xl bg-card">
            <FormField label="Nom" value={name} onChange={setName} placeholder="Ex. : Petit-déj protéiné" text last autoFocus={!draft?.meal} />
          </div>
          <p className="mt-5 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Aliments</p>
          <ItemsEditor rows={rows} onChange={setRows} onPick={picker.open} />

          <div className="sticky bottom-0 -mx-4 mt-4 bg-card2 px-4 pt-3 pb-1">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="tabular text-[17px] font-semibold">{fmt(totals.kcal)} kcal</span>
              <MacroDots protein={totals.protein} carbs={totals.carbs} fat={totals.fat} />
            </div>
            <button onClick={save} disabled={!canSave} className="pressable min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40">
              {name.trim() ? 'Enregistrer le repas' : 'Donne un nom au repas'}
            </button>
          </div>
        </div>
      </BottomSheet>
      {picker.sheet}
    </>
  )
}
