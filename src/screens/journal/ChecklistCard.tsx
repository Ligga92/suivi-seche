import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { IconTrash } from '../../components/icons'
import { db } from '../../db/db'
import { DEFAULT_SETTINGS, useSettings } from '../../db/settings'
import type { ChecklistItem, Day } from '../../db/types'
import { DEFAULT_CHECKLIST, isChecked, toggleCheck, useChecklistStreak } from '../../lib/checklist'

const AUTO_NOTE: Record<NonNullable<ChecklistItem['auto']>, string> = {
  water: "coché quand l'objectif d'eau est atteint",
  steps: "coché quand l'objectif de pas est atteint",
  weight: 'coché quand une pesée est notée',
}

async function saveChecklist(items: ChecklistItem[]) {
  const s = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
  await db.settings.put({ ...s, checklist: items })
}

/** Checklist du jour, avec la série discrète des jours où tout est coché. */
export function ChecklistCard({ day }: { day: Day }) {
  const settings = useSettings()
  const items = settings.checklist ?? DEFAULT_CHECKLIST
  const weighed = useLiveQuery(async () => (await db.weights.where('date').equals(day.date).count()) > 0, [day.date]) ?? false
  const streak = useChecklistStreak(items)
  const [edit, setEdit] = useState(false)
  if (!items.length && !edit) return null

  const done = items.filter((i) => isChecked(i, day, weighed, settings.goals)).length
  return (
    <div className="rounded-2xl bg-card px-4 py-3">
      <div className="flex items-baseline justify-between">
        <p className="text-[15px] font-semibold">
          Checklist <span className="tabular font-normal text-muted">· {done}/{items.length}</span>
        </p>
        <div className="flex items-baseline gap-3">
          {!!streak && streak > 1 && <span className="tabular text-[12px] text-muted">🔥 {streak} j d'affilée</span>}
          <button onClick={() => setEdit(true)} className="pressable min-h-8 text-[14px] text-accent">Modifier</button>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {items.map((i) => {
          const on = isChecked(i, day, weighed, settings.goals)
          const auto = !!i.auto && !day.checks?.includes(i.id)
          return (
            <button
              key={i.id}
              onClick={() => (!i.auto || !on || !auto) && toggleCheck(day.date, i.id)}
              className={`pressable flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium transition-colors ${on ? 'bg-kcal/20 text-kcal' : 'bg-white/8 text-white'}`}
            >
              <span className={`grid size-[18px] place-items-center rounded-full border text-[11px] ${on ? 'border-kcal bg-kcal text-black' : 'border-white/30'}`}>{on ? '✓' : ''}</span>
              {i.label}
            </button>
          )
        })}
      </div>
      <ChecklistEditor open={edit} items={items} onClose={() => setEdit(false)} />
    </div>
  )
}

function ChecklistEditor({ open, items, onClose }: { open: boolean; items: ChecklistItem[]; onClose: () => void }) {
  const [label, setLabel] = useState('')
  const add = async () => {
    const l = label.trim()
    if (!l) return
    await saveChecklist([...items, { id: `c${Date.now()}`, label: l }])
    setLabel('')
  }
  const missingAuto = DEFAULT_CHECKLIST.filter((d) => d.auto && !items.some((i) => i.id === d.id))
  return (
    <BottomSheet open={open} onClose={onClose} title="Ma checklist">
      <div className="pt-1 pb-2">
        <div className="overflow-hidden rounded-xl bg-card2">
          {items.map((i, k) => (
            <div key={i.id} className={`flex min-h-12 items-center gap-3 px-4 ${k < items.length - 1 ? 'border-b border-sep' : ''}`}>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px]">{i.label}</span>
                {i.auto && <span className="block text-[12px] text-muted">Auto : {AUTO_NOTE[i.auto]}</span>}
              </span>
              <button onClick={() => saveChecklist(items.filter((x) => x.id !== i.id))} aria-label={`Retirer ${i.label}`} className="pressable grid size-10 place-items-center text-fat">
                <IconTrash width={19} height={19} />
              </button>
            </div>
          ))}
          {!items.length && <p className="px-4 py-3 text-[15px] text-muted">Checklist vide : elle n'apparaît plus dans le Journal.</p>}
        </div>
        <div className="mt-3 flex gap-2">
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            placeholder="Ajouter (ex. Magnésium, Étirements)"
            className="min-h-12 min-w-0 flex-1 rounded-xl bg-card px-4 outline-none placeholder:text-muted"
          />
          <button onClick={add} disabled={!label.trim()} className="pressable min-h-12 rounded-xl bg-accent px-4 font-semibold text-white disabled:opacity-40">Ajouter</button>
        </div>
        {missingAuto.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {missingAuto.map((d) => (
              <button key={d.id} onClick={() => saveChecklist([...items, d])} className="pressable min-h-9 rounded-full bg-white/8 px-3 text-[14px] text-accent">+ {d.label} (auto)</button>
            ))}
          </div>
        )}
        <button onClick={onClose} className="pressable mt-4 min-h-[52px] w-full rounded-2xl bg-white/8 text-[17px] font-semibold">Terminé</button>
      </div>
    </BottomSheet>
  )
}
