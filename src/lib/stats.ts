/** Calculs des tendances : journées agrégées, poids lissé, régularité, dépense réelle (TDEE adaptatif). */
import type { Day, DayKey, Entry, Goals, Weight } from '../db/types'
import { addDays, fromKey, todayKey } from './date'
import { dayTargets, sumNutrients } from './nutrition'

/** Une journée résumée pour les graphiques. */
export interface DayStat {
  date: DayKey
  /** Au moins un aliment noté ce jour-là. */
  logged: boolean
  training: boolean
  kcal: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  sugars: number
  salt: number
  waterMl: number
  steps?: number
  sleepHours?: number
  /** Objectif kcal du jour (repos ou séance). */
  target: number
  /** Pesée du jour (s'il y en a une). */
  weight?: number
  /** Moyenne des pesées sur les 7 derniers jours (tendance). */
  trend?: number
}

/** Liste des jours de `from` à `to` inclus. */
export function dayRange(from: DayKey, to: DayKey): DayKey[] {
  const out: DayKey[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

/** Nombre de jours entre deux dates (b − a). */
export const daysBetween = (a: DayKey, b: DayKey) => Math.round((fromKey(b).getTime() - fromKey(a).getTime()) / 86400000)

/**
 * Moyenne sur 7 jours de chaque pesée : moyenne des pesées des 7 jours qui se terminent à cette date.
 * Lisse les variations d'eau d'un jour à l'autre.
 */
export function weightTrend(weights: Weight[]): Map<DayKey, number> {
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date))
  const out = new Map<DayKey, number>()
  for (const w of sorted) {
    const start = addDays(w.date, -6)
    const win = sorted.filter((x) => x.date >= start && x.date <= w.date)
    out.set(w.date, win.reduce((s, x) => s + x.kg, 0) / win.length)
  }
  return out
}

/** Tendance de poids à une date quelconque (pesées des 7 jours précédents), ou undefined. */
function trendAt(sorted: Weight[], date: DayKey): number | undefined {
  const start = addDays(date, -6)
  const win = sorted.filter((x) => x.date >= start && x.date <= date)
  return win.length ? win.reduce((s, x) => s + x.kg, 0) / win.length : undefined
}

/** Construit les journées de la période, à partir des aliments, des infos du jour et des pesées. */
export function buildDays(from: DayKey, to: DayKey, entries: Entry[], days: Day[], weights: Weight[], goals: Goals): DayStat[] {
  const byDate = new Map<DayKey, Entry[]>()
  for (const e of entries) {
    const l = byDate.get(e.date)
    if (l) l.push(e)
    else byDate.set(e.date, [e])
  }
  const dayMap = new Map(days.map((d) => [d.date, d]))
  const sortedW = [...weights].sort((a, b) => a.date.localeCompare(b.date))
  const wMap = new Map(sortedW.map((w) => [w.date, w.kg]))

  return dayRange(from, to).map((date) => {
    const list = byDate.get(date) ?? []
    const t = sumNutrients(list.map((e) => e.totals))
    const d = dayMap.get(date)
    const training = d?.training ?? false
    return {
      date,
      logged: list.length > 0,
      training,
      kcal: Math.round(t.kcal),
      protein: t.protein,
      carbs: t.carbs,
      fat: t.fat,
      fiber: t.fiber,
      sugars: t.sugars,
      salt: t.salt,
      waterMl: d?.waterMl ?? 0,
      steps: d?.steps,
      sleepHours: d?.sleepHours,
      target: dayTargets(goals, training, d?.kcalAdjust).kcal,
      weight: wMap.get(date),
      trend: trendAt(sortedW, date),
    }
  })
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : undefined)

/** Moyennes sur les jours notés uniquement (un jour vide n'est pas un jour à 0 kcal). */
export function averages(stats: DayStat[]) {
  const l = stats.filter((s) => s.logged)
  return {
    n: l.length,
    kcal: mean(l.map((s) => s.kcal)),
    protein: mean(l.map((s) => s.protein)),
    carbs: mean(l.map((s) => s.carbs)),
    fat: mean(l.map((s) => s.fat)),
  }
}

/** Tolérance autour de l'objectif pour compter un jour « dans l'objectif ». */
export const ON_TARGET_KCAL = 150

/** Régularité : jours notés, série en cours, % de jours dans l'objectif. */
export function regularity(stats: DayStat[], loggedDates: Set<DayKey>) {
  const logged = stats.filter((s) => s.logged)
  const onTarget = logged.filter((s) => Math.abs(s.kcal - s.target) <= ON_TARGET_KCAL).length
  // Série : jours notés d'affilée jusqu'à aujourd'hui (aujourd'hui pas encore noté ne casse pas la série).
  let d = todayKey()
  if (!loggedDates.has(d)) d = addDays(d, -1)
  let streak = 0
  while (loggedDates.has(d)) {
    streak++
    d = addDays(d, -1)
  }
  return {
    logged: logged.length,
    total: stats.length,
    streak,
    onTargetPct: logged.length ? Math.round((onTarget / logged.length) * 100) : undefined,
  }
}

/** Seuils du TDEE adaptatif. */
export const TDEE_WINDOW = 21
export const TDEE_MIN_LOGGED = 12
export const KCAL_PER_KG = 7700
/** Plancher : jamais moins de 1 800 kcal conseillées. */
export const MIN_KCAL = 1800

export type TdeeResult =
  | { ok: false; reason: string; logged: number }
  | {
      ok: true
      tdee: number
      intake: number
      logged: number
      /** Variation de poids en kg par semaine (négatif = perte). */
      kgPerWeek: number
      startTrend: number
      endTrend: number
      suggestedRest: number
      suggestedTraining: number
      /** Date estimée pour atteindre le poids visé (si on perd du poids et qu'il reste à perdre). */
      goalDate?: DayKey
    }

/**
 * Dépense réelle sur les 21 derniers jours (aujourd'hui exclu, la journée n'est pas finie) :
 * TDEE = apport moyen − (variation de la moyenne de poids sur 7 jours × 7 700 / nombre de jours).
 */
export function adaptiveTdee(stats: DayStat[], weights: Weight[], targetKg: number): TdeeResult {
  const end = addDays(todayKey(), -1)
  const start = addDays(end, -(TDEE_WINDOW - 1))
  const win = stats.filter((s) => s.date >= start && s.date <= end)
  const logged = win.filter((s) => s.logged)
  if (logged.length < TDEE_MIN_LOGGED) {
    return { ok: false, logged: logged.length, reason: `Il faut au moins ${TDEE_MIN_LOGGED} jours notés sur les ${TDEE_WINDOW} derniers (${logged.length} pour l'instant).` }
  }
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date))
  // Pesées de la première et de la dernière semaine de la fenêtre.
  const first = sorted.filter((w) => w.date >= start && w.date <= addDays(start, 6))
  const last = sorted.filter((w) => w.date >= addDays(end, -6) && w.date <= end)
  if (!first.length || !last.length) {
    return { ok: false, logged: logged.length, reason: 'Il faut des pesées au début et à la fin des 3 dernières semaines.' }
  }
  const avgDate = (ws: Weight[]) => mean(ws.map((w) => fromKey(w.date).getTime()))!
  const startTrend = mean(first.map((w) => w.kg))!
  const endTrend = mean(last.map((w) => w.kg))!
  // Écart entre le « milieu » des deux groupes de pesées, en jours (≈ 14).
  const span = Math.max(1, (avgDate(last) - avgDate(first)) / 86400000)
  const delta = endTrend - startTrend
  const intake = mean(logged.map((s) => s.kcal))!
  const tdee = Math.round(intake - (delta * KCAL_PER_KG) / span)
  const kgPerWeek = (delta / span) * 7

  const suggestedRest = Math.max(MIN_KCAL, Math.round((tdee - 550) / 10) * 10)
  const suggestedTraining = suggestedRest + 150

  let goalDate: DayKey | undefined
  const current = sorted.at(-1) ? trendAt(sorted, sorted.at(-1)!.date) : undefined
  if (current !== undefined && kgPerWeek < -0.05 && current > targetKg) {
    const daysLeft = Math.ceil(((current - targetKg) / -kgPerWeek) * 7)
    if (daysLeft < 365 * 3) goalDate = addDays(todayKey(), daysLeft)
  }

  return { ok: true, tdee, intake: Math.round(intake), logged: logged.length, kgPerWeek, startTrend, endTrend, suggestedRest, suggestedTraining, goalDate }
}

/** Période affichée dans les tendances. */
export type Period = '7' | '30' | '90' | 'all'

export function periodStart(p: Period, firstDate: DayKey | undefined): DayKey {
  const today = todayKey()
  if (p === 'all') return firstDate && firstDate < today ? firstDate : addDays(today, -6)
  return addDays(today, -(Number(p) - 1))
}

/** Au-delà de 92 jours, on regroupe par semaine pour garder des barres lisibles. */
export function bucketWeeks(stats: DayStat[]): DayStat[] {
  if (stats.length <= 92) return stats
  const out: DayStat[] = []
  for (let i = 0; i < stats.length; i += 7) {
    const chunk = stats.slice(i, i + 7)
    const l = chunk.filter((s) => s.logged)
    const avg = (f: (s: DayStat) => number | undefined, list = l) => {
      const v = list.map(f).filter((x): x is number => x !== undefined)
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined
    }
    out.push({
      date: chunk[0].date,
      logged: l.length > 0,
      training: false,
      kcal: Math.round(avg((s) => s.kcal) ?? 0),
      protein: avg((s) => s.protein) ?? 0,
      carbs: avg((s) => s.carbs) ?? 0,
      fat: avg((s) => s.fat) ?? 0,
      fiber: avg((s) => s.fiber) ?? 0,
      sugars: avg((s) => s.sugars) ?? 0,
      salt: avg((s) => s.salt) ?? 0,
      waterMl: avg((s) => s.waterMl || undefined, chunk) ?? 0,
      steps: avg((s) => s.steps, chunk),
      sleepHours: avg((s) => s.sleepHours, chunk),
      target: Math.round(avg((s) => s.target, chunk) ?? 0),
      weight: avg((s) => s.weight, chunk),
      trend: avg((s) => s.trend, chunk),
    })
  }
  return out
}
