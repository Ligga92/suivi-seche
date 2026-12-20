import { useState } from 'react'
import { ActionSheet } from '../../components/ActionSheet'
import { IconMore, IconPlus } from '../../components/icons'
import type { Entry, MealSlot } from '../../db/types'
import { fmt } from '../../lib/format'
import { MEAL_LABELS } from '../../lib/meals'
import { EntryRow } from './EntryRow'

interface Props {
  meal: MealSlot
  entries: Entry[]
  onAdd: () => void
  onOpenEntry: (e: Entry) => void
  onDeleteEntries: (ids: number[]) => void
  onCopyTo: () => void
  onCopyFrom: () => void
  onSaveAsMeal: () => void
}

/** Une section de repas : en-tête (total, +, …) puis la liste des aliments. */
export function MealSection({ meal, entries, onAdd, onOpenEntry, onDeleteEntries, onCopyTo, onCopyFrom, onSaveAsMeal }: Props) {
  const [menu, setMenu] = useState(false)
  const kcal = entries.reduce((s, e) => s + e.totals.kcal, 0)

  return (
    <section className="mb-4">
      <div className="flex min-h-11 items-center gap-1 pr-0 pl-1">
        <h2 className="flex-1 text-[20px] font-bold tracking-tight">{MEAL_LABELS[meal]}</h2>
        {entries.length > 0 && <span className="tabular mr-1 text-[15px] font-semibold text-muted">{fmt(kcal)} kcal</span>}
        <button onClick={onAdd} aria-label={`Ajouter ${MEAL_LABELS[meal]}`} className="pressable grid size-11 place-items-center text-accent">
          <IconPlus width={24} height={24} strokeWidth={2.4} />
        </button>
        <button onClick={() => setMenu(true)} aria-label="Options du repas" className="pressable -mr-2 grid size-11 place-items-center text-muted">
          <IconMore width={22} height={22} />
        </button>
      </div>

      {entries.length > 0 ? (
        <div className="overflow-hidden rounded-2xl bg-card">
          {entries.map((e, i) => (
            <div key={e.id} className="relative">
              <EntryRow entry={e} onOpen={() => onOpenEntry(e)} onDelete={() => onDeleteEntries([e.id!])} />
              {i < entries.length - 1 && <div className="pointer-events-none absolute right-0 bottom-0 left-4 h-px bg-sep" />}
            </div>
          ))}
        </div>
      ) : (
        <button onClick={onAdd} className="pressable flex min-h-12 w-full items-center rounded-2xl border border-dashed border-sep px-4 text-[15px] text-muted">
          Ajouter un aliment
        </button>
      )}

      <ActionSheet
        open={menu}
        title={MEAL_LABELS[meal]}
        onClose={() => setMenu(false)}
        actions={
          entries.length
            ? [
                { label: 'Copier vers…', onSelect: onCopyTo },
                { label: 'Copier depuis…', onSelect: onCopyFrom },
                { label: 'Enregistrer comme repas', onSelect: onSaveAsMeal },
                { label: 'Tout supprimer', destructive: true, onSelect: () => onDeleteEntries(entries.map((e) => e.id!)) },
              ]
            : [{ label: 'Copier depuis…', onSelect: onCopyFrom }]
        }
      />
    </section>
  )
}
