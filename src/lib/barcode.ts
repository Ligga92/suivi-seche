/** Codes-barres alimentaires : EAN-13, EAN-8, UPC-A (12 chiffres), UPC-E (8 chiffres). */

/** Vérifie le chiffre de contrôle (norme GTIN). Évite d'interroger l'API pour une faute de frappe. */
export function isValidGtin(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false
  const digits = code.split('').map(Number)
  const check = digits.pop()!
  // De droite à gauche : poids 3, 1, 3, 1…
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === check
}

/** Variantes d'un même code (un UPC-A à 12 chiffres = l'EAN-13 avec un 0 devant). */
export function barcodeVariants(code: string): string[] {
  const v = new Set([code])
  if (code.length === 12) v.add(`0${code}`)
  if (code.length === 13 && code.startsWith('0')) v.add(code.slice(1))
  return [...v]
}
