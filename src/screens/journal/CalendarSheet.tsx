import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { IconChevronLeft, IconChevronRight } from '../../components/icons'
import { db } from '../../db/db'
import type { DayKey } from '../../db/types'
import { fromKey, toKey, todayKey } from '../../lib/date'

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

/** Calendrier mensuel. Un point sous les jours qui ont des aliments notés. */
export function CalendarSheet({ open, value, onClose, onPick }: {
  open: boolean
  value: DayKey
  onClose: () => void
  onPick: (d: DayKey) => void
}) {
  const v = fromKey(value)
  const [month, setMonth] = useState({ y: v.getFullYear(), m: v.getMonth() })
  // À chaque ouverture, on revient au mois du jour affiché.
  useEffect(() => {
    if (open) setMonth({ y: fromKey(value).getFullYear(), m: fromKey(value).getMonth() })
  }, [open, value])
  const first = new Date(month.y, month.m, 1, 12)
  const daysInMonth = new Date(month.y, month.m + 1, 0).getDate()
  const offset = (first.getDay() + 6) % 7 // lundi en premier
  const start = toKey(first)
  const end = toKey(new Date(month.y, month.m, daysInMonth, 12))

  // Jours du mois qui ont au moins une entrée.
  const logged = useLiveQuery(
    async () => new Set((await db.entries.where('date').between(start, end, true, true).keys()) as string[]),
    [start, end],
  )

  const shift = (n: number) => setMonth(({ y, m }) => {
    const d = new Date(y, m + n, 1)
    return { y: d.getFullYear(), m: d.getMonth() }
  })
  const title = first.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
  const today = todayKey()

  return (
    <BottomSheet open={open} onClose={onClose}>
      <div className="flex items-center justify-between pt-2 pb-3">
        <button onClick={() => shift(-1)} aria-label="Mois précédent" className="pressable grid size-11 place-items-center text-accent">
          <IconChevronLeft width={22} height={22} strokeWidth={2.4} />
        </button>
        <span className="text-[17px] font-semibold capitalize">{title}</span>
        <button onClick={() => shift(1)} aria-label="Mois suivant" className="pressable grid size-11 place-items-center text-accent">
          <IconChevronRight width={22} height={22} strokeWidth={2.4} />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[12px] font-medium text-muted">
        {WEEKDAYS.map((w, i) => <span key={i} className="pb-2">{w}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-y-1 pb-3">
        {Array.from({ length: offset }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const k = toKey(new Date(month.y, month.m, i + 1, 12))
          const selected = k === value
          const isToday = k === today
          return (
            <button
              key={k}
              onClick={() => { onPick(k); onClose() }}
              className="pressable flex h-12 flex-col items-center justify-center"
            >
              <span
                className={`tabular grid size-9 place-items-center rounded-full text-[17px] ${
                  selected ? 'bg-accent font-semibold text-white' : isToday ? 'font-semibold text-accent' : ''
                }`}
              >
                {i + 1}
              </span>
              <span className={`mt-0.5 size-1 rounded-full ${logged?.has(k) ? 'bg-kcal' : 'bg-transparent'}`} />
            </button>
          )
        })}
      </div>
      {value !== today && (
        <button onClick={() => { onPick(today); onClose() }} className="pressable mb-2 min-h-11 w-full rounded-xl bg-white/8 text-[17px] font-medium text-accent">
          Aujourd'hui
        </button>
      )}
    </BottomSheet>
  )
}
