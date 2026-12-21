/**
 * Ajustement mensuel des calories : une fois par mois, si la dépense réelle (TDEE adaptatif)
 * montre une perte hors de 0,3 à 0,9 kg par semaine, les objectifs sont ajustés tout seuls
 * (TDEE − 550 au repos, +150 les jours de séance, jamais sous 1 800 kcal) et le Journal l'affiche, avec Annuler.
 */
import { db } from '../db/db'
import { DEFAULT_GOALS, DEFAULT_SETTINGS } from '../db/settings'
import { addDays, todayKey } from './date'
import { adaptiveTdee, buildDays, daysBetween } from './stats'

export const LOSS_MIN = 0.3
export const LOSS_MAX = 0.9
const EVERY_DAYS = 30

let running: Promise<void> | null = null

export function ensureMonthlyAdjust(): Promise<void> {
  running ??= (async () => {
    const s = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
    const today = todayKey()
    if (s.autoAdjust && daysBetween(s.autoAdjust.checkedOn, today) < EVERY_DAYS) return
    const goals = { ...DEFAULT_GOALS, ...s.goals }
    const from = addDays(today, -30)
    const [entries, days, weights] = await Promise.all([
      db.entries.where('date').between(from, today, true, true).toArray(),
      db.days.where('date').between(from, today, true, true).toArray(),
      db.weights.orderBy('date').toArray(),
    ])
    const t = adaptiveTdee(buildDays(from, today, entries, days, weights, goals), weights, goals.targetWeightKg)
    // Pas assez de données : on réessaiera à la prochaine ouverture.
    if (!t.ok) return
    const loss = -t.kgPerWeek
    const inRange = loss >= LOSS_MIN && loss <= LOSS_MAX
    const after = { kcalRest: t.suggestedRest, kcalTraining: t.suggestedTraining }
    const before = { kcalRest: goals.kcalRest, kcalTraining: goals.kcalTraining }
    const cur = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
    if (inRange || Math.abs(after.kcalRest - before.kcalRest) < 50) {
      await db.settings.put({ ...cur, autoAdjust: { ...cur.autoAdjust, checkedOn: today } })
      return
    }
    await db.settings.put({
      ...cur,
      goals: { ...goals, ...after },
      autoAdjust: { checkedOn: today, last: { date: today, kgPerWeek: t.kgPerWeek, tdee: t.tdee, before, after } },
    })
  })().finally(() => { running = null })
  return running
}

async function patchLast(patch: { seen?: boolean; undone?: boolean }, goals?: { kcalRest: number; kcalTraining: number }) {
  const s = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
  if (!s.autoAdjust?.last) return
  await db.settings.put({
    ...s,
    ...(goals ? { goals: { ...DEFAULT_GOALS, ...s.goals, ...goals } } : {}),
    autoAdjust: { ...s.autoAdjust, last: { ...s.autoAdjust.last, ...patch } },
  })
}

export const dismissAdjust = () => patchLast({ seen: true })
export async function undoAdjust(): Promise<void> {
  const s = await db.settings.get('app')
  const last = s?.autoAdjust?.last
  if (last) await patchLast({ seen: true, undone: true }, last.before)
}
