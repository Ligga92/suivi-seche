/** Pièces communes des graphiques (Recharts) : axes discrets, info-bulle sombre, légende. */
import type { ReactNode } from 'react'
import type { DayKey } from '../db/types'
import { fromKey } from '../lib/date'

/** Couleurs neutres des graphiques. */
export const CHART = {
  grid: '#2A2A2C',
  axis: '#8E8E93',
  /** Ligne d'objectif / de repère. */
  ref: '#8E8E93',
  /** Série sans couleur imposée (pas, sommeil, sel…). */
  neutral: '#AEAEB2',
  /** Surface des cartes (sert d'anneau autour des points). */
  surface: '#161618',
  /** Tendance du poids. */
  weight: '#FFFFFF',
} as const

export const tickStyle = { fill: CHART.axis, fontSize: 11 }

/** « 20/12 » pour les axes. */
export const tickDate = (k: DayKey) => {
  const d = fromKey(k)
  return `${d.getDate()}/${d.getMonth() + 1}`
}

/** « dim. 20 déc. » pour les info-bulles. */
export const longDate = (k: DayKey) =>
  fromKey(k).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })

/** Carte de graphique : titre, sous-titre et contenu. */
export function ChartCard({ title, subtitle, right, children }: { title: string; subtitle?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-card p-4">
      <div className="mb-3 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold">{title}</h2>
          {subtitle && <p className="tabular mt-0.5 text-[13px] text-muted">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  )
}

/** Légende : pastille de couleur + nom (le texte reste blanc / gris). */
export function Legend({ items }: { items: Array<{ color: string; label: string; dashed?: boolean; dot?: boolean }> }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          {i.dot ? (
            <span className="size-2 rounded-full" style={{ background: i.color }} />
          ) : i.dashed ? (
            <span className="w-3.5 border-t-[1.5px] border-dashed" style={{ borderColor: i.color }} />
          ) : (
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: i.color }} />
          )}
          {i.label}
        </span>
      ))}
    </div>
  )
}

export interface TipRow {
  color?: string
  label: string
  value: string
}

/** Info-bulle sombre façon iOS. */
export function TipBox({ title, rows }: { title: string; rows: TipRow[] }) {
  return (
    <div className="pointer-events-none rounded-xl border border-white/10 bg-[#2C2C2E]/95 px-3 py-2 text-[12px] shadow-xl">
      <p className="mb-1 font-semibold text-white">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="tabular flex items-center gap-1.5 text-muted">
          {r.color && <span className="size-2 rounded-full" style={{ background: r.color }} />}
          <span className="flex-1">{r.label}</span>
          <span className="ml-3 font-semibold text-white">{r.value}</span>
        </p>
      ))}
    </div>
  )
}

/** Graduations « rondes » (pas de 0,5 / 1 / 2 / 5 / 10 kg) couvrant [min, max], pour un axe de poids. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  const raw = Math.max(0.1, (max - min) / (count - 1))
  const step = [0.5, 1, 2, 5, 10, 20].find((s) => s >= raw) ?? 50
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const out: number[] = []
  for (let v = lo; v <= hi + 1e-9; v += step) out.push(Math.round(v * 10) / 10)
  return out
}
