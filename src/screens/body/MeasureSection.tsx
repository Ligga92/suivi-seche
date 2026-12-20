import { useEffect, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { ChartCard, longDate } from '../../components/charts'
import { DateField, FormField, parseNum, showNum } from '../../components/FormField'
import { deleteMeasurement, MEASURES, saveMeasurement, type MeasureKey } from '../../db/body'
import type { DayKey, Measurement } from '../../db/types'
import { todayKey } from '../../lib/date'
import { fmt1 } from '../../lib/format'
import { showToast } from '../../lib/toast'
import { AddButton } from './WeightSection'

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt1(Math.abs(n))}`

/** Mensurations : tableau début / dernière / écart, et historique des relevés. */
export function MeasureSection({ list }: { list: Measurement[] }) {
  const [edit, setEdit] = useState<{ open: boolean; m?: Measurement }>({ open: false })

  // Pour chaque mesure : premier et dernier relevé où elle est renseignée.
  const rows = MEASURES.map(({ key, label }) => {
    const withV = list.filter((m) => m[key] !== undefined)
    return { key, label, first: withV[0]?.[key], last: withV.at(-1)?.[key], n: withV.length }
  })
  const history = [...list].reverse()

  return (
    <ChartCard title="Mensurations" subtitle="En cm, mesurées au même endroit à chaque fois" right={<AddButton label="Mesures" onClick={() => setEdit({ open: true })} />}>
      {list.length === 0 ? (
        <p className="text-[15px] leading-snug text-muted">Aucun relevé. Mesure-toi toutes les 2 à 4 semaines : le tour de taille baisse souvent même quand la balance stagne.</p>
      ) : (
        <>
          <div className="tabular grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-4 text-[15px]">
            <span />
            <span className="pb-1 text-right text-[12px] text-muted">Début</span>
            <span className="pb-1 text-right text-[12px] text-muted">Dernière</span>
            <span className="pb-1 text-right text-[12px] text-muted">Écart</span>
            {rows.map((r) => (
              <Line key={r.key} label={r.label} first={r.first} last={r.last} n={r.n} />
            ))}
          </div>
          <p className="mt-4 mb-1.5 text-[13px] text-muted">Relevés</p>
          <div className="overflow-hidden rounded-xl bg-white/5">
            {history.map((m, i) => (
              <button
                key={m.id}
                onClick={() => setEdit({ open: true, m })}
                className={`row-press flex min-h-11 w-full items-center gap-3 px-3 text-left ${i < history.length - 1 ? 'border-b border-sep' : ''}`}
              >
                <span className="flex-1 text-[15px]">{longDate(m.date)}</span>
                <span className="text-[13px] text-muted">
                  {MEASURES.filter((x) => m[x.key] !== undefined).length} mesure{MEASURES.filter((x) => m[x.key] !== undefined).length > 1 ? 's' : ''}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      <MeasureSheet open={edit.open} m={edit.m} last={list.at(-1)} onClose={() => setEdit((e) => ({ ...e, open: false }))} />
    </ChartCard>
  )
}

function Line({ label, first, last, n }: { label: string; first?: number; last?: number; n: number }) {
  const diff = n > 1 && first !== undefined && last !== undefined ? last - first : undefined
  return (
    <>
      <span className="border-t border-sep py-2">{label}</span>
      <span className="border-t border-sep py-2 text-right text-muted">{first !== undefined ? fmt1(first) : '—'}</span>
      <span className="border-t border-sep py-2 text-right font-semibold">{last !== undefined ? fmt1(last) : '—'}</span>
      <span className="border-t border-sep py-2 text-right text-muted">{diff !== undefined ? signed(diff) : '—'}</span>
    </>
  )
}

type Texts = Record<MeasureKey, string>
const emptyTexts = (): Texts => ({ waistCm: '', hipsCm: '', chestCm: '', armCm: '', thighCm: '' })

/** Saisie ou modification d'un relevé de mensurations. */
function MeasureSheet({ open, m, last, onClose }: { open: boolean; m?: Measurement; last?: Measurement; onClose: () => void }) {
  const [date, setDate] = useState<DayKey>(todayKey())
  const [texts, setTexts] = useState<Texts>(emptyTexts)

  useEffect(() => {
    if (!open) return
    setDate(m?.date ?? todayKey())
    const t = emptyTexts()
    if (m) for (const { key } of MEASURES) t[key] = showNum(m[key])
    setTexts(t)
  }, [open, m])

  const values = Object.fromEntries(MEASURES.map(({ key }) => [key, parseNum(texts[key])])) as Record<MeasureKey, number | undefined>
  const valid = MEASURES.some(({ key }) => values[key] !== undefined && values[key]! >= 10 && values[key]! <= 250)

  const save = async () => {
    if (!valid) return
    const rec: Measurement = { date }
    if (m?.id !== undefined) rec.id = m.id
    for (const { key } of MEASURES) {
      const v = values[key]
      if (v !== undefined && v >= 10 && v <= 250) rec[key] = Math.round(v * 10) / 10
    }
    await saveMeasurement(rec)
    showToast('Mensurations enregistrées')
    onClose()
  }
  const remove = async () => {
    if (m?.id === undefined) return
    const copy = { ...m }
    await deleteMeasurement(m.id)
    onClose()
    showToast('Relevé supprimé', { label: 'Annuler', run: () => saveMeasurement(copy) })
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={m ? 'Modifier le relevé' : 'Nouvelles mensurations'}>
      <div className="overflow-hidden rounded-xl bg-card">
        <DateField value={date} onChange={setDate} max={todayKey()} />
        {MEASURES.map(({ key, label }, i) => (
          <FormField
            key={key}
            label={label}
            value={texts[key]}
            onChange={(v) => setTexts((t) => ({ ...t, [key]: v }))}
            unit="cm"
            placeholder={!m && last?.[key] !== undefined ? showNum(last[key]) : '—'}
            last={i === MEASURES.length - 1}
          />
        ))}
      </div>
      <p className="mt-2 px-1 text-[13px] leading-snug text-muted">
        Remplis seulement ce que tu as mesuré. En gris : ton dernier relevé. Taille : au niveau du nombril, ventre relâché. Bras : contracté, au plus large.
      </p>
      <button
        onClick={save}
        disabled={!valid}
        className="pressable mt-5 min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40"
      >
        Enregistrer
      </button>
      {m && (
        <button onClick={remove} className="pressable mt-2 min-h-11 w-full text-[16px] font-medium text-fat">
          Supprimer le relevé
        </button>
      )}
    </BottomSheet>
  )
}
