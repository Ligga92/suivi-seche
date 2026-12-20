import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { ActionSheet } from '../../components/ActionSheet'
import { IconChevronLeft, IconChevronRight, IconMore } from '../../components/icons'
import { db } from '../../db/db'
import { copyDay, deleteEntries, restoreEntries, useDay, useEntries } from '../../db/journal'
import { useSettings } from '../../db/settings'
import type { DayKey, Entry, MealSlot } from '../../db/types'
import { addDays, fromKey, todayKey } from '../../lib/date'
import { shortDate } from '../../lib/format'
import { MEAL_ORDER } from '../../lib/meals'
import { dayTargets, sumNutrients } from '../../lib/nutrition'
import { showToast } from '../../lib/toast'
import { FoodSheet, type FoodTarget } from '../add/FoodSheet'
import { CalendarSheet } from './CalendarSheet'
import { DayInfoCard, WaterCard } from './DayCards'
import { MealSection } from './MealSection'
import { MoreNutrients } from './MoreNutrients'
import { Rings } from './Rings'

interface Props {
  date: DayKey
  onDateChange: (d: DayKey) => void
  onAdd: (meal: MealSlot) => void
  onSettings: () => void
}

/** Écran principal : la journée en cours. */
export function JournalScreen({ date, onDateChange, onAdd, onSettings }: Props) {
  const { goals } = useSettings()
  const day = useDay(date)
  const entries = useEntries(date)
  const [calendar, setCalendar] = useState(false)
  const [menu, setMenu] = useState(false)
  const [food, setFood] = useState<FoodTarget | null>(null)

  const targets = dayTargets(goals, day.training)
  const totals = sumNutrients((entries ?? []).map((e) => e.totals))
  const today = todayKey()
  const rel = date === today ? "Aujourd'hui" : date === addDays(today, -1) ? 'Hier' : date === addDays(today, 1) ? 'Demain' : null

  const remove = async (ids: number[]) => {
    const removed = await deleteEntries(ids)
    showToast(removed.length > 1 ? `${removed.length} aliments supprimés` : 'Aliment supprimé', {
      label: 'Annuler',
      run: () => restoreEntries(removed),
    })
  }

  const byMeal = (m: MealSlot) => (entries ?? []).filter((e) => e.meal === m)

  return (
    <>
      {/* En-tête : ‹ date › et menu « … » */}
      <header className="pt-safe sticky top-0 z-20 bg-bg/85 backdrop-blur-xl">
        <div className="flex h-14 items-center px-1">
          <div className="w-11" />
          <div className="flex flex-1 items-center justify-center">
            <button onClick={() => onDateChange(addDays(date, -1))} aria-label="Jour précédent" className="pressable grid size-11 place-items-center text-muted">
              <IconChevronLeft width={22} height={22} strokeWidth={2.4} />
            </button>
            <button onClick={() => setCalendar(true)} className="pressable flex min-w-[150px] flex-col items-center">
              <span className="text-[12px] leading-none font-medium text-muted">{rel ?? ' '}</span>
              <span className="mt-0.5 text-[17px] font-semibold">{shortDate(fromKey(date))}</span>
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
        <Rings totals={totals} targets={targets} />
        <MoreNutrients
          bars={[
            { label: 'Fibres', value: totals.fiber, goal: targets.fiber, unit: 'g', color: 'var(--color-fiber)', kind: 'objectif' },
            { label: 'Sucres', value: totals.sugars, goal: targets.sugars, unit: 'g', color: 'var(--color-carbs)', kind: 'repère', max: true },
            { label: 'Sel', value: totals.salt, goal: targets.salt, unit: 'g', color: '#AEAEB2', kind: 'repère', max: true },
            { label: 'Graisses saturées', value: totals.satFat, goal: targets.satFat, unit: 'g', color: 'var(--color-fat)', kind: 'repère', max: true },
          ]}
        />
        <WaterCard day={day} goalMl={goals.waterMl} />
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
          />
        ))}
      </div>

      <CalendarSheet open={calendar} value={date} onClose={() => setCalendar(false)} onPick={onDateChange} />
      <FoodSheet target={food} onClose={() => setFood(null)} />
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
