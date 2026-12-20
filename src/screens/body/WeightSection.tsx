import { useEffect, useMemo, useState } from 'react'
import { ComposedChart, CartesianGrid, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BottomSheet } from '../../components/BottomSheet'
import { CHART, ChartCard, Legend, longDate, niceTicks, TipBox, tickDate, tickStyle } from '../../components/charts'
import { DateField, FormField, parseNum, showNum } from '../../components/FormField'
import { Segmented } from '../../components/Group'
import { IconPlus } from '../../components/icons'
import { deleteWeight, saveWeight } from '../../db/body'
import type { DayKey, Weight } from '../../db/types'
import { addDays, fromKey, todayKey, toKey } from '../../lib/date'
import { fmt1 } from '../../lib/format'
import { weightTrend } from '../../lib/stats'
import { showToast } from '../../lib/toast'

type Range = '30' | '90' | 'all'

/** Petit bouton « + Pesée » des en-têtes de carte. */
export function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="pressable flex min-h-9 items-center gap-1 rounded-full bg-accent/15 px-3 text-[14px] font-semibold text-accent">
      <IconPlus width={16} height={16} strokeWidth={2.6} />
      {label}
    </button>
  )
}

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt1(Math.abs(n))}`

/** Poids : valeur actuelle, moyenne 7 jours, écart, graphique, saisie et historique. */
export function WeightSection({ weights, targetKg }: { weights: Weight[]; targetKg: number }) {
  const [range, setRange] = useState<Range>('30')
  const [edit, setEdit] = useState<{ open: boolean; weight?: Weight }>({ open: false })
  const [showAll, setShowAll] = useState(false)

  const trend = useMemo(() => weightTrend(weights), [weights])
  const from = range === 'all' ? '' : addDays(todayKey(), -(Number(range) - 1))
  const shown = weights.filter((w) => w.date >= from)
  const data = shown.map((w) => ({ t: fromKey(w.date).getTime(), date: w.date, kg: w.kg, avg: trend.get(w.date) }))

  const ticks = niceTicks(Math.min(targetKg, ...shown.map((w) => w.kg)) - 0.3, Math.max(targetKg, ...shown.map((w) => w.kg)) + 0.3)

  const last = weights.at(-1)
  const lastAvg = last ? trend.get(last.date) : undefined
  const firstAvg = shown[0] ? trend.get(shown[0].date) : undefined
  const change = shown.length > 1 && lastAvg !== undefined && firstAvg !== undefined ? lastAvg - firstAvg : undefined

  const history = [...weights].reverse()

  return (
    <ChartCard title="Poids" right={<AddButton label="Pesée" onClick={() => setEdit({ open: true })} />}>
      {!last ? (
        <p className="text-[15px] leading-snug text-muted">Aucune pesée pour l'instant. Pèse-toi au réveil, à jeun, après les toilettes, puis note-le ici.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Actuel" value={`${fmt1(last.kg)} kg`} note={longDate(last.date)} />
            <Stat label="Moyenne 7 j" value={lastAvg !== undefined ? `${fmt1(lastAvg)} kg` : '—'} note="tendance" />
            <Stat label="Écart" value={change !== undefined ? `${signed(change)} kg` : '—'} note={range === 'all' ? 'depuis le début' : `sur ${range} jours`} />
          </div>

          <div className="mt-4 flex justify-center">
            <Segmented value={range} onChange={setRange} options={[{ value: '30', label: '30 j' }, { value: '90', label: '90 j' }, { value: 'all', label: 'Tout' }]} />
          </div>

          {data.length === 0 ? (
            <p className="mt-4 text-center text-[13px] text-muted">Pas de pesée sur cette période.</p>
          ) : (
            <div className="mt-3 h-44">
              <ResponsiveContainer>
                <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={CHART.grid} />
                  <XAxis
                    dataKey="t"
                    type="number"
                    scale="time"
                    domain={['dataMin', 'dataMax']}
                    tickFormatter={(t) => tickDate(toKey(new Date(t)))}
                    tick={tickStyle}
                    tickLine={false}
                    axisLine={{ stroke: CHART.grid }}
                    minTickGap={24}
                  />
                  <YAxis
                    width={40}
                    tick={tickStyle}
                    tickLine={false}
                    axisLine={false}
                    ticks={ticks}
                    domain={[ticks[0], ticks.at(-1)!]}
                    tickFormatter={(v) => fmt1(v)}
                  />
                  <Tooltip
                    cursor={{ stroke: 'rgba(255,255,255,0.2)' }}
                    content={({ active, payload }) => {
                      const p = payload?.[0]?.payload as (typeof data)[number] | undefined
                      if (!active || !p) return null
                      return (
                        <TipBox
                          title={longDate(p.date)}
                          rows={[
                            { color: CHART.neutral, label: 'Pesée', value: `${fmt1(p.kg)} kg` },
                            ...(p.avg !== undefined ? [{ color: CHART.weight, label: 'Moyenne 7 j', value: `${fmt1(p.avg)} kg` }] : []),
                          ]}
                        />
                      )
                    }}
                  />
                  <ReferenceLine
                    y={targetKg}
                    stroke={CHART.ref}
                    strokeWidth={1.5}
                    strokeDasharray="6 4"
                    label={{ value: `Objectif ${fmt1(targetKg)} kg`, position: 'insideBottomRight', fill: CHART.axis, fontSize: 11 }}
                  />
                  <Line dataKey="avg" stroke={CHART.weight} strokeWidth={2} dot={false} activeDot={false} isAnimationActive={false} />
                  <Line
                    dataKey="kg"
                    stroke="none"
                    dot={{ r: 4, fill: CHART.neutral, stroke: CHART.surface, strokeWidth: 2 }}
                    activeDot={{ r: 5.5, fill: CHART.neutral, stroke: CHART.surface, strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
          <Legend
            items={[
              { color: CHART.neutral, label: 'Pesées', dot: true },
              { color: CHART.weight, label: 'Moyenne 7 j' },
              { color: CHART.ref, label: 'Objectif', dashed: true },
            ]}
          />

          {/* Historique modifiable */}
          <div className="mt-4 overflow-hidden rounded-xl bg-white/5">
            {(showAll ? history : history.slice(0, 5)).map((w, i, list) => {
              const prev = weights[weights.indexOf(w) - 1]
              return (
                <button
                  key={w.id}
                  onClick={() => setEdit({ open: true, weight: w })}
                  className={`row-press flex min-h-11 w-full items-center gap-3 px-3 text-left ${i < list.length - 1 ? 'border-b border-sep' : ''}`}
                >
                  <span className="flex-1 text-[15px]">{longDate(w.date)}</span>
                  {prev && <span className="tabular text-[13px] text-muted">{signed(w.kg - prev.kg)}</span>}
                  <span className="tabular w-16 text-right text-[15px] font-semibold">{fmt1(w.kg)} kg</span>
                </button>
              )
            })}
          </div>
          {history.length > 5 && (
            <button onClick={() => setShowAll((s) => !s)} className="pressable mt-2 min-h-9 w-full text-[14px] font-medium text-accent">
              {showAll ? 'Réduire' : `Tout l'historique (${history.length})`}
            </button>
          )}
        </>
      )}
      <WeightSheet open={edit.open} weight={edit.weight} weights={weights} onClose={() => setEdit((e) => ({ ...e, open: false }))} />
    </ChartCard>
  )
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] text-muted">{label}</p>
      <p className="mt-0.5 text-[20px] leading-tight font-semibold">{value}</p>
      <p className="truncate text-[11px] text-muted">{note}</p>
    </div>
  )
}

/** Saisie ou modification d'une pesée. */
function WeightSheet({ open, weight, weights, onClose }: { open: boolean; weight?: Weight; weights: Weight[]; onClose: () => void }) {
  const [date, setDate] = useState<DayKey>(todayKey())
  const [kg, setKg] = useState('')

  useEffect(() => {
    if (!open) return
    setDate(weight?.date ?? todayKey())
    // Nouvelle pesée : on pré-remplit avec la dernière, plus rapide à ajuster.
    setKg(showNum(weight?.kg ?? weights.at(-1)?.kg))
  }, [open, weight]) // eslint-disable-line react-hooks/exhaustive-deps

  const value = parseNum(kg)
  const valid = value !== undefined && value >= 30 && value <= 300
  const replaces = !weight && weights.some((w) => w.date === date)

  const save = async () => {
    if (!valid) return
    await saveWeight(date, Math.round(value * 10) / 10, weight && weight.date !== date ? weight.id : undefined)
    showToast(`Pesée enregistrée : ${fmt1(value)} kg`)
    onClose()
  }
  const remove = async () => {
    if (!weight?.id) return
    const w = await deleteWeight(weight.id)
    onClose()
    if (w) showToast('Pesée supprimée', { label: 'Annuler', run: () => saveWeight(w.date, w.kg) })
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={weight ? 'Modifier la pesée' : 'Nouvelle pesée'}>
      <p className="mb-3 rounded-xl bg-white/5 px-3 py-2.5 text-[14px] leading-snug text-muted">
        Au réveil, à jeun, après les toilettes : c'est le moment le plus fiable pour comparer d'un jour à l'autre.
      </p>
      <div className="overflow-hidden rounded-xl bg-card">
        <DateField value={date} onChange={setDate} max={todayKey()} />
        <FormField label="Poids" value={kg} onChange={setKg} unit="kg" placeholder="0,0" last autoFocus={!weight} />
      </div>
      {replaces && <p className="mt-2 px-1 text-[13px] text-muted">Une pesée existe déjà ce jour-là : elle sera remplacée.</p>}
      <button
        onClick={save}
        disabled={!valid}
        className="pressable mt-5 min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40"
      >
        Enregistrer
      </button>
      {weight && (
        <button onClick={remove} className="pressable mt-2 min-h-11 w-full text-[16px] font-medium text-fat">
          Supprimer la pesée
        </button>
      )}
    </BottomSheet>
  )
}
