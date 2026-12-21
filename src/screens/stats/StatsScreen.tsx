import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState, type ReactNode } from 'react'
import {
  Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { CHART, ChartCard, Legend, longDate, niceTicks, TipBox, tickDate, tickStyle, type TipRow } from '../../components/charts'
import { EmptyState } from '../../components/EmptyState'
import { Segmented } from '../../components/Group'
import { IconStats } from '../../components/icons'
import { ScreenHeader } from '../../components/ScreenHeader'
import { db } from '../../db/db'
import { updateGoals, useSettings } from '../../db/settings'
import { useReviews } from '../../lib/review'
import { PastReviews } from '../review/ReviewCard'
import type { DayKey, Entry } from '../../db/types'
import { weekStart } from '../../lib/week'
import { addDays, fromKey, todayKey } from '../../lib/date'
import { fmt, fmt1 } from '../../lib/format'
import { dayTargets } from '../../lib/nutrition'
import {
  adaptiveTdee, averages, bucketWeeks, buildDays, daysBetween, ON_TARGET_KCAL, periodStart, regularity, TDEE_MIN_LOGGED, TDEE_WINDOW,
  type DayStat, type Period, type TdeeResult,
} from '../../lib/stats'
import { showToast } from '../../lib/toast'

const COLORS = {
  kcal: 'var(--color-kcal)',
  protein: 'var(--color-protein)',
  carbs: 'var(--color-carbs)',
  fat: 'var(--color-fat)',
  fiber: 'var(--color-fiber)',
  water: 'var(--color-water)',
}
// Recharts a besoin des vraies valeurs pour certaines formes (points, légendes SVG).
const HEX = { kcal: '#34C759', protein: '#0A84FF', carbs: '#FF9F0A', fat: '#FF453A', fiber: '#BF5AF2', water: '#64D2FF' }

const PERIODS: Array<{ value: Period; label: string }> = [
  { value: '7', label: '7 j' },
  { value: '30', label: '30 j' },
  { value: '90', label: '90 j' },
  { value: 'all', label: 'Tout' },
]

/** Écran Tendances : moyennes, graphiques, régularité et dépense réelle. */
export function StatsScreen({ onSettings }: { onSettings: () => void }) {
  const reviews = useReviews()
  const { goals } = useSettings()
  const [period, setPeriod] = useState<Period>('7')
  const today = todayKey()

  // Toutes les dates notées (pour la série et le début de « Tout »).
  const loggedDates = useLiveQuery(async () => (await db.entries.orderBy('date').uniqueKeys()) as DayKey[], [])
  const firstDate = loggedDates?.[0]
  const start = periodStart(period, firstDate)
  // On charge aussi les 3 dernières semaines pour la dépense réelle, quelle que soit la période.
  const tdeeFrom = addDays(today, -(TDEE_WINDOW + 1))
  const loadFrom = start < tdeeFrom ? start : tdeeFrom

  const data = useLiveQuery(async () => {
    const [entries, days, weights] = await Promise.all([
      db.entries.where('date').between(loadFrom, today, true, true).toArray(),
      db.days.where('date').between(loadFrom, today, true, true).toArray(),
      db.weights.toArray(),
    ])
    return { entries, days, weights }
  }, [loadFrom, today])

  const computed = useMemo(() => {
    if (!data || !loggedDates) return null
    const all = buildDays(loadFrom, today, data.entries, data.days, data.weights, goals)
    const stats = all.filter((s) => s.date >= start)
    return {
      stats,
      chart: bucketWeeks(stats),
      avg: averages(stats),
      reg: regularity(stats, new Set(loggedDates)),
      tdee: adaptiveTdee(all, data.weights, goals.targetWeightKg),
    }
  }, [data, loggedDates, loadFrom, today, start, goals])

  const weekly = (computed?.chart.length ?? 0) < (computed?.stats.length ?? 0)

  return (
    <>
      <ScreenHeader title="Tendances" onSettings={onSettings} />
      <div className="space-y-3 px-4 pt-3">
        <div className="flex justify-center">
          <Segmented value={period} options={PERIODS} onChange={setPeriod} />
        </div>
        {computed && loggedDates?.length === 0 && data?.weights.length === 0 ? (
          <EmptyState
            icon={<IconStats width={30} height={30} />}
            title="Pas encore de tendances"
            text="Note tes repas dans le Journal et tes pesées dans Corps : tes graphiques apparaîtront ici dès le premier jour."
          />
        ) : computed && (
          <>
            <Averages avg={computed.avg} goals={goals} />
            <CaloriesWeight data={computed.chart} weekly={weekly} />
            <Macros data={computed.chart} weekly={weekly} />
            <SmallCharts data={computed.chart} weekly={weekly} goals={goals} />
            <Regularity reg={computed.reg} />
            {data && <Alcohol entries={data.entries} start={start} />}
            <Tdee tdee={computed.tdee} goals={goals} />
            {reviews && reviews.length > 0 && (
              <ChartCard title="Bilans de la semaine">
                <div className="-mx-4 -mb-4"><PastReviews reviews={reviews} /></div>
              </ChartCard>
            )}
            {weekly && <p className="px-2 text-center text-[12px] text-muted">Au-delà de 3 mois, chaque barre est la moyenne d'une semaine.</p>}
          </>
        )}
      </div>
    </>
  )
}

/* ---------- Alcool ---------- */
function Alcohol({ entries, start }: { entries: Entry[]; start: DayKey }) {
  const drinks = entries.filter((e) => e.alcohol)
  const week = weekStart(todayKey())
  const sum = (l: Entry[]) => ({ glasses: l.reduce((s, e) => s + e.grams / 100, 0), kcal: l.reduce((s, e) => s + e.totals.kcal, 0) })
  const w = sum(drinks.filter((e) => e.date >= week))
  const p = sum(drinks.filter((e) => e.date >= start))
  const weeks = Math.max(1, (daysBetween(start, todayKey()) + 1) / 7)
  if (!p.glasses && !w.glasses) return null
  const items = [
    { label: 'Cette semaine', value: `${fmt(w.glasses)} verre${w.glasses > 1 ? 's' : ''}`, note: `${fmt(w.kcal)} kcal` },
    { label: 'Sur la période', value: `${fmt(p.glasses)} verre${p.glasses > 1 ? 's' : ''}`, note: `${fmt(p.kcal)} kcal` },
    { label: 'Par semaine', value: `${fmt(p.glasses / weeks)}`, note: `${fmt(p.kcal / weeks)} kcal en moyenne` },
  ]
  return (
    <ChartCard title="Alcool">
      <div className="grid grid-cols-3 gap-2">
        {items.map((i) => (
          <div key={i.label}>
            <p className="text-[12px] text-muted">{i.label}</p>
            <p className="mt-0.5 text-[20px] leading-tight font-semibold">{i.value}</p>
            <p className="text-[11px] text-muted">{i.note}</p>
          </div>
        ))}
      </div>
    </ChartCard>
  )
}

/* ---------- Moyennes ---------- */

function Averages({ avg, goals }: { avg: ReturnType<typeof averages>; goals: ReturnType<typeof useSettings>['goals'] }) {
  const t = dayTargets(goals, false)
  const tiles: Array<{ label: string; value?: number; unit: string; color: string; goal: number }> = [
    { label: 'Calories', value: avg.kcal, unit: 'kcal', color: COLORS.kcal, goal: t.kcal },
    { label: 'Protéines', value: avg.protein, unit: 'g', color: COLORS.protein, goal: t.protein },
    { label: 'Glucides', value: avg.carbs, unit: 'g', color: COLORS.carbs, goal: t.carbs },
    { label: 'Lipides', value: avg.fat, unit: 'g', color: COLORS.fat, goal: t.fat },
  ]
  return (
    <section className="rounded-2xl bg-card p-4">
      <p className="mb-3 text-[13px] text-muted">
        Moyenne par jour noté {avg.n ? `· ${avg.n} jour${avg.n > 1 ? 's' : ''}` : ''}
      </p>
      {avg.n === 0 ? (
        <p className="text-[15px] text-muted">Aucun repas noté sur la période.</p>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {tiles.map((x) => (
            <div key={x.label} className="min-w-0">
              <p className="flex items-center gap-1.5 text-[12px] text-muted">
                <span className="size-2 shrink-0 rounded-full" style={{ background: x.color }} />
                <span className="truncate">{x.label}</span>
              </p>
              <p className="mt-1 text-[20px] leading-tight font-semibold">
                {fmt(x.value ?? 0)}
                <span className="ml-0.5 text-[12px] font-normal text-muted">{x.unit}</span>
              </p>
              <p className="tabular text-[11px] text-muted">sur {fmt(x.goal)}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/* ---------- Axes communs ---------- */

const xAxis = () => (
  <XAxis
    dataKey="date"
    tickFormatter={tickDate}
    tick={tickStyle}
    tickLine={false}
    axisLine={{ stroke: CHART.grid }}
    minTickGap={18}
    interval="preserveStartEnd"
  />
)
const Y_WIDTH = 40
const grid = <CartesianGrid vertical={false} stroke={CHART.grid} />
const cursor = { fill: 'rgba(255,255,255,0.06)' }
const tipTitle = (d: DayKey, weekly: boolean) => (weekly ? `Semaine du ${longDate(d)}` : longDate(d))

type TipProps = { active?: boolean; payload?: ReadonlyArray<{ payload?: DayStat }> }
/** Fabrique une info-bulle à partir des lignes calculées pour un jour. */
const tip = (weekly: boolean, rows: (s: DayStat) => TipRow[]) =>
  function Tip({ active, payload }: TipProps) {
    const s = payload?.[0]?.payload
    if (!active || !s) return null
    return <TipBox title={tipTitle(s.date, weekly)} rows={rows(s)} />
  }

/* ---------- Calories vs Poids ---------- */

/**
 * Deux graphiques alignés sur les mêmes dates (plutôt qu'un seul à deux axes, trompeur) :
 * en haut les kcal et l'objectif, en dessous le poids et sa moyenne sur 7 jours.
 * L'info-bulle est synchronisée entre les deux.
 */
function CaloriesWeight({ data, weekly }: { data: DayStat[]; weekly: boolean }) {
  const hasWeight = data.some((d) => d.trend !== undefined)
  const kgs = data.flatMap((d) => [d.weight, d.trend]).filter((v): v is number => v !== undefined)
  const wTicks = kgs.length ? niceTicks(Math.min(...kgs) - 0.2, Math.max(...kgs) + 0.2, 3) : [0, 1]
  const rows = (s: DayStat): TipRow[] => [
    { color: HEX.kcal, label: 'Calories', value: s.logged ? `${fmt(s.kcal)} kcal` : '—' },
    { label: 'Objectif', value: `${fmt(s.target)} kcal` },
    ...(s.weight !== undefined ? [{ color: CHART.neutral, label: 'Pesée', value: `${fmt1(s.weight)} kg` }] : []),
    ...(s.trend !== undefined ? [{ color: CHART.weight, label: 'Moyenne 7 j', value: `${fmt1(s.trend)} kg` }] : []),
  ]
  const Tip = tip(weekly, rows)
  return (
    <ChartCard title="Calories vs Poids" subtitle="Les calories mangées et l'évolution de ton poids, jour par jour">
      <div className="h-40">
        <ResponsiveContainer>
          <ComposedChart data={data} syncId="cw" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            {grid}
            {xAxis()}
            <YAxis width={Y_WIDTH} tick={tickStyle} tickLine={false} axisLine={false} tickCount={4} tickFormatter={(v) => fmt(v)} />
            <Tooltip content={Tip} cursor={cursor} />
            <Bar dataKey="kcal" fill={HEX.kcal} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            <Line dataKey="target" type="stepAfter" stroke={CHART.ref} strokeWidth={1.5} strokeDasharray="6 4" dot={false} activeDot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {hasWeight ? (
        <div className="mt-2 h-28">
          <ResponsiveContainer>
            <ComposedChart data={data} syncId="cw" margin={{ top: 6, right: 4, bottom: 0, left: 0 }}>
              {grid}
              <XAxis dataKey="date" hide />
              <YAxis
                width={Y_WIDTH}
                tick={tickStyle}
                tickLine={false}
                axisLine={false}
                ticks={wTicks}
                domain={[wTicks[0], wTicks.at(-1)!]}
                tickFormatter={(v) => fmt1(v)}
              />
              <Tooltip content={Tip} cursor={{ stroke: 'rgba(255,255,255,0.2)' }} />
              <Line dataKey="trend" stroke={CHART.weight} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
              <Line
                dataKey="weight"
                stroke="none"
                dot={{ r: 3.5, fill: CHART.neutral, stroke: CHART.surface, strokeWidth: 2 }}
                activeDot={{ r: 5, fill: CHART.neutral, stroke: CHART.surface, strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="mt-3 rounded-xl bg-white/5 px-3 py-2.5 text-[13px] text-muted">Ajoute des pesées dans l'onglet Corps pour voir ton poids ici.</p>
      )}
      <Legend
        items={[
          { color: HEX.kcal, label: 'Calories' },
          { color: CHART.ref, label: 'Objectif', dashed: true },
          ...(hasWeight ? [{ color: CHART.neutral, label: 'Pesées', dot: true }, { color: CHART.weight, label: 'Poids moyen 7 j' }] : []),
        ]}
      />
    </ChartCard>
  )
}

/* ---------- Macros ---------- */

function Macros({ data, weekly }: { data: DayStat[]; weekly: boolean }) {
  const [mode, setMode] = useState<'pct' | 'g'>('pct')
  const rows = useMemo(
    () =>
      data.map((s) => {
        const p = s.protein * 4
        const c = s.carbs * 4
        const f = s.fat * 9
        const tot = p + c + f
        return mode === 'g' || !tot
          ? { ...s, p: s.protein, c: s.carbs, f: s.fat }
          : { ...s, p: (p / tot) * 100, c: (c / tot) * 100, f: (f / tot) * 100 }
      }),
    [data, mode],
  )
  const unit = mode === 'pct' ? ' %' : ' g'
  const Tip = tip(weekly, (s) => {
    const r = s as DayStat & { p: number; c: number; f: number }
    if (!r.logged) return [{ label: 'Rien de noté', value: '' }]
    return [
      { color: HEX.protein, label: 'Protéines', value: `${fmt(r.p)}${unit}` },
      { color: HEX.carbs, label: 'Glucides', value: `${fmt(r.c)}${unit}` },
      { color: HEX.fat, label: 'Lipides', value: `${fmt(r.f)}${unit}` },
    ]
  })
  const stack = { stackId: 'm', maxBarSize: 24, isAnimationActive: false, stroke: CHART.surface, strokeWidth: 1 }
  return (
    <ChartCard
      title="Macros"
      subtitle={mode === 'pct' ? 'Part des calories, en %' : 'Grammes par jour'}
      right={<Segmented value={mode} options={[{ value: 'pct', label: '% kcal' }, { value: 'g', label: 'g' }]} onChange={setMode} />}
    >
      <div className="h-40">
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            {grid}
            {xAxis()}
            <YAxis
              width={Y_WIDTH}
              tick={tickStyle}
              tickLine={false}
              axisLine={false}
              {...(mode === 'pct' ? { ticks: [0, 25, 50, 75, 100], domain: [0, 100], allowDataOverflow: true } : { tickCount: 4 })}
              tickFormatter={(v) => fmt(v)}
            />
            <Tooltip content={Tip} cursor={cursor} />
            <Bar dataKey="p" fill={HEX.protein} {...stack} />
            <Bar dataKey="c" fill={HEX.carbs} {...stack} />
            <Bar dataKey="f" fill={HEX.fat} radius={[4, 4, 0, 0]} {...stack} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend
        items={[
          { color: HEX.protein, label: 'Protéines' },
          { color: HEX.carbs, label: 'Glucides' },
          { color: HEX.fat, label: 'Lipides' },
        ]}
      />
    </ChartCard>
  )
}

/* ---------- Petits graphiques ---------- */

interface Small {
  key: string
  title: string
  color: string
  unit: string
  goal: number
  goalLabel: string
  /** Valeur du jour (undefined = non renseignée). */
  get: (s: DayStat) => number | undefined
  format: (v: number) => string
}

function SmallCharts({ data, weekly, goals }: { data: DayStat[]; weekly: boolean; goals: ReturnType<typeof useSettings>['goals'] }) {
  const t = dayTargets(goals, false)
  const charts: Small[] = [
    { key: 'fiber', title: 'Fibres', color: HEX.fiber, unit: 'g', goal: t.fiber, goalLabel: 'objectif', get: (s) => (s.logged ? s.fiber : undefined), format: fmt },
    { key: 'water', title: 'Eau', color: HEX.water, unit: 'L', goal: goals.waterMl / 1000, goalLabel: 'objectif', get: (s) => (s.waterMl ? s.waterMl / 1000 : undefined), format: fmt1 },
    { key: 'steps', title: 'Pas', color: CHART.neutral, unit: '', goal: goals.steps, goalLabel: 'objectif', get: (s) => s.steps, format: fmt },
    { key: 'sleep', title: 'Sommeil', color: CHART.neutral, unit: 'h', goal: 8, goalLabel: 'repère', get: (s) => s.sleepHours, format: fmt1 },
    { key: 'sugars', title: 'Sucres', color: HEX.carbs, unit: 'g', goal: t.sugars, goalLabel: 'repère max', get: (s) => (s.logged ? s.sugars : undefined), format: fmt },
    { key: 'salt', title: 'Sel', color: CHART.neutral, unit: 'g', goal: t.salt, goalLabel: 'repère max', get: (s) => (s.logged ? s.salt : undefined), format: fmt1 },
  ]
  return (
    <div className="grid grid-cols-2 gap-3">
      {charts.map((c) => (
        <SmallChart key={c.key} c={c} data={data} weekly={weekly} />
      ))}
    </div>
  )
}

function SmallChart({ c, data, weekly }: { c: Small; data: DayStat[]; weekly: boolean }) {
  const rows = data.map((s) => ({ ...s, v: c.get(s) }))
  const vals = rows.map((r) => r.v).filter((v): v is number => v !== undefined)
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined
  const unit = c.unit ? ` ${c.unit}` : ''
  const Tip = tip(weekly, (s) => {
    const v = c.get(s)
    return [{ color: c.color, label: c.title, value: v === undefined ? '—' : `${c.format(v)}${unit}` }]
  })
  return (
    <section className="min-w-0 rounded-2xl bg-card p-3">
      <p className="text-[13px] text-muted">{c.title}</p>
      <p className="text-[18px] leading-tight font-semibold">
        {avg === undefined ? '—' : c.format(avg)}
        <span className="ml-0.5 text-[12px] font-normal text-muted">{c.unit}</span>
      </p>
      <p className="tabular text-[11px] text-muted">
        moy. · {c.goalLabel} {c.format(c.goal)}{unit}
      </p>
      <div className="mt-1 h-16">
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <XAxis dataKey="date" hide />
            <YAxis hide domain={[0, (max: number) => Math.max(max, c.goal) * 1.1]} />
            <Tooltip content={Tip} cursor={cursor} />
            <ReferenceLine y={c.goal} stroke={CHART.ref} strokeWidth={1.5} strokeDasharray="6 4" ifOverflow="extendDomain" />
            <Bar dataKey="v" fill={c.color} radius={[3, 3, 0, 0]} maxBarSize={14} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

/* ---------- Régularité ---------- */

function Regularity({ reg }: { reg: ReturnType<typeof regularity> }) {
  const items: Array<{ label: string; value: ReactNode; note: string }> = [
    { label: 'Jours notés', value: `${reg.logged}/${reg.total}`, note: 'sur la période' },
    { label: 'Série en cours', value: `${reg.streak} j`, note: 'jours notés d’affilée' },
    { label: 'Dans l’objectif', value: reg.onTargetPct === undefined ? '—' : `${reg.onTargetPct} %`, note: `à ± ${ON_TARGET_KCAL} kcal` },
  ]
  return (
    <ChartCard title="Régularité">
      <div className="grid grid-cols-3 gap-2">
        {items.map((i) => (
          <div key={i.label}>
            <p className="text-[12px] text-muted">{i.label}</p>
            <p className="mt-0.5 text-[22px] leading-tight font-semibold">{i.value}</p>
            <p className="text-[11px] text-muted">{i.note}</p>
          </div>
        ))}
      </div>
    </ChartCard>
  )
}

/* ---------- Dépense réelle ---------- */

function Tdee({ tdee, goals }: { tdee: TdeeResult; goals: ReturnType<typeof useSettings>['goals'] }) {
  if (!tdee.ok) {
    return (
      <ChartCard title="Dépense réelle" subtitle="Calculée sur tes 3 dernières semaines">
        <p className="text-[15px] leading-snug text-muted">{tdee.reason}</p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/8">
          <div className="h-full rounded-full bg-kcal" style={{ width: `${Math.min(100, (tdee.logged / TDEE_MIN_LOGGED) * 100)}%` }} />
        </div>
        <p className="mt-2 text-[12px] leading-snug text-muted">
          Note tes repas et pèse-toi régulièrement : l'app comparera ce que tu manges à l'évolution de ton poids pour estimer ce que tu dépenses vraiment.
        </p>
      </ChartCard>
    )
  }
  const same = tdee.suggestedRest === goals.kcalRest && tdee.suggestedTraining === goals.kcalTraining
  const losing = tdee.kgPerWeek < 0
  const apply = async () => {
    const before = { kcalRest: goals.kcalRest, kcalTraining: goals.kcalTraining }
    await updateGoals({ kcalRest: tdee.suggestedRest, kcalTraining: tdee.suggestedTraining })
    showToast('Nouveaux objectifs appliqués', { label: 'Annuler', run: () => updateGoals(before) })
  }
  return (
    <ChartCard title="Dépense réelle" subtitle={`${tdee.logged} jours notés sur les ${TDEE_WINDOW} derniers`}>
      <p className="text-[34px] leading-none font-semibold">
        {fmt(tdee.tdee)}
        <span className="ml-1 text-[15px] font-normal text-muted">kcal / jour</span>
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
        <div>
          <p className="text-muted">Apport moyen</p>
          <p className="text-[17px] font-semibold">{fmt(tdee.intake)} kcal</p>
        </div>
        <div>
          <p className="text-muted">Rythme</p>
          <p className="text-[17px] font-semibold">
            {tdee.kgPerWeek > 0 ? '+' : tdee.kgPerWeek < 0 ? '−' : ''}
            {fmt1(Math.abs(tdee.kgPerWeek))} kg / sem.
          </p>
        </div>
      </div>
      <p className="mt-2 text-[13px] text-muted">
        Poids moyen : {fmt1(tdee.startTrend)} → {fmt1(tdee.endTrend)} kg.{' '}
        {tdee.goalDate
          ? `À ce rythme, ${fmt1(goals.targetWeightKg)} kg vers le ${fromKey(tdee.goalDate).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}.`
          : losing
            ? ''
            : 'Pas de perte de poids pour l’instant : pas de date estimée.'}
      </p>

      <div className="mt-4 rounded-xl bg-white/5 p-3">
        <p className="text-[13px] font-semibold">Objectifs proposés</p>
        <p className="mt-0.5 text-[12px] text-muted">Dépense − 550 kcal au repos, + 150 les jours de séance (jamais moins de 1 800).</p>
        <div className="tabular mt-2 grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1 text-[14px]">
          <span className="text-muted" />
          <span className="text-right text-[12px] text-muted">Actuel</span>
          <span className="text-right text-[12px] text-muted">Proposé</span>
          <span>Repos</span>
          <span className="text-right text-muted">{fmt(goals.kcalRest)}</span>
          <span className="text-right font-semibold">{fmt(tdee.suggestedRest)}</span>
          <span>Séance</span>
          <span className="text-right text-muted">{fmt(goals.kcalTraining)}</span>
          <span className="text-right font-semibold">{fmt(tdee.suggestedTraining)}</span>
        </div>
        <button
          onClick={apply}
          disabled={same}
          className="pressable mt-3 min-h-11 w-full rounded-xl bg-accent text-[16px] font-semibold text-white disabled:bg-white/8 disabled:text-muted"
        >
          {same ? 'Déjà appliqués' : 'Appliquer'}
        </button>
      </div>
    </ChartCard>
  )
}
