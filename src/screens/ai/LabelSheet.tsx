import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { Chips } from '../../components/Chips'
import { FormField, parseNum, showNum } from '../../components/FormField'
import { Segmented } from '../../components/Group'
import { saveFood } from '../../db/foods'
import type { Nutrients } from '../../db/types'
import { readLabel, type LabelResult } from '../../lib/ai'
import { draftFromFood, type FoodDraft } from '../../lib/foodDraft'
import { fmt } from '../../lib/format'
import { kcalFromMacros } from '../../lib/nutrition'
import { AiBadge, AiErrorBox, Analyzing, FallbackNote, PhotoButton, useAiRun } from './AiParts'

type Step = { s: 'photo' } | { s: 'reading' } | { s: 'error'; error: unknown } | { s: 'review'; label: LabelResult }

const FIELDS: Array<{ key: keyof Nutrients; label: string; unit: string; dot?: string }> = [
  { key: 'kcal', label: 'Calories', unit: 'kcal', dot: 'var(--color-kcal)' },
  { key: 'protein', label: 'Protéines', unit: 'g', dot: 'var(--color-protein)' },
  { key: 'carbs', label: 'Glucides', unit: 'g', dot: 'var(--color-carbs)' },
  { key: 'sugars', label: 'dont sucres', unit: 'g' },
  { key: 'fat', label: 'Lipides', unit: 'g', dot: 'var(--color-fat)' },
  { key: 'satFat', label: 'dont saturés', unit: 'g' },
  { key: 'fiber', label: 'Fibres', unit: 'g', dot: 'var(--color-fiber)' },
  { key: 'salt', label: 'Sel', unit: 'g' },
]

type Values = Record<keyof Nutrients, string>
const toValues = (n: Nutrients): Values =>
  Object.fromEntries(FIELDS.map((f) => [f.key, showNum(n[f.key])])) as Values

interface Props {
  open: boolean
  /** Code-barres à rattacher (produit inconnu scanné). */
  barcode?: string
  onClose: () => void
  /** Aliment enregistré : ouvrir la fiche aliment. */
  onSaved: (d: FoodDraft) => void
  onSettings: () => void
  /** Photo déjà prise (bouton photo universel) : lecture lancée tout de suite. */
  initialPhoto?: File | null
}

/** Scanner une étiquette : photo du tableau nutritionnel → colonnes lues par l'IA → vérification → Mes aliments. */
export function LabelSheet({ open, barcode, onClose, onSaved, onSettings, initialPhoto }: Props) {
  const [step, setStep] = useState<Step>({ s: 'photo' })
  const [photo, setPhoto] = useState<File | null>(null)
  const [col, setCol] = useState(0)
  const [values, setValues] = useState<Values>(toValues({ kcal: 0, protein: 0, carbs: 0, fat: 0 }))
  const [basis, setBasis] = useState('100')
  const [name, setName] = useState('')
  const [brand, setBrand] = useState('')
  const [portion, setPortion] = useState('')
  // « Pour 1 portion » : plat entier (resto, livraison) dont on ne connaît pas le poids.
  const [perPortion, setPerPortion] = useState(false)
  const ai = useAiRun()

  useEffect(() => {
    if (!open) return
    setStep({ s: 'photo' }); setPhoto(null)
    if (initialPhoto) void read(initialPhoto)
  }, [open, initialPhoto]) // eslint-disable-line react-hooks/exhaustive-deps

  const read = async (f: File, preferLite = false) => {
    setPhoto(f)
    setStep({ s: 'reading' })
    const r = await ai.run((opts) => readLabel(f, opts), preferLite)
    if (!r) return // annulé
    try {
      if (!r.ok) throw r.error
      const label = r.value
      if (!label.columns.length) throw new Error('Aucune colonne de valeurs trouvée sur la photo')
      // Par défaut : la colonne « pour 100 g » si elle existe.
      const i = Math.max(0, label.columns.findIndex((c) => c.basisGrams === 100))
      setName(label.name ?? '')
      setBrand(label.brand ?? '')
      setPortion(showNum(label.servingGrams ?? (label.columns[i].basisGrams !== 100 ? label.columns[i].basisGrams ?? undefined : undefined)))
      pickColumn(label, i)
      setStep({ s: 'review', label })
    } catch (e) {
      setStep({ s: 'error', error: e })
    }
  }

  const pickColumn = (label: LabelResult, i: number) => {
    setCol(i)
    setValues(toValues(label.columns[i].values))
    setBasis(showNum(label.columns[i].basisGrams ?? undefined))
    setPerPortion(label.columns[i].basisGrams === null)
  }

  const basisG = parseNum(basis)
  const kcal = parseNum(values.kcal)
  const macros = { p: parseNum(values.protein) ?? 0, c: parseNum(values.carbs) ?? 0, f: parseNum(values.fat) ?? 0 }
  const kcalCheck = kcalFromMacros(macros.p, macros.c, macros.f)
  // Écart important entre kcal lues et kcal recalculées : probablement une erreur de lecture.
  const suspicious = kcal !== undefined && kcal > 20 && Math.abs(kcalCheck - kcal) / kcal > 0.2
  const valid = !!name.trim() && kcal !== undefined && (perPortion || !!basisG)

  const save = async () => {
    if (!valid) return
    // Pour 1 portion : les valeurs sont gardées telles quelles (convention « 1 portion = 100 g virtuels »).
    const f = perPortion ? 1 : 100 / basisG!
    const per100g = Object.fromEntries(
      FIELDS.map(({ key }) => [key, parseNum(values[key]) === undefined ? undefined : Math.round(parseNum(values[key])! * f * 100) / 100]),
    ) as unknown as Nutrients
    per100g.protein ??= 0; per100g.carbs ??= 0; per100g.fat ??= 0
    const grams = perPortion ? undefined : parseNum(portion)
    const food = await saveFood({
      name: name.trim(), brand: brand.trim() || undefined, barcode, source: 'ai', per100g,
      portions: grams ? [{ label: 'portion', plural: 'portions', grams }] : [], defaultGrams: grams,
      portionOnly: perPortion || undefined, favorite: 0, useCount: 0,
    })
    onClose()
    onSaved(draftFromFood(food))
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={<>Scanner une étiquette<AiBadge /></>} height="92dvh">
      <div className="pt-1">
        {step.s === 'photo' && (
          <div className="py-6">
            <div className="mx-auto mb-6 max-w-xs text-center text-[15px] leading-snug text-muted">
              Prends en photo le <span className="text-white">tableau des valeurs nutritionnelles</span>, bien à plat, net et en entier.
              {barcode && (
                <span className="mt-2 block">
                  Le code-barres <span className="tabular text-white">{barcode}</span> sera rattaché au produit.
                </span>
              )}
            </div>
            <PhotoButton label="Photographier l'étiquette" onPick={read} />
          </div>
        )}

        {step.s === 'reading' && (
          <Analyzing text="Lecture de l'étiquette…" status={ai.status} onCancel={() => { ai.cancel(); setStep({ s: 'photo' }) }} />
        )}

        {step.s === 'error' && (
          <div className="py-4">
            <AiErrorBox
              error={step.error}
              onRetry={() => (photo ? read(photo) : setStep({ s: 'photo' }))}
              onRetryLite={photo ? () => read(photo, true) : undefined}
              onSettings={() => { onClose(); onSettings() }}>
              <button onClick={() => setStep({ s: 'photo' })} className="pressable mt-1 min-h-11 w-full text-[15px] text-accent">
                Prendre une autre photo
              </button>
            </AiErrorBox>
          </div>
        )}

        {step.s === 'review' && (
          <>
            <FallbackNote model={ai.fallback} />
            <div className="overflow-hidden rounded-2xl bg-card">
              <FormField label="Nom" value={name} onChange={setName} placeholder="Requis" text />
              <FormField label="Marque" value={brand} onChange={setBrand} placeholder="Facultatif" text last />
            </div>

            {step.label.columns.length > 1 && (
              <>
                <p className="mt-5 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Colonne de l'étiquette</p>
                <Chips value={col} onChange={(i) => pickColumn(step.label, i)} options={step.label.columns.map((c, i) => ({ value: i, label: c.label }))} />
              </>
            )}

            <p className="mt-5 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Valeurs pour</p>
            <Segmented
              value={perPortion ? 'portion' : 'grams'}
              onChange={(v) => setPerPortion(v === 'portion')}
              options={[{ value: 'grams', label: 'Un poids en grammes' }, { value: 'portion', label: '1 portion' }]}
            />
            {perPortion && (
              <p className="mt-1.5 px-4 text-[13px] leading-snug text-muted">
                Pour un plat entier sans poids connu (resto, livraison, bowl…) : tu le noteras en portions.
              </p>
            )}

            <p className="mt-5 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Vérifie les valeurs</p>
            <div className="overflow-hidden rounded-2xl bg-card">
              {!perPortion && <FormField label="Valeurs pour" value={basis} onChange={setBasis} unit="g" placeholder="Requis" />}
              {FIELDS.map((f, i) => (
                <FormField
                  key={f.key}
                  label={f.label}
                  value={values[f.key]}
                  onChange={(v) => setValues({ ...values, [f.key]: v })}
                  unit={f.unit}
                  dot={f.dot}
                  placeholder="—"
                  last={i === FIELDS.length - 1}
                />
              ))}
            </div>
            {suspicious && (
              <p className="mt-1.5 px-4 text-[13px] leading-snug text-carbs">
                D'après les macros, on attendrait environ {fmt(kcalCheck)} kcal : vérifie les chiffres avec l'étiquette.
              </p>
            )}

            {!perPortion && (
              <div className="mt-5 overflow-hidden rounded-2xl bg-card">
                <FormField label="Portion habituelle" value={portion} onChange={setPortion} unit="g" placeholder="Facultatif" last />
              </div>
            )}
            <p className="mt-1.5 px-4 text-[13px] text-muted">
              {perPortion
                ? 'L’aliment sera enregistré dans Mes aliments avec l’unité « 1 portion ».'
                : 'L’aliment sera enregistré dans Mes aliments, avec ses valeurs pour 100 g.'}
            </p>

            <div className="sticky bottom-0 -mx-4 mt-4 bg-card2 px-4 pt-2 pb-1">
              <button onClick={save} disabled={!valid} className="pressable min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40">
                Enregistrer et continuer
              </button>
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  )
}
