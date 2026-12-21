import { useEffect, useState } from 'react'
import { ActionSheet } from '../../components/ActionSheet'
import { BottomSheet } from '../../components/BottomSheet'
import { Segmented } from '../../components/Group'
import { db } from '../../db/db'
import { useRecipes } from '../../db/meals'
import { useSettings } from '../../db/settings'
import type { DayKey, MealSlot, PlanMeal, Recipe } from '../../db/types'
import { copyText } from '../../lib/coach'
import { addDays, fromKey, todayKey } from '../../lib/date'
import { fmt, shortDate } from '../../lib/format'
import { MEAL_SHORT } from '../../lib/meals'
import {
  addPlannedToJournal, generatePlan, planProteinGap, planTotals, proteinShopping, replacePlanned, shoppingList, shoppingText, swapPlanned, usePlan,
} from '../../lib/plan'
import { fmtQty } from '../../lib/portions'
import { showToast } from '../../lib/toast'
import { weekStart } from '../../lib/week'

type Week = 'this' | 'next'
const SLOTS: MealSlot[] = ['lunch', 'dinner', 'snack']

/** Planning : recettes réparties sur les déjeuners et dîners de la semaine, liste de courses. */
export function PlanningSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { goals } = useSettings()
  const recipes = useRecipes()
  const [week, setWeek] = useState<Week>('this')
  const start = addDays(weekStart(todayKey()), week === 'next' ? 7 : 0)
  const plan = usePlan(start)
  const [choosing, setChoosing] = useState(false)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [action, setAction] = useState<PlanMeal | null>(null)
  const [replace, setReplace] = useState<PlanMeal | null>(null)
  const [move, setMove] = useState<PlanMeal | null>(null)
  const [shopping, setShopping] = useState<string | null>(null)

  useEffect(() => { if (open) { setChoosing(false); setShopping(null) } }, [open])

  const generate = async () => {
    const list = (recipes ?? []).filter((r) => picked.has(r.id!))
    await generatePlan(start, list, goals)
    setChoosing(false)
    showToast('Planning prêt')
  }
  const showShopping = async () => setShopping(shoppingText(await shoppingList(plan ?? [])))

  const days: DayKey[] = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const gap = plan?.length ? planProteinGap(plan, goals) : 0
  const buys = proteinShopping(gap)
  const showChooser = choosing || (plan !== undefined && plan.length === 0)

  return (
    <>
      <BottomSheet open={open} onClose={onClose} title="Planning de la semaine" height="92dvh">
        <div className="pt-1">
          <div className="flex justify-center">
            <Segmented value={week} onChange={setWeek} options={[{ value: 'this', label: 'Cette semaine' }, { value: 'next', label: 'Semaine prochaine' }]} />
          </div>

          {shopping !== null ? (
            <ShoppingView text={shopping} buys={buys} onBack={() => setShopping(null)} />
          ) : showChooser ? (
            <RecipeChooser recipes={recipes ?? []} picked={picked} onChange={setPicked} onGenerate={generate} onCancel={plan?.length ? () => setChoosing(false) : undefined} />
          ) : (
            <>
              {buys.length > 0 && (
                <div className="mt-4 rounded-2xl bg-protein/12 p-4 text-[14px] leading-snug">
                  Avec ce planning, il te manque environ <span className="font-semibold">{fmt(gap)} g de protéines</span> sur la semaine. À ajouter aux courses :
                  <ul className="mt-1.5 list-disc pl-5">{buys.map((b) => <li key={b}>{b}</li>)}</ul>
                </div>
              )}
              <div className="mt-4 space-y-3">
                {days.map((d) => {
                  const meals = (plan ?? []).filter((m) => m.date === d)
                  const kcal = meals.reduce((s, m) => s + planTotals(m).kcal, 0)
                  const prot = meals.reduce((s, m) => s + planTotals(m).protein, 0)
                  return (
                    <div key={d} className="overflow-hidden rounded-2xl bg-card">
                      <div className="flex items-baseline justify-between px-4 pt-3 pb-1">
                        <span className="text-[15px] font-semibold capitalize">{shortDate(fromKey(d))}</span>
                        {meals.length > 0 && <span className="tabular text-[13px] text-muted">{fmt(kcal)} kcal · {fmt(prot)} g prot.</span>}
                      </div>
                      {meals.length === 0 && <p className="px-4 pb-3 text-[14px] text-muted">{d < todayKey() ? 'Jour passé' : 'Rien de prévu'}</p>}
                      {SLOTS.map((slot) => meals.filter((m) => m.meal === slot).map((m) => (
                        <button key={m.id} onClick={() => setAction(m)} className="row-press flex min-h-12 w-full items-center gap-3 border-t border-sep px-4 py-2 text-left">
                          <span className="w-[72px] shrink-0 text-[13px] text-muted">{MEAL_SHORT[m.meal]}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px]">{m.name}</span>
                            <span className="tabular text-[12px] text-muted">
                              {m.items ? '' : `${fmtQty(m.servings)} portion${m.servings > 1 ? 's' : ''} · `}{fmt(planTotals(m).kcal)} kcal
                            </span>
                          </span>
                          {m.addedAt && <span className="text-[13px] text-kcal">✓</span>}
                        </button>
                      )))}
                    </div>
                  )
                })}
              </div>
              <div className="sticky bottom-0 -mx-4 mt-4 grid grid-cols-2 gap-2 bg-card2 px-4 pt-2 pb-1">
                <button onClick={showShopping} className="pressable min-h-[52px] rounded-2xl bg-accent text-[16px] font-semibold text-white">Liste de courses</button>
                <button onClick={() => setChoosing(true)} className="pressable min-h-[52px] rounded-2xl bg-white/8 text-[16px] font-semibold text-accent">Refaire</button>
              </div>
            </>
          )}
        </div>
      </BottomSheet>

      <ActionSheet
        open={!!action}
        title={action ? `${action.name} · ${shortDate(fromKey(action.date))}` : undefined}
        onClose={() => setAction(null)}
        actions={action ? [
          { label: action.addedAt ? 'Ajouter encore au journal' : 'Ajouter au journal', onSelect: async () => { await addPlannedToJournal(action); showToast(`Ajouté au journal (${shortDate(fromKey(action.date))})`) } },
          ...(!action.items ? [{ label: 'Remplacer par une autre recette', onSelect: () => setReplace(action) }] : []),
          { label: 'Déplacer…', onSelect: () => setMove(action) },
          { label: 'Retirer du planning', destructive: true, onSelect: () => db.plan.delete(action.id!) },
        ] : []}
      />
      <ActionSheet
        open={!!replace}
        title="Remplacer par…"
        onClose={() => setReplace(null)}
        actions={(recipes ?? []).filter((r) => r.id !== replace?.recipeId).slice(0, 8).map((r) => ({ label: r.name, onSelect: () => replace && replacePlanned(replace, r) }))}
      />
      <ActionSheet
        open={!!move}
        title="Déplacer vers… (échange si déjà pris)"
        onClose={() => setMove(null)}
        actions={move ? days.filter((d) => d >= todayKey()).flatMap((d) => (['lunch', 'dinner'] as const)
          .filter((slot) => !(d === move.date && slot === move.meal))
          .map((slot) => ({ label: `${shortDate(fromKey(d))} · ${MEAL_SHORT[slot]}`, onSelect: () => swapPlanned(move, { date: d, meal: slot }) }))) : []}
      />
    </>
  )
}

function RecipeChooser({ recipes, picked, onChange, onGenerate, onCancel }: {
  recipes: Recipe[]
  picked: Set<number>
  onChange: (s: Set<number>) => void
  onGenerate: () => void
  onCancel?: () => void
}) {
  const toggle = (id: number) => {
    const s = new Set(picked)
    if (s.has(id)) s.delete(id)
    else s.add(id)
    onChange(s)
  }
  if (!recipes.length) {
    return <p className="mt-8 px-6 text-center text-[15px] leading-snug text-muted">Enregistre d'abord quelques recettes (onglet Recettes : texte, photo ou lien Jow), puis reviens ici.</p>
  }
  return (
    <>
      <p className="mt-4 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Choisis tes recettes de la semaine</p>
      <div className="overflow-hidden rounded-2xl bg-card">
        {recipes.map((r, i) => (
          <button key={r.id} onClick={() => toggle(r.id!)} className={`row-press flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left ${i < recipes.length - 1 ? 'border-b border-sep' : ''}`}>
            <span className={`grid size-6 shrink-0 place-items-center rounded-full border-2 text-[13px] ${picked.has(r.id!) ? 'border-accent bg-accent text-white' : 'border-white/25'}`}>
              {picked.has(r.id!) ? '✓' : ''}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px]">{r.name}</span>
              <span className="tabular text-[12px] text-muted">{fmt(r.perServing.kcal)} kcal · {fmt(r.perServing.protein)} g prot. par portion</span>
            </span>
          </button>
        ))}
      </div>
      <p className="mt-2 px-2 text-[13px] leading-snug text-muted">
        L'app les répartit sur les déjeuners et dîners restants, ajuste les portions à tes objectifs et ajoute une collation protéinée si besoin.
      </p>
      <div className="sticky bottom-0 -mx-4 mt-4 bg-card2 px-4 pt-2 pb-1">
        <button onClick={onGenerate} disabled={!picked.size} className="pressable min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40">
          Répartir {picked.size ? `${picked.size} recette${picked.size > 1 ? 's' : ''}` : ''} sur la semaine
        </button>
        {onCancel && <button onClick={onCancel} className="pressable mt-1 min-h-11 w-full text-[15px] text-muted">Annuler</button>}
      </div>
    </>
  )
}

function ShoppingView({ text, buys, onBack }: { text: string; buys: string[]; onBack: () => void }) {
  const full = buys.length ? `${text}\n\nPour les protéines :\n${buys.map((b) => `- ${b}`).join('\n')}` : text
  return (
    <div className="mt-4">
      <pre className="rounded-2xl bg-card p-4 font-sans text-[15px] leading-relaxed whitespace-pre-wrap select-text">{full || 'Aucun ingrédient.'}</pre>
      <div className="sticky bottom-0 -mx-4 mt-4 bg-card2 px-4 pt-2 pb-1">
        <button onClick={async () => { await copyText(full); showToast('Liste copiée : colle-la dans Carrefour ou Jow') }} className="pressable min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white">
          Copier la liste
        </button>
        <button onClick={onBack} className="pressable mt-1 min-h-11 w-full text-[15px] text-accent">Retour au planning</button>
      </div>
    </div>
  )
}
