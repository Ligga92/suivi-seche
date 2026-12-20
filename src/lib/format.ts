/** Mise en forme française des nombres et dates. */

const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

/** 2100 → « 2 100 » */
export const fmt = (n: number) => nf0.format(n)
/** 92.35 → « 92,4 » */
export const fmt1 = (n: number) => nf1.format(n)

/** « Dim. 20 déc. » */
export function shortDate(d: Date): string {
  const wd = d.toLocaleDateString('fr-FR', { weekday: 'short' })
  const md = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${md}`
}
