import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { Chips } from '../../components/Chips'
import { FormField, parseNum, showNum } from '../../components/FormField'
import { IconChevronDown, IconClose, IconMinus, IconPlus } from '../../components/icons'
import { Segmented } from '../../components/Group'
import { addEntry } from '../../db/journal'
import type { DayKey, MealSlot } from '../../db/types'
import { analyzeDescription, analyzePlate, type MealItem } from '../../lib/ai'
import { fmt } from '../../lib/format'
import { MEAL_ORDER, MEAL_SHORT, MEAL_TO } from '../../lib/meals'
import { scale, sumNutrients } from '../../lib/nutrition'
import { showToast } from '../../lib/toast'
import { MacroDots } from '../journal/EntryRow'
import { AiBadge, AiErrorBox, Analyzing, FallbackNote, PhotoButton, useAiRun } from './AiParts'

export type AiMode = 'photo' | 'text'
type Step = { s: 'input' } | { s: 'analyzing' } | { s: 'error'; error: unknown } | { s: 'review' }

/** Ligne modifiable : quantité en texte (saisie libre) et valeurs pour 100 g. */
interface Row extends MealItem {
  id: number
  gramsText: string
}

interface Props {
  open: boolean
  initialMode: AiMode
  date: DayKey
  meal: MealSlot
  onMealChange: (m: MealSlot) => void
  onClose: () => void
  onAdded: () => void
  onSettings: () => void
}

let nextId = 1

/** Photo IA (assiette) et « Décrire mon repas » : estimation par Gemini, puis ajustement ligne par ligne. */
export function AiMealSheet({ open, initialMode, date, meal, onMealChange, onClose, onAdded, onSettings }: Props) {
  const [mode, setMode] = useState<AiMode>(initialMode)
  const [step, setStep] = useState<Step>({ s: 'input' })
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [text, setText] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [editing, setEditing] = useState<number | null>(null)
  const ai = useAiRun()

  // Remise à zéro à chaque ouverture.
  useEffect(() => {
    if (!open) return
    setMode(initialMode); setStep({ s: 'input' }); setPhoto(null); setNote(''); setText(''); setRows([]); setEditing(null)
  }, [open, initialMode])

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
      setRows(items.map((i) => ({ ...i, id: nextId++, gramsText: showNum(i.grams) })))
      setStep({ s: 'review' })
    } catch (e) {
      setStep({ s: 'error', error: e })
    }
  }

  const update = (id: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const gramsOf = (r: Row) => parseNum(r.gramsText) ?? 0
  const bump = (r: Row, dir: 1 | -1) => {
    const g = Math.max(0, Math.round(gramsOf(r) / 10) * 10 + dir * 10)
    update(r.id, { gramsText: showNum(g) })
  }
  const addRow = () => {
    const id = nextId++
    setRows((rs) => [...rs, { id, name: '', grams: 100, gramsText: '100', per100g: { kcal: 0, protein: 0, carbs: 0, fat: 0 } }])
    setEditing(id)
  }

  const valid = rows.filter((r) => r.name.trim() && gramsOf(r) > 0)
  const totals = sumNutrients(valid.map((r) => scale(r.per100g, gramsOf(r))))

  const addAll = async () => {
    for (const r of valid) {
      await addEntry({ date, meal, name: r.name.trim(), source: 'ai', grams: gramsOf(r), per100g: r.per100g })
    }
    showToast(`${valid.length} aliment${valid.length > 1 ? 's' : ''} ajouté${valid.length > 1 ? 's' : ''} ${MEAL_TO[meal]}`)
    onClose()
    onAdded()
  }

  const canAnalyze = mode === 'photo' ? !!photo : text.trim().length >= 3

  return (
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
            <div className="overflow-hidden rounded-2xl bg-card">
              {rows.map((r, i) => {
                const t = scale(r.per100g, gramsOf(r))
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
                        <button onClick={() => setEditing(open ? null : r.id)} className="mt-0.5 flex items-center gap-2 text-left">
                          <span className="tabular text-[13px] font-semibold">{fmt(t.kcal)} kcal</span>
                          <MacroDots protein={t.protein} carbs={t.carbs} fat={t.fat} />
                          <IconChevronDown width={14} height={14} strokeWidth={2.4} className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
                        </button>
                      </div>
                      <div className="flex items-center rounded-xl bg-white/6">
                        <button onClick={() => bump(r, -1)} aria-label="Moins 10 g" className="pressable grid size-9 place-items-center">
                          <IconMinus width={16} height={16} strokeWidth={2.4} />
                        </button>
                        <input
                          value={r.gramsText}
                          onChange={(e) => update(r.id, { gramsText: e.target.value.replace(/[^\d.,]/g, '') })}
                          onFocus={(e) => e.currentTarget.select()}
                          inputMode="decimal"
                          aria-label="Quantité en grammes"
                          className="tabular w-11 bg-transparent text-center font-semibold outline-none"
                        />
                        <span className="-ml-1 pr-0.5 text-[13px] text-muted">g</span>
                        <button onClick={() => bump(r, 1)} aria-label="Plus 10 g" className="pressable grid size-9 place-items-center">
                          <IconPlus width={16} height={16} strokeWidth={2.4} />
                        </button>
                      </div>
                      <button
                        onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}
                        aria-label={`Retirer ${r.name}`}
                        className="pressable grid size-9 shrink-0 place-items-center text-muted"
                      >
                        <IconClose width={18} height={18} strokeWidth={2.2} />
                      </button>
                    </div>
                    {open && <Per100Editor row={r} onChange={(per100g) => update(r.id, { per100g })} />}
                  </div>
                )
              })}
            </div>
            <button onClick={addRow} className="pressable mt-2 flex min-h-11 items-center gap-1.5 px-2 text-[16px] font-medium text-accent">
              <IconPlus width={18} height={18} strokeWidth={2.4} /> Ajouter une ligne
            </button>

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
  )
}

/** Valeurs pour 100 g d'une ligne, modifiables (dépliées sous la ligne). */
function Per100Editor({ row, onChange }: { row: Row; onChange: (n: Row['per100g']) => void }) {
  type K = 'kcal' | 'protein' | 'carbs' | 'fat'
  // Texte saisi gardé tel quel (« 12, » en cours de frappe), converti en nombre à chaque changement.
  const [txt, setTxt] = useState<Record<K, string>>({
    kcal: showNum(row.per100g.kcal), protein: showNum(row.per100g.protein),
    carbs: showNum(row.per100g.carbs), fat: showNum(row.per100g.fat),
  })
  const set = (k: K) => (v: string) => {
    setTxt((t) => ({ ...t, [k]: v }))
    onChange({ ...row.per100g, [k]: parseNum(v) ?? 0 })
  }
  return (
    <div className="mx-4 mb-3 overflow-hidden rounded-xl bg-white/5">
      <p className="px-4 pt-2 text-[12px] font-medium tracking-wide text-muted uppercase">Pour 100 g</p>
      <FormField label="Calories" unit="kcal" value={txt.kcal} onChange={set('kcal')} dot="var(--color-kcal)" />
      <FormField label="Protéines" unit="g" value={txt.protein} onChange={set('protein')} dot="var(--color-protein)" />
      <FormField label="Glucides" unit="g" value={txt.carbs} onChange={set('carbs')} dot="var(--color-carbs)" />
      <FormField label="Lipides" unit="g" value={txt.fat} onChange={set('fat')} dot="var(--color-fat)" last />
    </div>
  )
}
