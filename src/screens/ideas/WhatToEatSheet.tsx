import { useEffect, useRef, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { Chips } from '../../components/Chips'
import { IconCamera, IconClose, IconPlus } from '../../components/icons'
import { useRecents } from '../../db/foods'
import { useDay, useEntries } from '../../db/journal'
import { deleteEntries } from '../../db/journal'
import { addItemsToJournal, itemsTotals, saveRecipe } from '../../db/meals'
import { setStock, useSettings } from '../../db/settings'
import type { DayKey, MealSlot, SavedMealItem } from '../../db/types'
import { readStock, suggestMeals, type MealIdea, type MealIdeas } from '../../lib/ai'
import { fmt } from '../../lib/format'
import { MEAL_LABELS, MEAL_ORDER, MEAL_SHORT, MEAL_TO } from '../../lib/meals'
import { dayTargets, sumNutrients } from '../../lib/nutrition'
import { quantityText } from '../../lib/portions'
import { showToast } from '../../lib/toast'
import { isEmpty, isOld, mergeStock, stockQty } from '../../lib/stock'
import { copyText } from '../../lib/coach'
import { AiBadge, AiErrorBox, Analyzing, FallbackNote, useAiRun } from '../ai/AiParts'
import { MacroDots } from '../journal/EntryRow'

type Step =
  | { s: 'stock' }
  | { s: 'reading' }
  | { s: 'thinking' }
  | { s: 'error'; error: unknown; retry: () => void }
  | { s: 'ideas'; result: MealIdeas }

interface Props {
  open: boolean
  date: DayKey
  meal: MealSlot
  onMealChange: (m: MealSlot) => void
  onClose: () => void
  onAdded: () => void
  onSettings: () => void
  /** Photos déjà prises (bouton photo universel) : inventaire lancé tout de suite. */
  initialPhotos?: File[]
}


const itemsOf = (idea: MealIdea): SavedMealItem[] => idea.ingredients.map((i) => ({ ...i, source: 'ai' as const }))

/**
 * « Que manger ? » : je montre ce que j'ai (photos du frigo, liste de courses, saisie rapide),
 * l'IA en tire « Mon stock » (gardé sur le téléphone), puis propose 3 plats adaptés à ce qu'il me reste.
 */
export function WhatToEatSheet({ open, date, meal, onMealChange, onClose, onAdded, onSettings, initialPhotos }: Props) {
  const { goals, stock: saved } = useSettings()
  const stock = saved?.items ?? []
  const day = useDay(date)
  const entries = useEntries(date)
  const recents = useRecents(20)
  const [step, setStep] = useState<Step>({ s: 'stock' })
  const [photos, setPhotos] = useState<File[]>([])
  const [text, setText] = useState('')
  const [newItem, setNewItem] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const ai = useAiRun()

  useEffect(() => {
    if (!open) return
    ai.cancel()
    setStep({ s: 'stock' }); setPhotos(initialPhotos ?? []); setText(''); setNewItem('')
    if (initialPhotos?.length) void analyzeStock(false, initialPhotos, '')
  }, [open, initialPhotos]) // eslint-disable-line react-hooks/exhaustive-deps

  // Ce qu'il me reste pour la journée.
  const targets = dayTargets(goals, day.training, day.kcalAdjust)
  const eaten = sumNutrients((entries ?? []).map((e) => e.totals))
  const remaining = {
    kcal: targets.kcal - eaten.kcal, protein: targets.protein - eaten.protein,
    carbs: targets.carbs - eaten.carbs, fat: targets.fat - eaten.fat,
  }

  const removeItem = (i: number) => void setStock(stock.filter((_, j) => j !== i))
  const addItem = () => {
    if (!newItem.trim()) return
    void setStock(mergeStock(stock, newItem.split(/[,;\n]/).map((n) => ({ name: n.trim() })).filter((n) => n.name)))
    setNewItem('')
  }

  /** Photos et/ou texte → aliments ajoutés au stock. */
  const analyzeStock = async (preferLite = false, list = photos, txt = text) => {
    setStep({ s: 'reading' })
    const r = await ai.run((opts) => readStock({ photos: list, text: txt }, opts), preferLite)
    if (!r) return
    if (!r.ok) return setStep({ s: 'error', error: r.error, retry: () => analyzeStock() })
    if (!r.value.length) return setStep({ s: 'error', error: new Error('Aucun aliment reconnu'), retry: () => setStep({ s: 'stock' }) })
    await setStock(mergeStock(stock, r.value))
    showToast(`${r.value.length} aliment${r.value.length > 1 ? 's' : ''} dans ton stock`)
    setPhotos([]); setText('')
    setStep({ s: 'stock' })
  }

  const propose = async (preferLite = false) => {
    setStep({ s: 'thinking' })
    const habits = [...new Set((recents?.list ?? []).map((r) => r.draft.name))].slice(0, 15)
    const r = await ai.run((opts) => suggestMeals({ stock: stock.filter((x) => !isEmpty(x)).map((x) => ({ name: x.name, qty: stockQty(x) })), moment: MEAL_LABELS[meal], training: day.training, remaining, habits }, opts), preferLite)
    if (!r) return
    if (!r.ok) return setStep({ s: 'error', error: r.error, retry: () => propose() })
    if (!r.value.ideas.length) return setStep({ s: 'error', error: new Error('Aucune proposition'), retry: () => propose() })
    setStep({ s: 'ideas', result: r.value })
  }

  const addToJournal = async (idea: MealIdea) => {
    const ids = await addItemsToJournal(itemsOf(idea), [date], meal)
    showToast(`${idea.name} ajouté ${MEAL_TO[meal]}`, { label: 'Annuler', run: () => deleteEntries(ids).then(() => undefined) })
    onClose()
    onAdded()
  }
  const saveAsRecipe = async (idea: MealIdea) => {
    await saveRecipe({ name: idea.name, ingredients: itemsOf(idea), servings: 1 })
    showToast(`Recette « ${idea.name} » enregistrée`)
  }

  const canAnalyze = photos.length > 0 || text.trim().length > 2

  return (
    <BottomSheet open={open} onClose={onClose} title={<>Que manger ?<AiBadge /></>} height="92dvh">
      <div className="pt-1">
        {step.s === 'stock' && (
          <>
            <Remaining remaining={remaining} />

            <p className="mt-5 mb-2 flex items-baseline justify-between text-[13px] font-medium tracking-wide text-muted uppercase">
              <span>Mon stock{stock.length ? ` · ${stock.length}` : ''}</span>
              {stock.length > 0 && (
                <button onClick={() => confirm('Vider tout le stock ?') && setStock([])} className="pressable min-h-8 px-1 normal-case tracking-normal text-accent">
                  Vider
                </button>
              )}
            </p>
            {(stock.some(isEmpty) || stock.some((x) => !isEmpty(x) && isOld(x))) && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-white/6 px-3 py-2 text-[13px] leading-snug">
                <span>
                  {[stock.filter(isEmpty).length && `${stock.filter(isEmpty).length} épuisé${stock.filter(isEmpty).length > 1 ? 's' : ''}`,
                    stock.filter((x) => !isEmpty(x) && isOld(x)).length && `${stock.filter((x) => !isEmpty(x) && isOld(x)).length} ajouté${stock.filter((x) => !isEmpty(x) && isOld(x)).length > 1 ? 's' : ''} il y a plus de 10 jours (encore bon ?)`]
                    .filter(Boolean).join(' · ')}
                </span>
                {stock.some(isEmpty) && (
                  <button onClick={() => setStock(stock.filter((x) => !isEmpty(x)))} className="pressable min-h-8 shrink-0 font-semibold text-accent">Retirer les épuisés</button>
                )}
              </div>
            )}
            {stock.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {stock.map((s, i) => (
                  <span key={s.name + i} className={`flex min-h-9 items-center gap-1 rounded-full pr-1 pl-3.5 text-[15px] ${isEmpty(s) ? 'bg-fat/15 text-fat' : isOld(s) ? 'bg-carbs/15' : 'bg-card'}`}>
                    {s.name}
                    {isEmpty(s) ? <span> · épuisé</span> : stockQty(s) && <span className="text-muted"> · {stockQty(s)}</span>}
                    {!isEmpty(s) && isOld(s) && <span className="text-carbs"> · +10 j</span>}
                    <button onClick={() => removeItem(i)} aria-label={`Retirer ${s.name}`} className="pressable grid size-8 place-items-center text-muted">
                      <IconClose width={14} height={14} strokeWidth={2.4} />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="rounded-2xl bg-card px-4 py-3 text-[15px] leading-snug text-muted">
                Ton stock est vide. Montre ce que tu as : photos du frigo ou des placards, liste de courses collée, ou saisie rapide.
              </p>
            )}
            <div className="mt-2 flex h-11 items-center gap-2 rounded-xl bg-white/8 pr-1 pl-3">
              <input
                value={newItem}
                onChange={(e) => setNewItem(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addItem()}
                placeholder="Ajouter (poulet, riz, courgettes…)"
                enterKeyHint="done"
                className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted"
              />
              <button onClick={addItem} disabled={!newItem.trim()} aria-label="Ajouter au stock" className="pressable grid size-9 place-items-center text-accent disabled:opacity-40">
                <IconPlus width={20} height={20} strokeWidth={2.6} />
              </button>
            </div>

            <p className="mt-5 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Mettre à jour avec l'IA</p>
            <div className="rounded-2xl bg-card p-3">
              <button onClick={() => fileInput.current?.click()} className="pressable flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-white/8 text-[16px] font-semibold">
                <IconCamera width={20} height={20} /> {photos.length ? `${photos.length} photo${photos.length > 1 ? 's' : ''} · en ajouter` : 'Photos du frigo ou des placards'}
              </button>
              <input
                ref={fileInput}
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
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={4}
                placeholder="Ou colle ta liste de courses / commande (Carrefour…), ou tape « poulet, riz, courgettes, skyr… »"
                className="mt-2 w-full resize-none rounded-xl bg-white/6 p-3 leading-snug outline-none placeholder:text-muted"
              />
              <button
                onClick={() => analyzeStock()}
                disabled={!canAnalyze}
                className="pressable mt-2 min-h-12 w-full rounded-xl bg-fiber text-[16px] font-semibold text-white disabled:opacity-40"
              >
                Ajouter à mon stock
              </button>
            </div>

            <p className="mt-5 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Pour quel repas ?</p>
            <Chips value={meal} onChange={onMealChange} options={MEAL_ORDER.map((m) => ({ value: m, label: MEAL_SHORT[m] }))} />

            <div className="sticky bottom-0 -mx-4 mt-4 bg-card2 px-4 pt-2 pb-1">
              <button
                onClick={() => propose()}
                disabled={!stock.length}
                className="pressable min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40"
              >
                Proposer 3 idées
              </button>
            </div>
          </>
        )}

        {step.s === 'reading' && <Analyzing text="Inventaire en cours…" status={ai.status} onCancel={() => { ai.cancel(); setStep({ s: 'stock' }) }} />}
        {step.s === 'thinking' && <Analyzing text="Je cherche 3 idées…" status={ai.status} onCancel={() => { ai.cancel(); setStep({ s: 'stock' }) }} />}

        {step.s === 'error' && (
          <div className="py-4">
            <AiErrorBox error={step.error} onRetry={step.retry} onSettings={() => { onClose(); onSettings() }}>
              <button onClick={() => setStep({ s: 'stock' })} className="pressable mt-1 min-h-11 w-full text-[15px] text-accent">
                Revenir au stock
              </button>
            </AiErrorBox>
          </div>
        )}

        {step.s === 'ideas' && (
          <>
            <FallbackNote model={ai.fallback} />
            {step.result.proteinNote && <ProteinNote note={step.result.proteinNote} toBuy={step.result.toBuy} onAdd={(names) => setStock(mergeStock(stock, names.map((name) => ({ name }))))} />}
            <div className="space-y-3">
              {step.result.ideas.map((idea, i) => (
                <IdeaCard key={i} idea={idea} remaining={remaining} onAdd={() => addToJournal(idea)} onSave={() => saveAsRecipe(idea)} />
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button onClick={() => propose()} className="pressable min-h-12 rounded-xl bg-white/8 text-[15px] font-semibold text-accent">Autres idées</button>
              <button onClick={() => setStep({ s: 'stock' })} className="pressable min-h-12 rounded-xl bg-white/8 text-[15px] font-semibold text-white">Modifier le stock</button>
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  )
}

export function Remaining({ remaining }: { remaining: { kcal: number; protein: number; carbs: number; fat: number } }) {
  return (
    <div className="rounded-2xl bg-card px-4 py-3">
      <p className="text-[13px] text-muted">Il te reste aujourd'hui</p>
      <p className="tabular mt-0.5 text-[17px] font-semibold">
        {fmt(Math.max(0, remaining.kcal))} kcal
        <span className="ml-2 text-[15px] font-normal text-muted">
          · <span className="text-protein">{fmt(Math.max(0, remaining.protein))} g</span> prot. · {fmt(Math.max(0, remaining.carbs))} g gluc. · {fmt(Math.max(0, remaining.fat))} g lip.
        </span>
      </p>
    </div>
  )
}

/** « Il te restera 80 kcal et 5 g de protéines » (ou un léger dépassement, dit simplement). */
export function fitText(after: { kcal: number; protein: number }): string {
  const kcal = after.kcal >= 0 ? `il te restera ${fmt(after.kcal)} kcal` : `${fmt(-after.kcal)} kcal au-dessus de ton objectif`
  const prot = after.protein > 0 ? `${fmt(after.protein)} g de protéines à trouver` : 'protéines atteintes ✓'
  return `Ensuite : ${kcal}, ${prot}.`
}

function IdeaCard({ idea, remaining, onAdd, onSave }: {
  idea: MealIdea
  remaining: { kcal: number; protein: number }
  onAdd: () => void
  onSave: () => void
}) {
  const [saved, setSaved] = useState(false)
  const t = itemsTotals(itemsOf(idea))
  return (
    <div className="rounded-2xl bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[18px] leading-tight font-semibold">{idea.name}</h3>
        <span className="shrink-0 rounded-full bg-white/8 px-2.5 py-1 text-[13px] text-muted">{idea.minutes} min</span>
      </div>
      <div className="mt-1.5 flex items-center gap-3">
        <span className="tabular text-[15px] font-semibold">{fmt(t.kcal)} kcal</span>
        <MacroDots protein={t.protein} carbs={t.carbs} fat={t.fat} />
      </div>
      <p className="mt-1 text-[13px] leading-snug text-muted">{fitText({ kcal: remaining.kcal - t.kcal, protein: remaining.protein - t.protein })}</p>

      <ul className="mt-3 space-y-1 text-[15px]">
        {idea.ingredients.map((i, k) => (
          <li key={k} className="flex justify-between gap-3">
            <span className="min-w-0">{i.name}</span>
            <span className="tabular shrink-0 text-muted">{quantityText(i)}</span>
          </li>
        ))}
      </ul>
      {idea.steps.length > 0 && (
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-[14px] leading-snug text-white/85">
          {idea.steps.map((s, k) => <li key={k}>{s}</li>)}
        </ol>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button onClick={onAdd} className="pressable min-h-11 rounded-xl bg-accent text-[15px] font-semibold text-white">
          Ajouter au journal
        </button>
        <button
          onClick={() => { onSave(); setSaved(true) }}
          disabled={saved}
          className="pressable min-h-11 rounded-xl bg-white/8 text-[15px] font-semibold text-accent disabled:text-muted"
        >
          {saved ? 'Recette enregistrée ✓' : 'Enregistrer la recette'}
        </button>
      </div>
    </div>
  )
}

/** Le stock ne suffit pas pour les protéines : explication et achats conseillés. */
function ProteinNote({ note, toBuy, onAdd }: { note: string; toBuy: string[]; onAdd: (names: string[]) => void }) {
  return (
    <div className="mb-3 rounded-2xl bg-protein/12 p-4">
      <p className="text-[15px] leading-snug">{note}</p>
      {toBuy.length > 0 && (
        <>
          <p className="mt-2 text-[13px] font-medium text-muted">Courses protéines pour la semaine</p>
          <ul className="mt-1 list-disc pl-5 text-[14px]">{toBuy.map((t) => <li key={t}>{t}</li>)}</ul>
          <div className="mt-2 flex flex-wrap gap-2">
            <button onClick={() => copyText(toBuy.map((t) => `- ${t}`).join('\n')).then(() => showToast('Liste copiée'))} className="pressable min-h-10 rounded-full bg-white/10 px-4 text-[14px] font-semibold text-protein">
              Copier la liste
            </button>
            <button onClick={() => onAdd(toBuy.map((t) => t.split(':')[0].trim()))} className="pressable min-h-10 rounded-full bg-white/10 px-4 text-[14px] font-semibold text-protein">
              Je les ai : ajouter au stock
            </button>
          </div>
        </>
      )}
    </div>
  )
}
