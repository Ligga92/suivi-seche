import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { ActionSheet } from '../../components/ActionSheet'
import { IconChevronLeft, IconChevronRight, IconMore } from '../../components/icons'
import { db } from '../../db/db'
import { Chips } from '../../components/Chips'
import { copyDay, copyMeal, deleteEntries, restoreEntries, useDay, useEntries } from '../../db/journal'
import { useSettings } from '../../db/settings'
import type { DayKey, Entry, MealSlot } from '../../db/types'
import { addDays, fromKey, todayKey } from '../../lib/date'
import { shortDate } from '../../lib/format'
import { MEAL_ORDER, MEAL_SHORT, MEAL_THE, MEAL_TO } from '../../lib/meals'
import { dayTargets, sumNutrients } from '../../lib/nutrition'
import { showToast } from '../../lib/toast'
import { FoodSheet, type FoodTarget } from '../add/FoodSheet'
import { CalendarSheet, MultiDateSheet } from './CalendarSheet'
import { DayInfoCard, WaterCard } from './DayCards'
import { IdeasButton } from '../add/AddSheet'
import { PhotoBigButton } from '../photo/PhotoRouter'
import { WeekBudgetCard } from './WeekBudgetCard'
import { PlannedToday } from '../plan/PlannedToday'
import { ChecklistCard } from './ChecklistCard'
import { RoutineCard } from './RoutineCard'
import { AdjustCard } from './AdjustCard'
import { ensureMonthlyAdjust } from '../../lib/autoAdjust'
import { PhotoReminderCard } from '../body/PhotoSeries'
import { ReviewCard } from '../review/ReviewCard'
import { ensureLastWeekReview } from '../../lib/review'
import { useRecents } from '../../db/foods'
import { proteinPace } from '../../lib/proteinPace'
import { MealSection } from './MealSection'
import { MoreNutrients } from './MoreNutrients'
import { Rings } from './Rings'

interface Props {
  date: DayKey
  onDateChange: (d: DayKey) => void
  onAdd: (meal: MealSlot) => void
  /** Ouvre « Que manger ? ». */
  onIdeas: () => void
  onSettings: () => void
  /** « Enregistrer comme repas » : ouvre l'éditeur de repas pré-rempli. */
  onSaveAsMeal: (entries: Entry[]) => void
  /** Bouton photo universel. */
  onPhoto: () => void
}

/** Écran principal : la journée en cours. */
export function JournalScreen({ date, onDateChange, onAdd, onIdeas, onPhoto, onSettings, onSaveAsMeal }: Props) {
  const { goals } = useSettings()
  const day = useDay(date)
  const entries = useEntries(date)
  const [calendar, setCalendar] = useState(false)
  const [menu, setMenu] = useState(false)
  const [food, setFood] = useState<FoodTarget | null>(null)
  // Copier un moment de repas vers d'autres dates, ou depuis une autre date.
  const [copyTo, setCopyTo] = useState<MealSlot | null>(null)
  const [copyToSlot, setCopyToSlot] = useState<MealSlot>('breakfast')
  const [copyFrom, setCopyFrom] = useState<MealSlot | null>(null)

  const targets = dayTargets(goals, day.training, day.kcalAdjust)
  const totals = sumNutrients((entries ?? []).map((e) => e.totals))
  const today = todayKey()
  const recents = useRecents(60)
  const pace = date === today ? proteinPace(targets.protein, totals.protein, recents?.list ?? []) : undefined

  // Bilan de la semaine dernière : créé à la première ouverture de la semaine, affiché jusqu'à ce qu'on le ferme.
  useEffect(() => { void ensureLastWeekReview(); void ensureMonthlyAdjust() }, [])
  const review = useLiveQuery(() => db.reviews.orderBy('week').last(), [])
  const rel = date === today ? "Aujourd'hui" : date === addDays(today, -1) ? 'Hier' : date === addDays(today, 1) ? 'Demain' : null

  const remove = async (ids: number[]) => {
    const removed = await deleteEntries(ids)
    showToast(removed.length > 1 ? `${removed.length} aliments supprimés` : 'Aliment supprimé', {
      label: 'Annuler',
      run: () => restoreEntries(removed),
    })
  }

  const byMeal = (m: MealSlot) => (entries ?? []).filter((e) => e.meal === m)

  /** Copie avec possibilité d'annuler. */
  const doCopy = async (from: DayKey, slot: MealSlot, to: DayKey[], toSlot: MealSlot) => {
    const ids = await copyMeal(from, slot, to, toSlot)
    if (!ids.length) return showToast('Rien à copier : ce repas est vide ce jour-là')
    const n = ids.length / to.length
    const what = `${n} aliment${n > 1 ? 's' : ''} copié${n > 1 ? 's' : ''}`
    showToast(to.length > 1 ? `${what} sur ${to.length} jours` : from === date ? `${what} le ${shortDate(fromKey(to[0]))}` : `${what} ${MEAL_TO[toSlot]}`, {
      label: 'Annuler',
      run: () => deleteEntries(ids).then(() => undefined),
    })
  }

  return (
    <>
      {/* En-tête : ‹ date › et menu « … » */}
      <header className="pt-header sticky top-0 z-20 bg-bg">
        <div className="flex h-12 items-center px-1">
          <div className="flex min-w-0 flex-1 items-center justify-center">
            <button onClick={() => onDateChange(addDays(date, -1))} aria-label="Jour précédent" className="pressable grid size-11 place-items-center text-muted">
              <IconChevronLeft width={22} height={22} strokeWidth={2.4} />
            </button>
            <button onClick={() => setCalendar(true)} className="pressable flex min-h-11 items-center px-2 text-[17px] font-semibold whitespace-nowrap">
              {rel && <span className="text-[15px] font-normal text-muted">{rel} ·&nbsp;</span>}
              {shortDate(fromKey(date))}
            </button>
            <button onClick={() => onDateChange(addDays(date, 1))} aria-label="Jour suivant" className="pressable grid size-11 place-items-center text-muted">
              <IconChevronRight width={22} height={22} strokeWidth={2.4} />
            </button>
          </div>
          <button onClick={() => setMenu(true)} aria-label="Menu" className="pressable grid size-11 place-items-center text-white">
            <IconMore width={24} height={24} />
          </button>
        </div>
      </header>

      <div className="space-y-3 px-4 pt-2">
        {date === today && review && !review.dismissed && <ReviewCard review={review} />}
        {date === today && <AdjustCard />}
        {date === today && <PhotoReminderCard />}
        {date === today && entries && <RoutineCard date={date} entries={entries} />}
        <Rings totals={totals} targets={targets} pace={pace} />
        <MoreNutrients
          bars={[
            { label: 'Fibres', value: totals.fiber, goal: targets.fiber, unit: 'g', color: 'var(--color-fiber)', kind: 'objectif' },
            { label: 'Sucres', value: totals.sugars, goal: targets.sugars, unit: 'g', color: 'var(--color-carbs)', kind: 'repère', max: true },
            { label: 'Sel', value: totals.salt, goal: targets.salt, unit: 'g', color: '#AEAEB2', kind: 'repère', max: true },
            { label: 'Graisses saturées', value: totals.satFat, goal: targets.satFat, unit: 'g', color: 'var(--color-fat)', kind: 'repère', max: true },
          ]}
        />
        <WeekBudgetCard date={date} />
        <PlannedToday date={date} />
        <div className="grid grid-cols-2 gap-2.5 [&>button]:mt-0">
          <PhotoBigButton onClick={onPhoto} compact />
          <IdeasButton onClick={onIdeas} />
        </div>
        <WaterCard day={day} goalMl={goals.waterMl} />
        <ChecklistCard day={day} />
        <div className="pt-3">
          <DayInfoCard day={day} kcalRest={goals.kcalRest} kcalTraining={goals.kcalTraining} stepsGoal={goals.steps} />
        </div>

        {entries?.length === 0 && <CopyYesterday date={date} />}

        {entries && MEAL_ORDER.map((m) => (
          <MealSection
            key={m}
            meal={m}
            entries={byMeal(m)}
            onAdd={() => onAdd(m)}
            onOpenEntry={(entry: Entry) => setFood({ kind: 'edit', entry })}
            onDeleteEntries={remove}
            onCopyTo={() => { setCopyToSlot(m); setCopyTo(m) }}
            onCopyFrom={() => setCopyFrom(m)}
            onSaveAsMeal={() => onSaveAsMeal(byMeal(m))}
          />
        ))}
      </div>

      <CalendarSheet open={calendar} value={date} onClose={() => setCalendar(false)} onPick={onDateChange} />
      <FoodSheet target={food} onClose={() => setFood(null)} />

      <MultiDateSheet
        open={!!copyTo}
        title={copyTo ? `Copier ${MEAL_THE[copyTo]} vers…` : ''}
        focus={date}
        onClose={() => setCopyTo(null)}
        onConfirm={(dates) => copyTo && doCopy(date, copyTo, dates, copyToSlot)}
        confirmLabel={(n) => (n > 1 ? `Copier vers ${n} jours` : 'Copier')}
      >
        <p className="mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Dans le moment</p>
        <Chips value={copyToSlot} onChange={setCopyToSlot} options={MEAL_ORDER.map((m) => ({ value: m, label: MEAL_SHORT[m] }))} />
      </MultiDateSheet>
      <CalendarSheet
        open={!!copyFrom}
        value={addDays(date, -1)}
        title={copyFrom ? `Copier ${MEAL_THE[copyFrom]} depuis…` : undefined}
        onClose={() => setCopyFrom(null)}
        onPick={(from) => copyFrom && doCopy(from, copyFrom, [date], copyFrom)}
      />
      <ActionSheet
        open={menu}
        onClose={() => setMenu(false)}
        actions={[
          ...(date !== today ? [{ label: "Revenir à aujourd'hui", onSelect: () => onDateChange(today) }] : []),
          { label: 'Choisir une date', onSelect: () => setCalendar(true) },
          { label: 'Réglages', onSelect: onSettings },
        ]}
      />
    </>
  )
}

/** Jour vide : proposer de recopier les repas de la veille. */
function CopyYesterday({ date }: { date: DayKey }) {
  const yesterday = addDays(date, -1)
  const count = useLiveQuery(() => db.entries.where('date').equals(yesterday).count(), [yesterday])
  if (!count) return null
  return (
    <button
      onClick={async () => {
        const n = await copyDay(yesterday, date)
        showToast(`${n} aliment${n > 1 ? 's' : ''} copié${n > 1 ? 's' : ''}`)
      }}
      className="pressable min-h-12 w-full rounded-2xl bg-white/8 text-[16px] font-semibold text-accent"
    >
      Copier les repas d'hier ({count})
    </button>
  )
}
