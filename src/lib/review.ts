/**
 * Bilan de la semaine : créé au début de la semaine suivante (le lundi à la première ouverture),
 * avec les chiffres de la semaine, 3 phrases de l'IA et, si la dépense réelle le justifie,
 * de nouveaux objectifs à appliquer. Les bilans restent consultables dans Tendances.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { DEFAULT_GOALS } from '../db/settings'
import type { DayKey, ReviewStats, WeekReview } from '../db/types'
import { addDays, todayKey } from './date'
import { adaptiveTdee, buildDays, ON_TARGET_KCAL } from './stats'
import { weekStart } from './week'
import { askAi } from './llm'

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : undefined)

/** Chiffres de la semaine qui commence le lundi `week`. */
export async function computeReviewStats(week: DayKey): Promise<ReviewStats> {
  const end = addDays(week, 6)
  const s = await db.settings.get('app')
  const goals = { ...DEFAULT_GOALS, ...s?.goals }
  const [entries, days, weights] = await Promise.all([
    db.entries.where('date').between(week, end, true, true).toArray(),
    db.days.where('date').between(week, end, true, true).toArray(),
    db.weights.where('date').between(addDays(week, -7), end, true, true).toArray(),
  ])
  const stats = buildDays(week, end, entries, days, weights, goals)
  const logged = stats.filter((d) => d.logged)
  const w = (from: DayKey, to: DayKey) => mean(weights.filter((x) => x.date >= from && x.date <= to).map((x) => x.kg))
  return {
    weightAvg: w(week, end),
    weightPrevAvg: w(addDays(week, -7), addDays(week, -1)),
    kcalAvg: mean(logged.map((d) => d.kcal)),
    proteinAvg: mean(logged.map((d) => d.protein)),
    kcalTargetAvg: Math.round(mean(stats.map((d) => d.target)) ?? goals.kcalRest),
    proteinTarget: goals.protein,
    logged: logged.length,
    onTarget: logged.filter((d) => Math.abs(d.kcal - d.target) <= ON_TARGET_KCAL).length,
    sessions: stats.filter((d) => d.training).length,
    stepsAvg: mean(stats.map((d) => d.steps).filter((x): x is number => !!x)),
  }
}

/** Nouveaux objectifs proposés d'après le TDEE adaptatif, s'ils diffèrent d'au moins 100 kcal. */
async function goalSuggestion(): Promise<WeekReview['suggestion']> {
  const s = await db.settings.get('app')
  const goals = { ...DEFAULT_GOALS, ...s?.goals }
  const today = todayKey()
  const from = addDays(today, -30)
  const [entries, days, weights] = await Promise.all([
    db.entries.where('date').between(from, today, true, true).toArray(),
    db.days.where('date').between(from, today, true, true).toArray(),
    db.weights.orderBy('date').toArray(),
  ])
  const t = adaptiveTdee(buildDays(from, today, entries, days, weights, goals), weights, goals.targetWeightKg)
  if (!t.ok || Math.abs(t.suggestedRest - goals.kcalRest) < 100) return undefined
  return { kcalRest: t.suggestedRest, kcalTraining: t.suggestedTraining, tdee: t.tdee }
}

const r1 = (n?: number) => (n === undefined ? '—' : String(Math.round(n * 10) / 10).replace('.', ','))
const r0 = (n?: number) => (n === undefined ? '—' : String(Math.round(n)))

/** Les 3 phrases de l'IA (ce qui a marché, ce qui coince, une action). */
async function reviewText(st: ReviewStats, sug: WeekReview['suggestion']): Promise<WeekReview['ai']> {
  const lines = [
    `Poids moyen : ${r1(st.weightAvg)} kg (semaine d'avant : ${r1(st.weightPrevAvg)} kg).`,
    `Moyennes sur ${st.logged} jours notés : ${r0(st.kcalAvg)} kcal (objectif moyen ${st.kcalTargetAvg}), ${r0(st.proteinAvg)} g de protéines (objectif ${st.proteinTarget}).`,
    `Jours dans l'objectif (± ${ON_TARGET_KCAL} kcal) : ${st.onTarget}/${st.logged}. Séances : ${st.sessions}. Pas moyens : ${r0(st.stepsAvg)}.`,
    sug ? `Dépense réelle estimée : ${sug.tdee} kcal ; objectifs proposés : ${sug.kcalRest} kcal au repos, ${sug.kcalTraining} les jours de séance.` : '',
  ].filter(Boolean).join('\n')
  const r = await askAi<{ worked: string; stuck: string; action: string }>({
    system:
      "Tu es le coach nutrition d'un homme en sèche. Tu fais le bilan de sa semaine en exactement 3 phrases courtes, en français, en le tutoyant, " +
      "sur un ton bienveillant et concret, sans culpabiliser ni répéter tous les chiffres : worked = ce qui a marché, stuck = ce qui coince, " +
      'action = une action concrète et mesurable pour la semaine qui vient. Pas de diagnostic médical, jamais moins de 1 800 kcal.',
    parts: [{ text: lines }],
    schema: {
      type: 'object',
      properties: { worked: { type: 'string' }, stuck: { type: 'string' }, action: { type: 'string' } },
      required: ['worked', 'stuck', 'action'],
    },
    temperature: 0.5,
  })
  return { worked: r.data.worked.trim(), stuck: r.data.stuck.trim(), action: r.data.action.trim() }
}

let running: Promise<void> | null = null

/**
 * Crée le bilan de la semaine dernière s'il n'existe pas (au moins un jour noté),
 * et complète les phrases de l'IA si elles manquent (pas de réseau la première fois…).
 */
export function ensureLastWeekReview(): Promise<void> {
  running ??= (async () => {
    const week = addDays(weekStart(todayKey()), -7)
    let rev = await db.reviews.get(week)
    if (!rev) {
      const stats = await computeReviewStats(week)
      if (!stats.logged) return
      rev = { week, stats, suggestion: await goalSuggestion(), createdAt: Date.now() }
      await db.reviews.put(rev)
    }
    if (!rev.ai && navigator.onLine) {
      try {
        await db.reviews.update(week, { ai: await reviewText(rev.stats, rev.suggestion) })
      } catch { /* pas de clé ou IA indisponible : les chiffres restent affichés */ }
    }
  })().finally(() => { running = null })
  return running
}

/** Réessaie les phrases de l'IA d'un bilan. */
export async function retryReviewText(week: DayKey): Promise<void> {
  const rev = await db.reviews.get(week)
  if (rev) await db.reviews.update(week, { ai: await reviewText(rev.stats, rev.suggestion) })
}

export const useReviews = () => useLiveQuery(async () => (await db.reviews.toArray()).sort((a, b) => b.week.localeCompare(a.week)), [])
