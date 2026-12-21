/**
 * Import Apple Santé via le presse-papiers.
 *
 * Une web app installée sur l'écran d'accueil a son propre stockage, séparé de Safari : un Raccourci
 * qui ouvrirait une URL écrirait dans Safari, pas dans l'app. Le Raccourci « Santé → Suivi Sèche »
 * copie donc un petit texte dans le presse-papiers, et l'app le lit au tap sur « Importer depuis Santé ».
 *
 * Format accepté (une ligne par mesure, séparateur « | » ou « ; ») :
 *   P|2026-12-20|8123                            → pas du jour (déjà additionnés par Santé)
 *   S|2026-12-19 23:41|2026-12-20 07:12|Core     → une phase de sommeil (début, fin, valeur)
 * Le JSON {"steps":[{"date","value"}],"sleep":[{"start","end","value"}]} est aussi accepté.
 */
import { db } from '../db/db'
import type { Day, DayKey } from '../db/types'
import { toKey } from './date'

export interface HealthDay { date: DayKey; steps?: number; sleepHours?: number }

interface SleepSample { start: Date; end: Date; value: string }

/** « 2026-12-20 07:12 », « 2026-12-20T07:12 », « 20/12/2026 07:12 » → Date locale. */
function parseDate(s: string): Date | undefined {
  const t = s.trim()
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2})[:h](\d{2}))?/)
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0))
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,à]+(\d{1,2})[:h](\d{2}))?/)
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0))
  return undefined
}

/** Nombre écrit à la française ou non (« 8 123 », « 8123,0 »). */
const parseNum = (s: string) => Number(s.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'))

/** Phases « éveillé » : ne comptent pas comme du sommeil. */
const AWAKE = /éveil|eveil|awake|réveil/i
/** « Au lit » : compté seulement s'il n'y a aucune phase de sommeil détaillée (vieux iPhone sans montre). */
const IN_BED = /au lit|in ?bed/i

/** Durée de sommeil (h) par nuit, rattachée au jour du réveil. Les chevauchements (montre + iPhone) ne comptent qu'une fois. */
export function sleepByDay(samples: SleepSample[]): Map<DayKey, number> {
  const asleep = samples.filter((s) => !AWAKE.test(s.value) && !IN_BED.test(s.value))
  const use = (asleep.length ? asleep : samples.filter((s) => IN_BED.test(s.value)))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start.getTime() - b.start.getTime())
  // Fusion des intervalles qui se chevauchent.
  const merged: Array<{ start: number; end: number }> = []
  for (const s of use) {
    const last = merged.at(-1)
    if (last && s.start.getTime() <= last.end) last.end = Math.max(last.end, s.end.getTime())
    else merged.push({ start: s.start.getTime(), end: s.end.getTime() })
  }
  const out = new Map<DayKey, number>()
  for (const i of merged) {
    // Une sieste l'après-midi compte pour le jour même ; la nuit, pour le jour du réveil.
    const key = toKey(new Date(i.end))
    out.set(key, (out.get(key) ?? 0) + (i.end - i.start) / 3600000)
  }
  return out
}

/** Lit le texte copié par le Raccourci. Renvoie les jours trouvés (du plus ancien au plus récent). */
export function parseHealth(text: string): HealthDay[] {
  const steps = new Map<DayKey, number>()
  const sleep: SleepSample[] = []
  const t = text.trim()

  if (t.startsWith('{')) {
    try {
      const j = JSON.parse(t) as { steps?: Array<{ date: string; value: number | string }>; sleep?: Array<{ start: string; end: string; value?: string }> }
      for (const s of j.steps ?? []) {
        const d = parseDate(String(s.date))
        if (d) steps.set(toKey(d), (steps.get(toKey(d)) ?? 0) + parseNum(String(s.value)))
      }
      for (const s of j.sleep ?? []) {
        const start = parseDate(s.start), end = parseDate(s.end)
        if (start && end) sleep.push({ start, end, value: s.value ?? '' })
      }
    } catch { /* on tente le format ligne par ligne */ }
  }

  for (const line of t.split(/\r?\n/)) {
    const f = line.split(/[|;]/).map((x) => x.trim())
    const kind = f[0]?.toUpperCase()
    if (kind === 'P' && f.length >= 3) {
      const d = parseDate(f[1]), n = parseNum(f[2])
      if (d && Number.isFinite(n)) steps.set(toKey(d), (steps.get(toKey(d)) ?? 0) + n)
    } else if (kind === 'S' && f.length >= 3) {
      const start = parseDate(f[1]), end = parseDate(f[2])
      if (start && end) sleep.push({ start, end, value: f[3] ?? '' })
    }
  }

  const sleepMap = sleepByDay(sleep)
  const dates = [...new Set([...steps.keys(), ...sleepMap.keys()])].sort()
  return dates.map((date) => {
    const st = steps.get(date)
    const sl = sleepMap.get(date)
    return {
      date,
      steps: st !== undefined && st > 0 ? Math.round(st) : undefined,
      sleepHours: sl !== undefined && sl >= 0.5 && sl <= 16 ? Math.round(sl * 10) / 10 : undefined,
    }
  }).filter((d) => d.steps !== undefined || d.sleepHours !== undefined)
}

/** Écrit les pas et le sommeil dans chaque jour (Santé fait foi). Renvoie l'état d'avant pour « Annuler ». */
export async function applyHealth(days: HealthDay[]): Promise<Array<Day | { date: DayKey; missing: true }>> {
  const before: Array<Day | { date: DayKey; missing: true }> = []
  await db.transaction('rw', db.days, async () => {
    for (const h of days) {
      const cur = await db.days.get(h.date)
      before.push(cur ?? { date: h.date, missing: true })
      await db.days.put({
        date: h.date, training: false, waterMl: 0, ...cur,
        ...(h.steps !== undefined ? { steps: h.steps } : {}),
        ...(h.sleepHours !== undefined ? { sleepHours: h.sleepHours } : {}),
      })
    }
  })
  const s = await db.settings.get('app')
  if (s) await db.settings.put({ ...s, healthImportedAt: Date.now() })
  return before
}

export async function undoHealth(before: Array<Day | { date: DayKey; missing: true }>): Promise<void> {
  await db.transaction('rw', db.days, async () => {
    for (const b of before) {
      if ('missing' in b) await db.days.delete(b.date)
      else await db.days.put(b)
    }
  })
}
