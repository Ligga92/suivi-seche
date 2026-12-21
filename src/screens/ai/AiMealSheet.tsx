import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { Chips } from '../../components/Chips'
import { Segmented } from '../../components/Group'
import { addEntry } from '../../db/journal'
import type { DayKey, MealSlot } from '../../db/types'
import { analyzeDescription, analyzePlate } from '../../lib/ai'
import { fmt } from '../../lib/format'
import { MEAL_ORDER, MEAL_SHORT, MEAL_TO } from '../../lib/meals'
import { scale, sumNutrients } from '../../lib/nutrition'
import { showToast } from '../../lib/toast'
import { MacroDots } from '../journal/EntryRow'
import { itemFromRow, ItemsEditor, rowFromItem, rowGrams, useRowPicker, validRows, type ItemRow } from '../meals/ItemsEditor'
import { AiBadge, AiErrorBox, Analyzing, FallbackNote, PhotoButton, useAiRun } from './AiParts'

export type AiMode = 'photo' | 'text'
type Step = { s: 'input' } | { s: 'analyzing' } | { s: 'error'; error: unknown } | { s: 'review' }


interface Props {
  open: boolean
  initialMode: AiMode
  date: DayKey
  meal: MealSlot
  onMealChange: (m: MealSlot) => void
  onClose: () => void
  onAdded: () => void
  onSettings: () => void
  /** Photo déjà prise (bouton photo universel). */
  initialPhoto?: File | null
}

/** Photo IA (assiette) et « Décrire mon repas » : estimation par l'IA, puis ajustement ligne par ligne. */
export function AiMealSheet({ open, initialMode, date, meal, onMealChange, onClose, onAdded, onSettings, initialPhoto }: Props) {
  const [mode, setMode] = useState<AiMode>(initialMode)
  const [step, setStep] = useState<Step>({ s: 'input' })
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [text, setText] = useState('')
  const [rows, setRows] = useState<ItemRow[]>([])
  const picker = useRowPicker(setRows)
  const ai = useAiRun()

  // Remise à zéro à chaque ouverture.
  useEffect(() => {
    if (!open) return
    setMode(initialPhoto ? 'photo' : initialMode); setStep({ s: 'input' }); setPhoto(initialPhoto ?? null); setNote(''); setText(''); setRows([])
  }, [open, initialMode, initialPhoto])

  // Aperçu de la photo choisie.
  useEffect(() => {
    if (!photo) return setPreview(null)
    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  const analyze = async (preferLite = false) => {
    setStep({ s: 'analyzing' })
    const r = await ai.run((opts) => (mode === 'photo' ? analyzePlate(photo!, note, opts) : analyzeDescription(text, opts)), preferLite)
    if (!r) return // annulé
    try {
      if (!r.ok) throw r.error
      const items = r.value
      if (!items.length) throw new Error('Aucun aliment reconnu')
      setRows(items.map((i) => rowFromItem({ ...i, source: 'ai' })))
      setStep({ s: 'review' })
    } catch (e) {
      setStep({ s: 'error', error: e })
    }
  }

  const valid = validRows(rows)
  const totals = sumNutrients(valid.map((r) => scale(r.per100g, rowGrams(r))))

  const addAll = async () => {
    for (const r of valid) await addEntry({ ...itemFromRow(r), date, meal })
    showToast(`${valid.length} aliment${valid.length > 1 ? 's' : ''} ajouté${valid.length > 1 ? 's' : ''} ${MEAL_TO[meal]}`)
    onClose()
    onAdded()
  }

  const canAnalyze = mode === 'photo' ? !!photo : text.trim().length >= 3

  return (
    <>
    <BottomSheet open={open} onClose={onClose} title={<>{mode === 'photo' ? 'Photo de mon repas' : 'Décrire mon repas'}<AiBadge /></>} height="92dvh">
      <div className="pt-1">
        {step.s === 'input' && (
          <>
            <div className="flex justify-center">
              <Segmented value={mode} onChange={setMode} options={[{ value: 'photo', label: 'Photo' }, { value: 'text', label: 'Texte' }]} />
            </div>

            {mode === 'photo' ? (
              <div className="mt-4">
                {preview ? (
                  <img src={preview} alt="Ton assiette" className="mb-3 max-h-[38vh] w-full rounded-2xl object-cover" />
                ) : (
                  <p className="mx-auto mb-5 max-w-xs text-center text-[15px] leading-snug text-muted">
                    Prends ton assiette en photo, de haut, avec tout le repas visible.
                  </p>
                )}
                <PhotoButton label={photo ? 'Changer de photo' : 'Prendre une photo'} onPick={setPhoto} secondary={!!photo} />
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  placeholder="Précision facultative : « cuit à l'huile d'olive », « environ 200 g de riz »…"
                  className="mt-3 w-full resize-none rounded-2xl bg-card p-4 leading-snug outline-none placeholder:text-muted"
                />
              </div>
            ) : (
              <div className="mt-4">
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={5}
                  autoFocus
                  placeholder="Ex. : 150 g de blanc de poulet, 200 g de riz basmati cuit, une cuillère d'huile d'olive et des haricots verts."
                  className="w-full resize-none rounded-2xl bg-card p-4 leading-snug outline-none placeholder:text-muted"
                />
                <p className="mt-1.5 px-4 text-[13px] text-muted">Astuce : utilise le micro du clavier pour dicter.</p>
              </div>
            )}

            <button
              onClick={() => analyze()}
              disabled={!canAnalyze}
              className="pressable mt-4 min-h-[52px] w-full rounded-2xl bg-fiber text-[17px] font-semibold text-white disabled:opacity-40"
            >
              Analyser
            </button>
          </>
        )}

        {step.s === 'analyzing' && (
          <Analyzing
            text={mode === 'photo' ? 'Analyse de ton assiette…' : 'Analyse de ton repas…'}
            status={ai.status}
            onCancel={() => { ai.cancel(); setStep({ s: 'input' }) }}
          />
        )}

        {step.s === 'error' && (
          <div className="py-4">
            <AiErrorBox error={step.error} onRetry={() => analyze()} onRetryLite={() => analyze(true)} onSettings={() => { onClose(); onSettings() }}>
              <button onClick={() => setStep({ s: 'input' })} className="pressable mt-1 min-h-11 w-full text-[15px] text-accent">
                Modifier {mode === 'photo' ? 'la photo' : 'la description'}
              </button>
            </AiErrorBox>
          </div>
        )}

        {step.s === 'review' && (
          <>
            <FallbackNote model={ai.fallback} />
            <p className="mb-3 text-[14px] leading-snug text-muted">
              Estimation de l'IA : ajuste les quantités, supprime ou ajoute des lignes avant de valider.
            </p>
            <ItemsEditor rows={rows} onChange={setRows} onPick={picker.open} />

            <p className="mt-4 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Moment</p>
            <Chips value={meal} onChange={onMealChange} options={MEAL_ORDER.map((m) => ({ value: m, label: MEAL_SHORT[m] }))} />

            <div className="sticky bottom-0 -mx-4 mt-4 bg-card2 px-4 pt-3 pb-1">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="tabular text-[17px] font-semibold">{fmt(totals.kcal)} kcal</span>
                <MacroDots protein={totals.protein} carbs={totals.carbs} fat={totals.fat} />
              </div>
              <button onClick={addAll} disabled={!valid.length} className="pressable min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40">
                Tout ajouter ({valid.length} aliment{valid.length > 1 ? 's' : ''})
              </button>
            </div>
          </>
        )}
      </div>
    </BottomSheet>
    {picker.sheet}
    </>
  )
}
