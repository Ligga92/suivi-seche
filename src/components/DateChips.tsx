import type { DayKey } from '../db/types'
import { addDays, fromKey, todayKey } from '../lib/date'

/**
 * Rangée des 7 jours à partir de `base`, en multi-sélection (pratique pour le meal prep).
 * Il reste toujours au moins une date choisie.
 */
export function DateChips({ base, value, onChange }: { base: DayKey; value: DayKey[]; onChange: (v: DayKey[]) => void }) {
  const today = todayKey()
  const days = Array.from({ length: 7 }, (_, i) => addDays(base, i))
  const toggle = (k: DayKey) => {
    if (value.includes(k)) {
      if (value.length > 1) onChange(value.filter((x) => x !== k))
    } else onChange([...value, k].sort())
  }
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
      {days.map((k) => {
        const d = fromKey(k)
        const on = value.includes(k)
        const wd = k === today ? 'Auj.' : k === addDays(today, 1) ? 'Dem.' : d.toLocaleDateString('fr-FR', { weekday: 'short' })
        return (
          <button
            key={k}
            onClick={() => toggle(k)}
            aria-pressed={on}
            className={`pressable flex h-[58px] w-[52px] shrink-0 flex-col items-center justify-center rounded-2xl transition-colors ${
              on ? 'bg-white text-black' : 'bg-white/8 text-white'
            }`}
          >
            <span className={`text-[12px] font-medium capitalize ${on ? 'text-black/60' : 'text-muted'}`}>{wd}</span>
            <span className="tabular text-[18px] leading-tight font-semibold">{d.getDate()}</span>
          </button>
        )
      })}
    </div>
  )
}
