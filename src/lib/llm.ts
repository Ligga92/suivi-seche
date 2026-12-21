/**
 * Aiguillage entre les deux IA : l'IA principale (Claude par défaut, au choix dans les
 * Réglages) répond ; si elle n'est pas configurée, surchargée, à court de quota ou trop
 * lente, on bascule automatiquement sur l'autre. Même consignes, même schéma JSON.
 */
import { db } from '../db/db'
import type { AiProvider } from '../db/types'
import { AiError } from './aiError'
import { askClaudeFull } from './claude'
import { askGeminiFull, type CallOptions, type GeminiResult } from './gemini'

export const PROVIDER_NAMES: Record<AiProvider, string> = { claude: 'Claude', gemini: 'Gemini' }

/** Erreurs pour lesquelles l'autre IA a des chances de réussir. */
const SWITCHABLE = new Set<AiError['kind']>(['no-key', 'busy', 'quota', 'timeout'])

export interface AiResult<T> extends GeminiResult<T> {
  provider: AiProvider
}

const callers: Record<AiProvider, <T>(o: CallOptions) => Promise<GeminiResult<T>>> = {
  claude: askClaudeFull,
  gemini: askGeminiFull,
}

export async function askAi<T>(opts: CallOptions): Promise<AiResult<T>> {
  const s = await db.settings.get('app')
  const primary: AiProvider = s?.aiPrimary ?? 'claude'
  const secondary: AiProvider = primary === 'claude' ? 'gemini' : 'claude'

  let first: AiError
  try {
    return { ...(await callers[primary]<T>(opts)), provider: primary }
  } catch (e) {
    if (!(e instanceof AiError) || !SWITCHABLE.has(e.kind)) throw e
    first = e
  }

  // L'autre IA n'a pas de clé : on garde l'erreur de la principale (plus parlante).
  const hasOtherKey = secondary === 'claude' ? !!s?.claudeApiKey : !!s?.geminiApiKey
  if (!hasOtherKey) {
    if (first.kind === 'no-key') throw new AiError('no-key', 'Ajoute une clé API Claude ou Gemini dans les Réglages pour utiliser l’IA.')
    throw first
  }

  if (first.kind !== 'no-key') opts.onStatus?.(`${PROVIDER_NAMES[primary]} indisponible, essai avec ${PROVIDER_NAMES[secondary]}…`)
  try {
    const r = await callers[secondary]<T>(opts)
    // Pas de clé pour l'IA principale : l'autre est utilisée normalement, sans mention de secours.
    return { ...r, provider: secondary, usedFallback: first.kind !== 'no-key' || r.usedFallback }
  } catch (e) {
    if (e instanceof AiError && first.kind !== 'no-key')
      e.detail = `${e.detail ?? ''} — avant : ${first.detail ?? first.message}`
    throw e
  }
}
