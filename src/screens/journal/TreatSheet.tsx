import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { Chips } from '../../components/Chips'
import { IconMinus, IconPlus, IconTrash } from '../../components/icons'
import { fromKey, addDays, todayKey } from '../../lib/date'
import { fmt, shortDate } from '../../lib/format'
import { addTreat, deleteTreat, useUpcomingTreats } from '../../lib/treats'
import { showToast } from '../../lib/toast'
import { weekStart } from '../../lib/week'

const KINDS = ['Soirée', 'Resto', 'Anniversaire', 'Repas de famille', 'Apéro']

/** Annoncer un écart à venir : date, type, estimation (kcal). */
export function TreatSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const upcoming = useUpcomingTreats()
  const today = todayKey()
  const [date, setDate] = useState(addDays(today, 1))
  const [label, setLabel] = useState(KINDS[0])
  const [kcal, setKcal] = useState(800)

  useEffect(() => { if (open) { setDate(addDays(today, 1)); setLabel(KINDS[0]); setKcal(800) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const daysBefore = Math.max(0, Math.round((fromKey(date).getTime() - fromKey(weekStart(date) > today ? weekStart(date) : today).getTime()) / 86400000))
  const save = async () => {
    await addTreat({ date, label, kcal })
    showToast(`${label} prévu : +${fmt(kcal)} kcal ce jour-là`)
    onClose()
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Prévoir un écart">
      <div className="pt-1 pb-2">
        <p className="mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Quoi ?</p>
        <Chips value={label} onChange={setLabel} options={KINDS.map((k) => ({ value: k, label: k }))} />

        <p className="mt-5 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Quand ?</p>
        <input
          type="date"
          value={date}
          min={today}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          className="min-h-12 w-full rounded-xl bg-card px-4 text-[17px] outline-none"
        />

        <p className="mt-5 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Estimation</p>
        <div className="flex items-center justify-between rounded-xl bg-card px-3 py-2">
          <button onClick={() => setKcal((k) => Math.max(100, k - 100))} aria-label="Moins" className="pressable grid size-11 place-items-center rounded-full bg-white/8"><IconMinus width={20} height={20} /></button>
          <p className="tabular text-[24px] font-semibold">+{fmt(kcal)} <span className="text-[15px] font-normal text-muted">kcal</span></p>
          <button onClick={() => setKcal((k) => Math.min(3000, k + 100))} aria-label="Plus" className="pressable grid size-11 place-items-center rounded-full bg-white/8"><IconPlus width={20} height={20} /></button>
        </div>
        <p className="mt-2 px-1 text-[13px] leading-snug text-muted">
          Le jour J, ton objectif monte de {fmt(kcal)} kcal.{' '}
          {daysBefore > 0
            ? `Les ${daysBefore > 1 ? `${daysBefore} jours` : 'jour'} d'avant de la même semaine baissent un peu pour garder la marge (jamais sous 1 800 kcal).`
            : "Pas de jour avant dans la semaine : la marge est prise sur les jours d'après."}
        </p>

        <button onClick={save} className="pressable mt-4 min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white">Prévoir</button>

        {upcoming && upcoming.length > 0 && (
          <>
            <p className="mt-6 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Écarts prévus</p>
            <div className="overflow-hidden rounded-xl bg-card">
              {upcoming.map((t, i) => (
                <div key={t.id} className={`flex min-h-12 items-center gap-3 px-4 ${i < upcoming.length - 1 ? 'border-b border-sep' : ''}`}>
                  <span className="flex-1 text-[15px]">{t.label} · <span className="capitalize">{shortDate(fromKey(t.date))}</span></span>
                  <span className="tabular text-[14px] text-muted">+{fmt(t.kcal)} kcal</span>
                  <button onClick={() => deleteTreat(t.id!)} aria-label="Supprimer" className="pressable grid size-10 place-items-center text-fat"><IconTrash width={19} height={19} /></button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  )
}
