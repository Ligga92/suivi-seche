/**
 * Bouton photo universel : reconnaît ce que montre la photo.
 * 1. Code-barres lu sur place (zxing, hors connexion, gratuit) ;
 * 2. sinon l'IA classe la photo (assiette, étiquette, carte de resto, frigo/placard).
 */
import type { AiOptions } from './ai'
import { isValidGtin } from './barcode'
import type { DecodeHintType as Hint } from '@zxing/library'

export type { PhotoKind } from './ai'
import type { PhotoKind } from './ai'

export interface Detected { kind: PhotoKind; barcode?: string }

async function decodeBarcode(photo: Blob): Promise<string | undefined> {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')])
  const hints = new Map<Hint, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]],
    [DecodeHintType.TRY_HARDER, true],
  ])
  const url = URL.createObjectURL(photo)
  try {
    const r = await new BrowserMultiFormatReader(hints).decodeFromImageUrl(url)
    const code = r.getText()
    return isValidGtin(code) ? code : undefined
  } catch {
    return undefined // pas de code-barres lisible
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function detectPhoto(photo: Blob, opts: AiOptions = {}): Promise<Detected> {
  const code = await decodeBarcode(photo)
  // Un code-barres seul : parcours code-barres. (Un emballage avec tableau nutritionnel passe par l'IA.)
  const { classifyPhoto } = await import('./ai')
  if (code) {
    try {
      const r = await classifyPhoto(photo, opts)
      return r.kind === 'label' ? { kind: 'label', barcode: code } : { kind: 'barcode', barcode: code }
    } catch {
      return { kind: 'barcode', barcode: code }
    }
  }
  const r = await classifyPhoto(photo, opts)
  if (r.kind === 'barcode') return isValidGtin(r.barcode) ? { kind: 'barcode', barcode: r.barcode } : { kind: 'label' }
  return { kind: r.kind, barcode: isValidGtin(r.barcode) ? r.barcode : undefined }
}

export const KIND_LABEL: Record<PhotoKind, string> = {
  plate: 'Assiette',
  label: 'Étiquette',
  barcode: 'Code-barres',
  menu: 'Carte de resto',
  stock: 'Frigo / placard',
}
export const KIND_EMOJI: Record<PhotoKind, string> = { plate: '🍽️', label: '🏷️', barcode: '▥', menu: '📋', stock: '🧊' }
