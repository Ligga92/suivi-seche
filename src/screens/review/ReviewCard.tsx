import { useState } from 'react'
import { db } from '../../db/db'
import { updateGoals, useSettings } from '../../db/settings'
import type { WeekReview } from '../../db/types'
import { addDays, fromKey } from '../../lib/date'
import { fmt, fmt1, shortDate } from '../../lib/format'
import { retryReviewText } from '../../lib/review'
import { showToast } from '../../lib/toast'
import { AiBadge } from '../ai/AiParts'

const range = (week: string) => `${shortDate(fromKey(week))} → ${shortDate(fromKey(addDays(week, 6)))}`

/** Contenu d'un bilan de semaine : chiffres, 3 phrases de l'IA, objectifs proposés. */
export function ReviewContent({ review }: { review: WeekReview }) {
  const { goals } = useSettings()
  const st = review.stats
  const [busy, setBusy] = useState(false)
  const dw = st.weightAvg !== undefined && st.weightPrevAvg !== undefined ? st.weightAvg - st.weightPrevAvg : undefined
  const sug = review.suggestion
  const applied = sug && goals.kcalRest === sug.kcalRest && goals.kcalTraining === sug.kcalTraining

  const retry = async () => {
    setBusy(true)
    try { await retryReviewText(review.week) } catch { showToast("L'IA n'a pas pu répondre, réessaie plus tard") }
    setBusy(false)
  }
  const apply = async () => {
    if (!sug) return
    const before = { kcalRest: goals.kcalRest, kcalTraining: goals.kcalTraining }
    await updateGoals({ kcalRest: sug.kcalRest, kcalTraining: sug.kcalTraining })
    showToast('Nouveaux objectifs appliqués', { label: 'Annuler', run: () => updateGoals(before) })
  }

  return (
    <>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Tile label="Poids moyen" value={st.weightAvg !== undefined ? `${fmt1(st.weightAvg)} kg` : '—'}
          sub={dw !== undefined ? `${dw > 0 ? '+' : dw < 0 ? '−' : ''}${fmt1(Math.abs(dw))} kg vs sem. d'avant` : undefined} />
        <Tile label="Kcal / jour" value={st.kcalAvg !== undefined ? fmt(st.kcalAvg) : '—'} sub={`objectif ${fmt(st.kcalTargetAvg)}`} />
        <Tile label="Protéines" value={st.proteinAvg !== undefined ? `${fmt(st.proteinAvg)} g` : '—'} sub={`objectif ${fmt(st.proteinTarget)} g`} />
        <Tile label="Jours notés" value={`${st.logged}/7`} sub={`${st.onTarget} dans l'objectif`} />
        <Tile label="Séances" value={String(st.sessions)} />
        <Tile label="Pas moyens" value={st.stepsAvg !== undefined ? fmt(st.stepsAvg) : '—'} />
      </div>

      {review.ai ? (
        <div className="mt-3 space-y-2 text-[15px] leading-snug">
          <p><span className="text-kcal">✓</span> {review.ai.worked}</p>
          <p><span className="text-carbs">●</span> {review.ai.stuck}</p>
          <p><span className="text-protein">→</span> {review.ai.action}</p>
        </div>
      ) : (
        <button onClick={retry} disabled={busy} className="pressable mt-3 min-h-10 rounded-full bg-white/8 px-4 text-[14px] font-semibold text-accent disabled:opacity-50">
          {busy ? 'Analyse…' : <>Demander le commentaire du coach<AiBadge /></>}
        </button>
      )}

      {sug && (
        <div className="mt-3 rounded-xl bg-white/6 p-3 text-[14px] leading-snug">
          D'après ta dépense réelle (~{fmt(sug.tdee)} kcal), objectifs proposés : <span className="font-semibold">{fmt(sug.kcalRest)} kcal</span> au repos,{' '}
          <span className="font-semibold">{fmt(sug.kcalTraining)} kcal</span> les jours de séance.
          <button onClick={apply} disabled={applied} className="pressable mt-2 block min-h-10 w-full rounded-lg bg-white/12 font-semibold text-kcal disabled:text-muted">
            {applied ? 'Déjà appliqués' : 'Appliquer'}
          </button>
        </div>
      )}
    </>
  )
}

/** Carte « Bilan de la semaine » du Journal (jusqu'à ce qu'on la ferme). */
export function ReviewCard({ review }: { review: WeekReview }) {
  return (
    <div className="rounded-2xl bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[17px] font-semibold">Bilan de la semaine</p>
          <p className="text-[13px] text-muted">{range(review.week)}</p>
        </div>
        <button onClick={() => db.reviews.update(review.week, { dismissed: true })} className="pressable -mr-1 min-h-9 px-2 text-[15px] text-accent">
          Fermer
        </button>
      </div>
      <ReviewContent review={review} />
    </div>
  )
}

/** Bilans passés (Tendances) : une ligne par semaine, dépliable. */
export function PastReviews({ reviews }: { reviews: WeekReview[] }) {
  const [open, setOpen] = useState<string | null>(null)
  if (!reviews.length) return null
  return (
    <div className="overflow-hidden rounded-2xl bg-card">
      {reviews.map((r, i) => (
        <div key={r.week} className={i < reviews.length - 1 ? 'border-b border-sep' : ''}>
          <button onClick={() => setOpen(open === r.week ? null : r.week)} className="row-press flex min-h-12 w-full items-center justify-between px-4 text-left">
            <span className="text-[15px]">{range(r.week)}</span>
            <span className="tabular text-[13px] text-muted">
              {r.stats.kcalAvg !== undefined ? `${fmt(r.stats.kcalAvg)} kcal` : ''} · {r.stats.logged}/7 j
            </span>
          </button>
          {open === r.week && <div className="px-4 pb-4"><ReviewContent review={r} /></div>}
        </div>
      ))}
    </div>
  )
}

const Tile = ({ label, value, sub }: { label: string; value: string; sub?: string }) => (
  <div className="rounded-xl bg-white/5 px-2 py-2.5 text-center">
    <p className="text-[11px] font-medium text-muted">{label}</p>
    <p className="tabular mt-0.5 text-[16px] leading-tight font-semibold">{value}</p>
    {sub && <p className="mt-0.5 text-[11px] leading-tight text-muted">{sub}</p>}
  </div>
)
