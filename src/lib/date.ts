import type { DayKey } from '../db/types'

/** Date locale → « AAAA-MM-JJ ». */
export function toKey(d: Date): DayKey {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/** « AAAA-MM-JJ » → Date (à midi, pour éviter les surprises des changements d'heure). */
export function fromKey(k: DayKey): Date {
  const [y, m, d] = k.split('-').map(Number)
  return new Date(y, m - 1, d, 12)
}

export function addDays(k: DayKey, n: number): DayKey {
  const d = fromKey(k)
  d.setDate(d.getDate() + n)
  return toKey(d)
}

export const todayKey = () => toKey(new Date())
