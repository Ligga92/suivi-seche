/**
 * Appels à l'API Google Gemini (offre gratuite), directement depuis le navigateur
 * avec la clé de l'utilisateur, stockée uniquement sur son téléphone (IndexedDB).
 * Réponses en JSON structuré (responseMimeType + responseJsonSchema).
 */
import { db } from '../db/db'

/** Modèle « Flash » stable le plus récent de l'offre gratuite (vérifié sur la doc en décembre 2026). */
export const GEMINI_MODEL = 'gemini-3.8-flash'
/** Alias maintenu par Google, utilisé si le modèle ci-dessus venait à être retiré. */
const FALLBACK_MODEL = 'gemini-flash-latest'
const API = 'https://generativelanguage.googleapis.com/v1beta/models'

export type GeminiErrorKind = 'no-key' | 'offline' | 'bad-key' | 'quota' | 'busy' | 'blocked' | 'other'

export class GeminiError extends Error {
  kind: GeminiErrorKind
  constructor(kind: GeminiErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

export type Part = { text: string } | { inline_data: { mime_type: string; data: string } }

interface CallOptions {
  parts: Part[]
  /** Schéma JSON de la réponse attendue. */
  schema: object
  system?: string
  /** Clé à utiliser (sinon celle des Réglages). */
  apiKey?: string
}

export async function getApiKey(): Promise<string | undefined> {
  return (await db.settings.get('app'))?.geminiApiKey?.trim() || undefined
}

/** Appelle Gemini et renvoie la réponse JSON déjà analysée. */
export async function askGemini<T>({ parts, schema, system, apiKey }: CallOptions): Promise<T> {
  const key = apiKey ?? (await getApiKey())
  if (!key) throw new GeminiError('no-key', 'Ajoute ta clé API Gemini dans les Réglages pour utiliser l’IA.')
  if (!navigator.onLine) throw new GeminiError('offline', 'Pas de connexion internet : l’IA a besoin du réseau.')

  const body = {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: schema,
      temperature: 0.2,
      thinkingConfig: { thinkingLevel: 'low' }, // réponses rapides
    },
  }

  let res = await post(GEMINI_MODEL, key, body)
  if (res.status === 404) res = await post(FALLBACK_MODEL, key, body)
  if (!res.ok) throw await toError(res)

  const json = await res.json()
  const cand = json.candidates?.[0]
  const text: string | undefined = cand?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('')
  if (!text) {
    if (json.promptFeedback?.blockReason || cand?.finishReason === 'SAFETY')
      throw new GeminiError('blocked', 'Gemini a refusé d’analyser ce contenu. Essaie une autre photo ou un autre texte.')
    throw new GeminiError('other', 'Gemini n’a pas renvoyé de réponse. Réessaie.')
  }
  try {
    return JSON.parse(text) as T
  } catch {
    throw new GeminiError('other', 'Réponse de Gemini illisible. Réessaie.')
  }
}

async function post(model: string, key: string, body: object): Promise<Response> {
  try {
    return await fetch(`${API}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60000),
    })
  } catch (e) {
    const timeout = e instanceof DOMException && e.name === 'TimeoutError'
    throw new GeminiError('offline', timeout ? 'Gemini met trop de temps à répondre. Réessaie.' : 'Impossible de joindre Gemini. Vérifie ta connexion.')
  }
}

/** Traduit une erreur HTTP de Gemini en message clair. */
async function toError(res: Response): Promise<GeminiError> {
  let reason = ''
  let message = ''
  try {
    const j = await res.json()
    message = j.error?.message ?? ''
    reason = j.error?.details?.find((d: { reason?: string }) => d.reason)?.reason ?? j.error?.status ?? ''
  } catch { /* corps vide */ }

  if (res.status === 429)
    return new GeminiError(
      'quota',
      'Quota gratuit de Gemini atteint. Attends une minute et réessaie (ou demain si la limite du jour est atteinte).',
    )
  if (reason === 'API_KEY_INVALID' || res.status === 401 || (res.status === 400 && /api key/i.test(message)))
    return new GeminiError('bad-key', 'Clé API Gemini invalide. Vérifie-la dans les Réglages.')
  if (res.status === 403)
    return new GeminiError('bad-key', 'Cette clé n’a pas accès à Gemini. Crée une nouvelle clé sur aistudio.google.com.')
  if (res.status === 503 || res.status === 500)
    return new GeminiError('busy', 'Gemini est surchargé pour le moment. Réessaie dans quelques instants.')
  return new GeminiError('other', `Erreur Gemini (${res.status})${message ? ` : ${message}` : ''}`)
}

/** Vérifie qu'une clé fonctionne (bouton « Tester » des Réglages). */
export async function testApiKey(key: string): Promise<void> {
  const r = await askGemini<{ ok: boolean }>({
    apiKey: key,
    parts: [{ text: 'Réponds simplement ok = true.' }],
    schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
  })
  if (!r || typeof r.ok !== 'boolean') throw new GeminiError('other', 'Réponse inattendue de Gemini.')
}
