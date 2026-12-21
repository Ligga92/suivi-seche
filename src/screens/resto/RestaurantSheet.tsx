import { useEffect, useRef, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { Chips } from '../../components/Chips'
import { IconCamera } from '../../components/icons'
import { addEntry, deleteEntries, useDay, useEntries } from '../../db/journal'
import { useSettings } from '../../db/settings'
import type { DayKey, MealSlot } from '../../db/types'
import { readMenu, type MenuAnalysis, type MenuDish } from '../../lib/ai'
import { fmt } from '../../lib/format'
import { MEAL_LABELS, MEAL_ORDER, MEAL_SHORT, MEAL_TO } from '../../lib/meals'
import { dayTargets, sumNutrients } from '../../lib/nutrition'
import { showToast } from '../../lib/toast'
import { AiBadge, AiErrorBox, Analyzing, FallbackNote, useAiRun } from '../ai/AiParts'
import { fitText, Remaining } from '../ideas/WhatToEatSheet'
import { MacroDots } from '../journal/EntryRow'

type Step = { s: 'photos' } | { s: 'reading' } | { s: 'error'; error: unknown } | { s: 'result'; result: MenuAnalysis }

interface Props {
  open: boolean
  date: DayKey
  meal: MealSlot
  onMealChange: (m: MealSlot) => void
  onClose: () => void
  onAdded: () => void
  onSettings: () => void
  initialPhotos?: File[]
}

/** Mode resto : photo(s) de la carte → plats estimés, 3 meilleurs choix pour ce qu'il me reste, « J'ai pris ça ». */
export function RestaurantSheet({ open, date, meal, onMealChange, onClose, onAdded, onSettings, initialPhotos }: Props) {
  const { goals } = useSettings()
  const day = useDay(date)
  const entries = useEntries(date)
  const [step, setStep] = useState<Step>({ s: 'photos' })
  const [photos, setPhotos] = useState<File[]>([])
  const [showAll, setShowAll] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const ai = useAiRun()

  useEffect(() => {
    if (!open) return
    ai.cancel()
    setStep({ s: 'photos' }); setPhotos(initialPhotos ?? []); setShowAll(false)
    if (initialPhotos?.length) void analyze(false, initialPhotos)
  }, [open, initialPhotos]) // eslint-disable-line react-hooks/exhaustive-deps

  const targets = dayTargets(goals, day.training, day.kcalAdjust)
  const eaten = sumNutrients((entries ?? []).map((e) => e.totals))
  const remaining = { kcal: targets.kcal - eaten.kcal, protein: targets.protein - eaten.protein, carbs: targets.carbs - eaten.carbs, fat: targets.fat - eaten.fat }

  const analyze = async (preferLite = false, list = photos) => {
    setStep({ s: 'reading' })
    const r = await ai.run((opts) => readMenu(list, { remaining, moment: MEAL_LABELS[meal], training: day.training }, opts), preferLite)
    if (!r) return
    if (!r.ok) return setStep({ s: 'error', error: r.error })
    if (!r.value.dishes.length) return setStep({ s: 'error', error: new Error('Aucun plat reconnu sur la carte') })
    setStep({ s: 'result', result: r.value })
  }

  /** Le plat estimé est noté comme « 1 portion » (valeurs figées, source IA). */
  const took = async (d: MenuDish) => {
    const id = await addEntry({
      date, meal, name: d.name, source: 'ai', grams: 100, portionOnly: true,
      unit: { label: 'portion', plural: 'portions', grams: 100 },
      per100g: { kcal: d.kcal, protein: d.protein, carbs: d.carbs, fat: d.fat },
    })
    showToast(`${d.name} ajouté ${MEAL_TO[meal]}`, { label: 'Annuler', run: () => deleteEntries([id]).then(() => undefined) })
    onClose()
    onAdded()
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={<>Carte de resto<AiBadge /></>} height="92dvh">
      <div className="pt-1">
        {step.s === 'photos' && (
          <>
            <Remaining remaining={remaining} />
            <div className="mt-4 rounded-2xl bg-card p-3">
              <button onClick={() => input.current?.click()} className="pressable flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-white/8 text-[16px] font-semibold">
                <IconCamera width={20} height={20} />
                {photos.length ? `${photos.length} photo${photos.length > 1 ? 's' : ''} · en ajouter` : 'Prendre la carte en photo'}
              </button>
              <input
                ref={input}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])]
                  e.target.value = ''
                  setPhotos((p) => [...p, ...files].slice(0, 6))
                }}
              />
              <p className="mt-2 px-1 text-[13px] leading-snug text-muted">Une photo par page si la carte est longue (jusqu'à 6).</p>
            </div>
            <p className="mt-5 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Pour quel repas ?</p>
            <Chips value={meal} onChange={onMealChange} options={MEAL_ORDER.map((m) => ({ value: m, label: MEAL_SHORT[m] }))} />
            <div className="sticky bottom-0 -mx-4 mt-4 bg-card2 px-4 pt-2 pb-1">
              <button onClick={() => analyze()} disabled={!photos.length} className="pressable min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40">
                Trouver mes 3 meilleurs choix
              </button>
            </div>
          </>
        )}

        {step.s === 'reading' && <Analyzing text="Je lis la carte…" status={ai.status} onCancel={() => { ai.cancel(); setStep({ s: 'photos' }) }} />}

        {step.s === 'error' && (
          <div className="py-4">
            <AiErrorBox error={step.error} onRetry={() => analyze()} onRetryLite={() => analyze(true)} onSettings={() => { onClose(); onSettings() }}>
              <button onClick={() => setStep({ s: 'photos' })} className="pressable mt-1 min-h-11 w-full text-[15px] text-accent">Revenir aux photos</button>
            </AiErrorBox>
          </div>
        )}

        {step.s === 'result' && (
          <>
            <FallbackNote model={ai.fallback} />
            <div className="space-y-3">
              {step.result.best.map((idx, rank) => (
                <DishCard key={idx} dish={step.result.dishes[idx]} rank={rank} why={step.result.why[rank]} remaining={remaining} onTook={took} />
              ))}
            </div>
            <p className="mt-3 px-2 text-[12px] leading-snug text-muted">Estimations pour une portion de restaurant : ajuste après coup si besoin.</p>

            <button onClick={() => setShowAll(!showAll)} className="pressable mt-4 min-h-11 w-full text-[15px] font-semibold text-accent">
              {showAll ? 'Masquer les autres plats' : `Voir tous les plats (${step.result.dishes.length})`}
            </button>
            {showAll && (
              <div className="overflow-hidden rounded-2xl bg-card">
                {step.result.dishes.map((d, i) => (
                  <div key={i} className={`flex items-center gap-3 px-4 py-2.5 ${i < step.result.dishes.length - 1 ? 'border-b border-sep' : ''}`}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px]">{d.name}</p>
                      <MacroDots protein={d.protein} carbs={d.carbs} fat={d.fat} />
                    </div>
                    <span className="tabular text-[14px] text-muted">{fmt(d.kcal)} kcal</span>
                    <button onClick={() => took(d)} className="pressable min-h-9 rounded-full bg-white/8 px-3 text-[13px] font-semibold text-accent">Pris</button>
                  </div>
                ))}
              </div>
            )}
            <button onClick={() => setStep({ s: 'photos' })} className="pressable mt-3 min-h-12 w-full rounded-xl bg-white/8 text-[15px] font-semibold">Autre carte</button>
          </>
        )}
      </div>
    </BottomSheet>
  )
}

const RANKS = ['Meilleur choix', '2e choix', '3e choix']

function DishCard({ dish, rank, why, remaining, onTook }: {
  dish: MenuDish
  rank: number
  why?: string
  remaining: { kcal: number; protein: number }
  onTook: (d: MenuDish) => void
}) {
  return (
    <div className="rounded-2xl bg-card p-4">
      <p className="text-[12px] font-semibold tracking-wide text-kcal uppercase">{RANKS[rank]}</p>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <p className="text-[17px] leading-tight font-semibold">{dish.name}</p>
        <p className="tabular shrink-0 text-[17px] font-semibold">{fmt(dish.kcal)} <span className="text-[13px] font-normal text-muted">kcal</span></p>
      </div>
      <MacroDots protein={dish.protein} carbs={dish.carbs} fat={dish.fat} />
      {why && <p className="mt-2 text-[14px] leading-snug">{why}</p>}
      <p className="mt-1 text-[13px] text-muted">{fitText({ kcal: Math.round(remaining.kcal - dish.kcal), protein: Math.round(remaining.protein - dish.protein) })}</p>
      {dish.tips.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[14px]">{dish.tips.map((t) => <li key={t}>💡 {t}</li>)}</ul>
      )}
      <button onClick={() => onTook(dish)} className="pressable mt-3 min-h-11 w-full rounded-xl bg-accent text-[16px] font-semibold text-white">J'ai pris ça</button>
    </div>
  )
}
