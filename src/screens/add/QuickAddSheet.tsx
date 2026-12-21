import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { Chips } from '../../components/Chips'
import { Switch } from '../../components/Switch'
import { db } from '../../db/db'
import { addEntry } from '../../db/journal'
import type { DayKey, MealSlot, Nutrients } from '../../db/types'
import { fmt } from '../../lib/format'
import { MEAL_ORDER, MEAL_SHORT, MEAL_TO } from '../../lib/meals'
import { kcalFromMacros } from '../../lib/nutrition'
import { showToast } from '../../lib/toast'

const num = (s: string) => {
  const n = Number(s.replace(',', '.'))
  return s.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : undefined
}

/** Valeurs pour 100 g à partir des valeurs d'une portion de `grams` g. */
function per100From(v: Nutrients, grams: number): Nutrients {
  const f = 100 / grams
  return { kcal: v.kcal * f, protein: v.protein * f, carbs: v.carbs * f, fat: v.fat * f }
}

/** Produit scanné mais inconnu : il sera créé dans Mes aliments avec son code-barres. */
export interface NewProduct {
  barcode: string
  name?: string
  brand?: string
}

/**
 * Ajout rapide : kcal et macros saisis à la main, sans chercher d'aliment.
 * Avec `product`, sert à créer un produit scanné inconnu (enregistré avec son code-barres).
 */
export function QuickAddSheet({ open, date, meal: initialMeal, product, onClose, onAdded }: {
  open: boolean
  date: DayKey
  meal: MealSlot
  product?: NewProduct | null
  onClose: () => void
  onAdded: () => void
}) {
  const [name, setName] = useState('')
  const [kcal, setKcal] = useState('')
  const [p, setP] = useState('')
  const [c, setC] = useState('')
  const [f, setF] = useState('')
  const [weight, setWeight] = useState('')
  const [saveFood, setSaveFood] = useState(false)
  const [meal, setMeal] = useState(initialMeal)

  // Formulaire vierge à chaque ouverture.
  useEffect(() => {
    if (!open) return
    setName(product?.name ?? ''); setKcal(''); setP(''); setC(''); setF('')
    setWeight(product ? '100' : ''); setSaveFood(!!product); setMeal(initialMeal)
  }, [open, initialMeal, product])

  const macros = { protein: num(p) ?? 0, carbs: num(c) ?? 0, fat: num(f) ?? 0 }
  const fromMacros = kcalFromMacros(macros.protein, macros.carbs, macros.fat)
  // kcal vides → on les calcule d'après les macros.
  const kcalValue = num(kcal) ?? (fromMacros > 0 ? fromMacros : undefined)
  const grams = num(weight)
  const valid = kcalValue !== undefined && (!saveFood || (grams !== undefined && grams > 0))

  const submit = async () => {
    if (!valid) return
    const label = name.trim() || 'Ajout rapide'
    const values: Nutrients = { kcal: kcalValue!, ...macros }
    if (grams && grams > 0) {
      const per100g = per100From(values, grams)
      let foodId: number | undefined
      if (saveFood) {
        foodId = (await db.foods.add({
          name: label, brand: product?.brand, barcode: product?.barcode, source: 'user', per100g,
          portions: product ? [] : [{ label: 'portion', plural: 'portions', grams }],
          defaultGrams: grams, favorite: 0, useCount: 0,
        })) as number
      }
      await addEntry({ date, meal, name: label, brand: product?.brand, source: 'user', foodId, grams, per100g })
    } else {
      // Sans poids : l'entrée se compte en portions (voir Entry.portionOnly).
      await addEntry({ date, meal, name: label, source: 'user', grams: 100, per100g: values, portionOnly: true })
    }
    showToast(`Ajouté ${MEAL_TO[meal]}`)
    onClose()
    onAdded()
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={product ? 'Nouveau produit' : 'Ajout rapide'}>
      <div className="pt-1">
        {product && (
          <p className="mb-3 rounded-xl bg-white/6 px-4 py-2.5 text-[14px] leading-snug text-muted">
            Recopie les valeurs de l'étiquette (en général « pour 100 g »). Le produit sera enregistré dans Mes aliments
            avec le code <span className="tabular text-white">{product.barcode}</span>.
          </p>
        )}
        <Chips value={meal} onChange={setMeal} options={MEAL_ORDER.map((m) => ({ value: m, label: MEAL_SHORT[m] }))} />

        <div className="mt-4 overflow-hidden rounded-2xl bg-card">
          <Field label="Nom" value={name} onChange={setName} placeholder="Facultatif" text />
          <Field
            label="Calories"
            unit="kcal"
            value={kcal}
            onChange={setKcal}
            dot="var(--color-kcal)"
            placeholder={fromMacros > 0 ? fmt(fromMacros) : '0'}
          />
          <Field label="Protéines" unit="g" value={p} onChange={setP} dot="var(--color-protein)" />
          <Field label="Glucides" unit="g" value={c} onChange={setC} dot="var(--color-carbs)" />
          <Field label="Lipides" unit="g" value={f} onChange={setF} dot="var(--color-fat)" last />
        </div>
        {num(kcal) === undefined && fromMacros > 0 && (
          <p className="mt-1.5 px-4 text-[13px] text-muted">Calories calculées d'après les macros : {fmt(fromMacros)} kcal.</p>
        )}

        <div className="mt-5 overflow-hidden rounded-2xl bg-card">
          {!product && (
            <>
              <div className="flex min-h-11 items-center gap-3 px-4 py-2">
                <span className="flex-1 text-[16px]">Enregistrer dans Mes aliments</span>
                <Switch label="Enregistrer dans Mes aliments" checked={saveFood} onChange={setSaveFood} />
              </div>
              <div className="h-px bg-sep" />
            </>
          )}
          <Field
            label={product ? 'Valeurs pour' : 'Poids de la portion'}
            unit="g"
            value={weight}
            onChange={setWeight}
            placeholder={saveFood ? 'Requis' : 'Facultatif'}
            last
          />
        </div>
        <p className="mt-1.5 px-4 text-[13px] leading-snug text-muted">
          {product
            ? "Tu choisiras ensuite la quantité mangée. L'entrée ajoutée maintenant correspond à ce poids."
            : 'Avec le poids, les valeurs pour 100 g sont calculées et tu pourras modifier la quantité en grammes.'}
        </p>

        <button
          onClick={submit}
          disabled={!valid}
          className="pressable mt-5 mb-1 min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40"
        >
          Ajouter {kcalValue !== undefined ? `· ${fmt(kcalValue)} kcal` : ''}
        </button>
      </div>
    </BottomSheet>
  )
}

function Field({ label, unit, value, onChange, placeholder = '0', dot, text, last }: {
  label: string
  unit?: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  dot?: string
  text?: boolean
  last?: boolean
}) {
  return (
    <label className={`flex min-h-11 items-center gap-3 px-4 py-1.5 ${last ? '' : 'border-b border-sep'}`}>
      {dot && <span className="size-2.5 shrink-0 rounded-full" style={{ background: dot }} />}
      <span className="shrink-0 text-[16px]">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(text ? e.target.value : e.target.value.replace(/[^\d.,]/g, ''))}
        placeholder={placeholder}
        inputMode={text ? 'text' : 'decimal'}
        enterKeyHint="next"
        className="tabular min-w-0 flex-1 bg-transparent text-right font-semibold outline-none placeholder:font-normal placeholder:text-muted/60"
      />
      {unit && <span className="w-8 text-[15px] text-muted">{unit}</span>}
    </label>
  )
}
