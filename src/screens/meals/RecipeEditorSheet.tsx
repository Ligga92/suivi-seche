import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { FormField, parseNum, showNum } from '../../components/FormField'
import { Segmented } from '../../components/Group'
import { IconMinus, IconPlus } from '../../components/icons'
import { itemsTotals, saveRecipe } from '../../db/meals'
import type { Recipe } from '../../db/types'
import { analyzeRecipe, analyzeRecipeUrl } from '../../lib/ai'
import { useSettings } from '../../db/settings'
import { fmt, fmt1 } from '../../lib/format'
import { showToast } from '../../lib/toast'
import { AiBadge, AiErrorBox, Analyzing, FallbackNote, PhotoButton, useAiRun } from '../ai/AiParts'
import { MacroDots } from '../journal/EntryRow'
import { itemFromRow, ItemsEditor, rowFromItem, useRowPicker, validRows, type ItemRow } from './ItemsEditor'

type Step = { s: 'source' } | { s: 'analyzing' } | { s: 'error'; error: unknown } | { s: 'edit' }
type Source = 'text' | 'photo' | 'link'

/**
 * Créer ou modifier une recette. Création : texte collé ou photo → l'IA extrait les ingrédients,
 * ou saisie à la main. Puis liste modifiable (chaque ingrédient peut venir de CIQUAL / Mes aliments)
 * et nombre de portions. Valeurs enregistrées par portion.
 */
export function RecipeEditorSheet({ open, recipe, onClose, onSaved, onSettings }: {
  open: boolean
  /** Recette à modifier (sinon création). */
  recipe?: Recipe
  onClose: () => void
  onSaved?: (r: Recipe) => void
  onSettings: () => void
}) {
  const [step, setStep] = useState<Step>({ s: 'source' })
  const [source, setSource] = useState<Source>('text')
  const [text, setText] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [url, setUrl] = useState('')
  const { claudeApiKey } = useSettings()
  const [name, setName] = useState('')
  const [servingsText, setServingsText] = useState('4')
  const [rows, setRows] = useState<ItemRow[]>([])
  const picker = useRowPicker(setRows)
  const ai = useAiRun()

  useEffect(() => {
    if (!open) return
    ai.cancel()
    setText(''); setPhoto(null); setUrl('')
    if (recipe) {
      setName(recipe.name)
      setServingsText(showNum(recipe.servings))
      setRows(recipe.ingredients.map(rowFromItem))
      setStep({ s: 'edit' })
    } else {
      setName(''); setServingsText('4'); setRows([]); setSource('text')
      setStep({ s: 'source' })
    }
  }, [open, recipe]) // eslint-disable-line react-hooks/exhaustive-deps

  const analyze = async (preferLite = false, pic: File | null = photo) => {
    setStep({ s: 'analyzing' })
    const input = source === 'photo' && pic ? { photo: pic } : { text }
    const r = await ai.run((opts) => (source === 'link' ? analyzeRecipeUrl(url.trim(), opts) : analyzeRecipe(input, opts)), preferLite)
    if (!r) return // annulé
    if (!r.ok) return setStep({ s: 'error', error: r.error })
    if (!r.value.items.length) return setStep({ s: 'error', error: new Error('Aucun ingrédient reconnu') })
    setName(r.value.name ?? '')
    if (r.value.servings) setServingsText(showNum(r.value.servings))
    setRows(r.value.items.map((i) => rowFromItem({ ...i, source: 'ai' })))
    setStep({ s: 'edit' })
  }

  const servings = parseNum(servingsText) ?? 0
  const bumpServings = (dir: 1 | -1) => setServingsText(showNum(Math.max(0.5, Math.round(servings * 2) / 2 + dir * 0.5)))
  const valid = validRows(rows)
  const items = valid.map(itemFromRow)
  const totals = itemsTotals(items)
  const per = (v: number) => (servings > 0 ? v / servings : 0)
  const totalGrams = items.reduce((s, i) => s + (i.portionOnly ? 0 : i.grams), 0)
  const canSave = !!name.trim() && items.length > 0 && servings >= 0.5

  const save = async () => {
    if (!canSave) return
    const r = await saveRecipe({ id: recipe?.id, name: name.trim(), ingredients: items, servings })
    showToast(recipe ? 'Recette modifiée' : `Recette « ${r.name} » enregistrée`)
    onClose()
    onSaved?.(r)
  }

  return (
    <>
      <BottomSheet open={open} onClose={onClose} title={<>{recipe ? 'Modifier la recette' : 'Nouvelle recette'}{step.s !== 'edit' && <AiBadge />}</>} height="92dvh">
        <div className="pt-1">
          {step.s === 'source' && (
            <>
              <div className="flex justify-center">
                <Segmented value={source} onChange={setSource} options={[{ value: 'text', label: 'Texte' }, { value: 'photo', label: 'Photo' }, { value: 'link', label: 'Lien' }]} />
              </div>
              {source === 'link' ? (
                <div className="mt-4">
                  <p className="mx-auto mb-4 max-w-xs text-center text-[15px] leading-snug text-muted">
                    Importer depuis un lien : colle l'adresse d'une recette Jow (jow.fr) ou d'un autre site.
                  </p>
                  <input
                    value={url}
                    onChange={(e) => setUrl(e.target.value.trim())}
                    type="url"
                    inputMode="url"
                    placeholder="https://jow.fr/recipes/…"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    className="h-12 w-full rounded-2xl bg-card px-4 outline-none placeholder:text-muted"
                  />
                  {claudeApiKey ? (
                    <button
                      onClick={() => analyze()}
                      disabled={!/^https?:\/\/\S+\.\S+/.test(url)}
                      className="pressable mt-3 min-h-[52px] w-full rounded-2xl bg-fiber text-[17px] font-semibold text-white disabled:opacity-40"
                    >
                      Importer la recette
                    </button>
                  ) : (
                    <div className="mt-3 rounded-2xl bg-card p-4 text-[15px] leading-snug">
                      <p className="text-muted">
                        Lire une page web demande une clé Claude (Réglages). Sans elle : ouvre la recette, copie le texte (ingrédients et nombre de couverts) et colle-le ici.
                      </p>
                      <button onClick={() => setSource('text')} className="pressable mt-3 min-h-11 w-full rounded-xl bg-white/8 font-semibold text-accent">
                        Coller le texte de la recette
                      </button>
                    </div>
                  )}
                </div>
              ) : source === 'text' ? (
                <div className="mt-4">
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    rows={8}
                    placeholder={'Colle ici la recette (ingrédients et quantités), par ex. :\n\n4 personnes\n500 g de blanc de poulet\n250 g de riz basmati\n2 c. à soupe d\'huile d\'olive…'}
                    className="w-full resize-none rounded-2xl bg-card p-4 leading-snug outline-none placeholder:text-muted"
                  />
                  <button
                    onClick={() => analyze()}
                    disabled={text.trim().length < 10}
                    className="pressable mt-3 min-h-[52px] w-full rounded-2xl bg-fiber text-[17px] font-semibold text-white disabled:opacity-40"
                  >
                    Extraire les ingrédients
                  </button>
                </div>
              ) : (
                <div className="mt-4">
                  <p className="mx-auto mb-5 max-w-xs text-center text-[15px] leading-snug text-muted">
                    Prends en photo la liste des ingrédients (livre, écran, fiche), bien nette.
                  </p>
                  <PhotoButton label="Photographier la recette" onPick={(f) => { setPhoto(f); analyze(false, f) }} />
                </div>
              )}
              <button
                onClick={() => setStep({ s: 'edit' })}
                className="pressable mt-3 min-h-11 w-full text-[15px] font-medium text-accent"
              >
                Saisir les ingrédients à la main
              </button>
            </>
          )}

          {step.s === 'analyzing' && (
            <Analyzing text={source === 'link' ? 'Lecture de la page…' : 'Lecture de la recette…'} status={ai.status} onCancel={() => { ai.cancel(); setStep({ s: 'source' }) }} />
          )}

          {step.s === 'error' && (
            <div className="py-4">
              <AiErrorBox
                error={step.error}
                onRetry={() => analyze()}
                onRetryLite={source === 'link' ? undefined : () => analyze(true)}
                onSettings={() => { onClose(); onSettings() }}
              >
                {source === 'link' && (
                  <button onClick={() => { setSource('text'); setStep({ s: 'source' }) }} className="pressable mt-2 min-h-12 w-full rounded-xl bg-white/8 text-[16px] font-semibold text-white">
                    Coller le texte à la place
                  </button>
                )}
                <button onClick={() => setStep({ s: 'source' })} className="pressable mt-1 min-h-11 w-full text-[15px] text-accent">
                  Modifier {source === 'photo' ? 'la photo' : source === 'link' ? 'le lien' : 'le texte'}
                </button>
              </AiErrorBox>
            </div>
          )}

          {step.s === 'edit' && (
            <>
              <FallbackNote model={ai.fallback} />
              <div className="overflow-hidden rounded-2xl bg-card">
                <FormField label="Nom" value={name} onChange={setName} placeholder="Requis" text last />
              </div>

              <p className="mt-5 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Ingrédients (recette entière)</p>
              <ItemsEditor rows={rows} onChange={setRows} onPick={picker.open} />

              <p className="mt-5 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Nombre de portions</p>
              <div className="flex items-center gap-3 rounded-2xl bg-card p-2">
                <button onClick={() => bumpServings(-1)} aria-label="Moins" className="pressable grid size-11 place-items-center rounded-xl bg-white/8">
                  <IconMinus width={20} height={20} strokeWidth={2.4} />
                </button>
                <input
                  value={servingsText}
                  onChange={(e) => setServingsText(e.target.value.replace(/[^\d.,]/g, ''))}
                  onFocus={(e) => e.currentTarget.select()}
                  inputMode="decimal"
                  aria-label="Nombre de portions"
                  className="tabular min-w-0 flex-1 bg-transparent text-center text-[28px] font-semibold outline-none"
                />
                <button onClick={() => bumpServings(1)} aria-label="Plus" className="pressable grid size-11 place-items-center rounded-xl bg-white/8">
                  <IconPlus width={20} height={20} strokeWidth={2.4} />
                </button>
              </div>

              <div className="sticky bottom-0 -mx-4 mt-4 bg-card2 px-4 pt-3 pb-1">
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="text-[15px]">
                    <span className="text-muted">Par portion · </span>
                    <span className="tabular font-semibold">{fmt(per(totals.kcal))} kcal</span>
                    {totalGrams > 0 && servings > 0 && <span className="tabular text-muted"> · {fmt(totalGrams / servings)} g</span>}
                  </span>
                  <MacroDots protein={per(totals.protein)} carbs={per(totals.carbs)} fat={per(totals.fat)} />
                </div>
                <button onClick={save} disabled={!canSave} className="pressable min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40">
                  {!name.trim() ? 'Donne un nom à la recette' : 'Enregistrer la recette'}
                </button>
                {items.length > 0 && (
                  <p className="tabular mt-1 text-center text-[12px] text-muted">
                    Recette entière : {fmt(totals.kcal)} kcal · {fmt1(totals.protein)} g de protéines
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      </BottomSheet>
      {picker.sheet}
    </>
  )
}
