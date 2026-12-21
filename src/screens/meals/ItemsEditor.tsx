/**
 * Liste d'aliments modifiable : quantité (stepper ou saisie), nom, valeurs pour 100 g,
 * suppression, remplacement par un aliment de la base. Sert à la photo IA, aux repas et aux recettes.
 */
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { FormField, parseNum, showNum } from '../../components/FormField'
import { IconChevronDown, IconClose, IconMinus, IconPlus } from '../../components/icons'
import { SourceBadge } from '../../components/SourceBadge'
import type { FoodSource, Nutrients, Portion, SavedMealItem, Usual } from '../../db/types'
import type { FoodDraft } from '../../lib/foodDraft'
import { fmt } from '../../lib/format'
import { scale } from '../../lib/nutrition'
import { MacroDots } from '../journal/EntryRow'
import { unitWord } from '../../lib/portions'
import { FoodPickerSheet } from './FoodPickerSheet'

export interface ItemRow {
  id: number
  name: string
  brand?: string
  source: FoodSource
  foodId?: number
  ciqualCode?: string
  recipeId?: number
  /** Quantité comptée en portions (1 portion = 100 g virtuels). */
  portionOnly?: boolean
  /** Unité naturelle de la quantité (« 2 œufs ») ; sinon grammes. */
  unit?: Portion
  /** Quantité saisie : en g, en unités (unit) ou en portions si portionOnly. */
  qtyText: string
  per100g: Nutrients
  /** Ligne tout juste créée à la main : on l'ouvre pour saisir ses valeurs. */
  fresh?: boolean
  /** Unité quittée (passage en grammes), pour pouvoir y revenir. */
  lastUnit?: Portion
}

let nextId = 1

/** Quantité en g (virtuels pour les portions). */
const unitOf = (r: Pick<ItemRow, 'portionOnly' | 'unit'>) => (r.portionOnly ? 100 : r.unit && !r.portionOnly ? r.unit.grams : 1)
export const rowGrams = (r: ItemRow) => Math.round((parseNum(r.qtyText) ?? 0) * unitOf(r) * 10) / 10

export const rowFromItem = (i: SavedMealItem): ItemRow => ({
  id: nextId++, name: i.name, brand: i.brand, source: i.source, foodId: i.foodId, ciqualCode: i.ciqualCode,
  recipeId: i.recipeId, portionOnly: i.portionOnly, per100g: i.per100g, unit: i.portionOnly ? undefined : i.unit,
  qtyText: showNum(i.portionOnly ? i.grams / 100 : i.unit ? Math.round((i.grams / i.unit.grams) * 100) / 100 : Math.round(i.grams)),
})

export const rowFromDraft = (d: FoodDraft, u: Usual): ItemRow =>
  rowFromItem({ ...d, grams: u.grams, unit: u.unit })

export const itemFromRow = (r: ItemRow): SavedMealItem => ({
  name: r.name.trim(), brand: r.brand, source: r.source, foodId: r.foodId, ciqualCode: r.ciqualCode,
  recipeId: r.recipeId, portionOnly: r.portionOnly, unit: r.portionOnly ? undefined : r.unit, grams: rowGrams(r), per100g: r.per100g,
})

/** Lignes complètes (nom et quantité). */
export const validRows = (rows: ItemRow[]) => rows.filter((r) => r.name.trim() && rowGrams(r) > 0)

const blankRow = (name = ''): ItemRow => ({
  id: nextId++, name, source: 'user', qtyText: '100', per100g: { kcal: 0, protein: 0, carbs: 0, fat: 0 }, fresh: true,
})

/**
 * Sélecteur d'aliment relié à une liste : ajoute une ligne, ou remplace une ligne existante
 * (en gardant sa quantité, utile pour corriger une estimation de l'IA par un aliment CIQUAL).
 * Le panneau renvoyé (`sheet`) doit être placé hors de tout autre panneau.
 */
export function useRowPicker(setRows: Dispatch<SetStateAction<ItemRow[]>>) {
  // undefined = fermé ; null = nouvelle ligne ; nombre = ligne à remplacer.
  const [target, setTarget] = useState<number | null | undefined>(undefined)
  const pick = (d: FoodDraft, u: Usual) => {
    setRows((rs) => {
      if (target == null) return [...rs, rowFromDraft(d, u)]
      return rs.map((r) => {
        if (r.id !== target) return r
        // Remplacement : on garde la quantité (et son unité) de la ligne d'origine.
        const keep = !r.portionOnly && !d.portionOnly && rowGrams(r) > 0
        return { ...rowFromDraft(d, keep ? { grams: rowGrams(r), unit: r.unit } : u), id: r.id }
      })
    })
    setTarget(undefined)
  }
  const manual = (name: string) => {
    setRows((rs) => [...rs, blankRow(name)])
    setTarget(undefined)
  }
  return {
    open: (id: number | null) => setTarget(id),
    sheet: (
      <FoodPickerSheet
        open={target !== undefined}
        title={target == null ? 'Ajouter un aliment' : 'Remplacer par…'}
        onClose={() => setTarget(undefined)}
        onPick={pick}
        onManual={target == null ? manual : undefined}
      />
    ),
  }
}

export function ItemsEditor({ rows, onChange, onPick }: {
  rows: ItemRow[]
  onChange: (rows: ItemRow[]) => void
  /** Ouvre le sélecteur : null pour ajouter, un id pour remplacer. Sans lui, « Ajouter » crée une ligne vide. */
  onPick?: (replaceId: number | null) => void
}) {
  const [editing, setEditing] = useState<number | null>(null)

  // Une ligne créée à la main s'ouvre directement pour saisir ses valeurs.
  useEffect(() => {
    const f = rows.find((r) => r.fresh)
    if (!f) return
    setEditing(f.id)
    onChange(rows.map((r) => (r.fresh ? { ...r, fresh: false } : r)))
  }, [rows, onChange])

  const update = (id: number, patch: Partial<ItemRow>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const bump = (r: ItemRow, dir: 1 | -1) => {
    const q = parseNum(r.qtyText) ?? 0
    const next = r.portionOnly || r.unit ? Math.max(0, Math.round(q * 2) / 2 + dir * 0.5) : Math.max(0, Math.round(q / 10) * 10 + dir * 10)
    update(r.id, { qtyText: showNum(next) })
  }
  /** Touche sur l'unité : passe de « 2 œufs » à « 120 g » (et inversement si une unité est connue). */
  const toggleUnit = (r: ItemRow, unit?: Portion) => {
    if (r.portionOnly) return
    const g = rowGrams(r)
    if (r.unit) update(r.id, { unit: undefined, lastUnit: r.unit, qtyText: showNum(Math.round(g)) })
    else if (unit) update(r.id, { unit, qtyText: showNum(Math.round((g / unit.grams) * 100) / 100) })
  }

  return (
    <>
      {rows.length > 0 && (
        <div className="overflow-hidden rounded-2xl bg-card">
          {rows.map((r, i) => {
            const t = scale(r.per100g, rowGrams(r))
            const open = editing === r.id
            return (
              <div key={r.id} className={i < rows.length - 1 ? 'border-b border-sep' : ''}>
                <div className="flex items-center gap-2 py-2 pr-2 pl-4">
                  <div className="min-w-0 flex-1">
                    <input
                      value={r.name}
                      onChange={(e) => update(r.id, { name: e.target.value })}
                      placeholder="Nom de l'aliment"
                      className="w-full bg-transparent text-[16px] outline-none placeholder:text-muted"
                    />
                    <button onClick={() => setEditing(open ? null : r.id)} className="mt-0.5 flex max-w-full items-center gap-2 overflow-hidden text-left whitespace-nowrap">
                      <span className="tabular text-[13px] font-semibold">{fmt(t.kcal)} kcal</span>
                      <MacroDots protein={t.protein} carbs={t.carbs} fat={t.fat} />
                      <IconChevronDown width={14} height={14} strokeWidth={2.4} className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                  </div>
                  <div className="flex items-center rounded-xl bg-white/6">
                    <button onClick={() => bump(r, -1)} aria-label="Moins" className="pressable grid size-9 place-items-center">
                      <IconMinus width={16} height={16} strokeWidth={2.4} />
                    </button>
                    <input
                      value={r.qtyText}
                      onChange={(e) => update(r.id, { qtyText: e.target.value.replace(/[^\d.,]/g, '') })}
                      onFocus={(e) => e.currentTarget.select()}
                      inputMode="decimal"
                      aria-label={r.portionOnly ? 'Nombre de portions' : r.unit ? `Nombre de ${r.unit.plural ?? r.unit.label}` : 'Quantité en grammes'}
                      className="tabular w-11 bg-transparent text-center font-semibold outline-none"
                    />
                    <button
                      onClick={() => toggleUnit(r, r.lastUnit)}
                      className="-ml-1 max-w-[68px] truncate pr-0.5 text-[13px] text-muted"
                      aria-label={r.unit ? 'Passer en grammes' : 'Changer d’unité'}
                    >
                      {r.portionOnly ? 'p.' : r.unit ? unitWord(r.unit, parseNum(r.qtyText) ?? 0) : 'g'}
                    </button>
                    <button onClick={() => bump(r, 1)} aria-label="Plus" className="pressable grid size-9 place-items-center">
                      <IconPlus width={16} height={16} strokeWidth={2.4} />
                    </button>
                  </div>
                  <button
                    onClick={() => onChange(rows.filter((x) => x.id !== r.id))}
                    aria-label={`Retirer ${r.name}`}
                    className="pressable grid size-9 shrink-0 place-items-center text-muted"
                  >
                    <IconClose width={18} height={18} strokeWidth={2.2} />
                  </button>
                </div>
                {open && (
                  <div className="mx-4 mb-3">
                    <div className="mb-2 flex items-center gap-2 text-[13px] text-muted">
                      <SourceBadge source={r.source} />
                      {r.brand && <span className="truncate">{r.brand}</span>}
                    </div>
                    <Per100Editor row={r} onChange={(per100g) => update(r.id, { per100g })} />
                    {onPick && (
                      <button onClick={() => onPick(r.id)} className="pressable mt-2 min-h-11 w-full rounded-xl bg-white/6 text-[15px] font-medium text-accent">
                        Remplacer par un aliment de la base
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      <button
        onClick={() => (onPick ? onPick(null) : onChange([...rows, blankRow()]))}
        className="pressable mt-2 flex min-h-11 items-center gap-1.5 px-2 text-[16px] font-medium text-accent"
      >
        <IconPlus width={18} height={18} strokeWidth={2.4} /> Ajouter un aliment
      </button>
    </>
  )
}

/** Valeurs pour 100 g (ou pour une portion) d'une ligne, modifiables. */
function Per100Editor({ row, onChange }: { row: ItemRow; onChange: (n: Nutrients) => void }) {
  type K = 'kcal' | 'protein' | 'carbs' | 'fat'
  // Texte saisi gardé tel quel (« 12, » en cours de frappe), converti en nombre à chaque changement.
  const [txt, setTxt] = useState<Record<K, string>>({
    kcal: showNum(row.per100g.kcal), protein: showNum(row.per100g.protein),
    carbs: showNum(row.per100g.carbs), fat: showNum(row.per100g.fat),
  })
  // Valeurs remplacées (aliment de la base choisi) : on resynchronise l'affichage.
  useEffect(() => {
    setTxt({
      kcal: showNum(row.per100g.kcal), protein: showNum(row.per100g.protein),
      carbs: showNum(row.per100g.carbs), fat: showNum(row.per100g.fat),
    })
  }, [row.name, row.source]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: K) => (v: string) => {
    setTxt((t) => ({ ...t, [k]: v }))
    onChange({ ...row.per100g, [k]: parseNum(v) ?? 0 })
  }
  return (
    <div className="overflow-hidden rounded-xl bg-white/5">
      <p className="px-4 pt-2 text-[12px] font-medium tracking-wide text-muted uppercase">{row.portionOnly ? 'Pour 1 portion' : 'Pour 100 g'}</p>
      <FormField label="Calories" unit="kcal" value={txt.kcal} onChange={set('kcal')} dot="var(--color-kcal)" />
      <FormField label="Protéines" unit="g" value={txt.protein} onChange={set('protein')} dot="var(--color-protein)" />
      <FormField label="Glucides" unit="g" value={txt.carbs} onChange={set('carbs')} dot="var(--color-carbs)" />
      <FormField label="Lipides" unit="g" value={txt.fat} onChange={set('fat')} dot="var(--color-fat)" last />
    </div>
  )
}
