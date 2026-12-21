import { useState } from 'react'
import { ActionSheet } from '../../components/ActionSheet'
import { db } from '../../db/db'
import { deleteEntries } from '../../db/journal'
import { addItemsToJournal, itemsFromEntries } from '../../db/meals'
import { DEFAULT_SETTINGS, useSettings } from '../../db/settings'
import type { DayKey, Entry } from '../../db/types'
import { fmt } from '../../lib/format'
import { MEAL_TO } from '../../lib/meals'
import { quantityText } from '../../lib/portions'
import { ROUTINE_TITLE, useRoutines, type Routine } from '../../lib/routines'
import { showToast } from '../../lib/toast'

/** « Ton petit-déj habituel ? » : à l'heure habituelle, si ce moment est encore vide aujourd'hui. */
export function RoutineCard({ date, entries }: { date: DayKey; entries: Entry[] }) {
  const settings = useSettings()
  const routines = useRoutines()
  const [menu, setMenu] = useState<Routine | null>(null)
  const now = new Date()
  const h = now.getHours() + now.getMinutes() / 60
  const off = new Set(settings.routinesOff ?? [])
  const skipped = new Set(settings.routineSkip?.date === date ? settings.routineSkip.keys : [])
  const filled = new Set(entries.map((e) => e.meal))
  const seen = new Set<string>()
  // Une seule proposition par moment de repas, de 30 min avant à 3 h après l'heure habituelle.
  const shown = (routines ?? []).filter((r) => {
    if (off.has(r.key) || skipped.has(r.key) || filled.has(r.meal) || seen.has(r.meal)) return false
    if (h < r.hour - 0.5 || h > r.hour + 3) return false
    seen.add(r.meal)
    return true
  })
  if (!shown.length) return null

  const save = async (patch: Partial<typeof settings>) => {
    const s = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
    await db.settings.put({ ...s, ...patch })
  }
  const skip = (r: Routine) => save({ routineSkip: { date, keys: [...skipped, r.key] } })
  const disable = (r: Routine) => {
    void save({ routinesOff: [...off, r.key] })
    showToast('Routine désactivée', { label: 'Annuler', run: () => save({ routinesOff: [...off] }) })
  }
  const add = async (r: Routine) => {
    const ids = await addItemsToJournal(itemsFromEntries(r.entries), [date], r.meal)
    showToast(`Ajouté ${MEAL_TO[r.meal]}`, { label: 'Annuler', run: () => deleteEntries(ids).then(() => undefined) })
  }

  return (
    <>
      {shown.map((r) => (
        <div key={r.key} className="rounded-2xl bg-card p-4">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[16px] font-semibold">{ROUTINE_TITLE[r.meal]}</p>
            <p className="tabular shrink-0 text-[15px] font-semibold">{fmt(r.kcal)} <span className="text-[13px] font-normal text-muted">kcal</span></p>
          </div>
          <p className="mt-1 text-[14px] leading-snug text-muted">
            {r.entries.map((e) => `${e.name} (${quantityText(e)})`).join(' · ')}
          </p>
          <div className="mt-3 grid grid-cols-[1fr_1fr_auto] gap-2">
            <button onClick={() => add(r)} className="pressable min-h-11 rounded-xl bg-accent text-[15px] font-semibold text-white">Ajouter</button>
            <button onClick={() => skip(r)} className="pressable min-h-11 rounded-xl bg-white/8 text-[15px] font-medium text-muted">Pas aujourd'hui</button>
            <button onClick={() => setMenu(r)} aria-label="Plus d'options" className="pressable min-h-11 w-11 rounded-xl bg-white/8 text-[18px] text-muted">…</button>
          </div>
        </div>
      ))}
      <ActionSheet
        open={!!menu}
        title={menu ? `Repas noté ${menu.days} fois ces 3 dernières semaines` : undefined}
        onClose={() => setMenu(null)}
        actions={menu ? [{ label: 'Ne plus me le proposer', destructive: true, onSelect: () => disable(menu) }] : []}
      />
    </>
  )
}
