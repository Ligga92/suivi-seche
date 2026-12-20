/**
 * Appels à l'API Google Gemini (offre gratuite), directement depuis le navigateur
 * avec la clé de l'utilisateur, stockée uniquement sur son téléphone (IndexedDB).
 * Réponses en JSON structuré (responseMimeType + responseJsonSchema).
 *
 * Robustesse :
 * - 30 s maximum par appel, puis un message clair (jamais de chargement infini) ;
 * - sur 503 (surchargé) ou 429 (quota), 2 nouveaux essais avec une attente croissante ;
 * - si le modèle reste indisponible, bascule sur un modèle Flash-Lite gratuit ;
 * - chaque erreur garde son détail technique (affiché en petit pour le diagnostic).
 */
import { db } from '../db/db'

/** Modèle « Flash » stable le plus récent de l'offre gratuite (vérifié sur la doc en décembre 2026). */
export const GEMINI_MODEL = 'gemini-3.8-flash'
/** Modèle de secours plus léger et plus rapide, lui aussi gratuit (alias maintenu par Google). */
export const LITE_MODEL = 'gemini-flash-lite-latest'
const FALLBACK_MODELS = [LITE_MODEL]
const API = 'https://generativelanguage.googleapis.com/v1beta/models'

const CALL_TIMEOUT_MS = 30_000
/** Attentes avant les nouveaux essais sur 503 / 429. */
const RETRY_DELAYS_MS = [2_000, 5_000]

export type GeminiErrorKind = 'no-key' | 'offline' | 'timeout' | 'bad-key' | 'quota' | 'busy' | 'blocked' | 'other'

export class GeminiError extends Error {
  kind: GeminiErrorKind
  /** Détail technique brut (code HTTP, message du serveur ou du navigateur), pour le diagnostic. */
  detail?: string
  constructor(kind: GeminiErrorKind, message: string, detail?: string) {
    super(message)
    this.kind = kind
    this.detail = detail
  }
}

export type Part = { text: string } | { inline_data: { mime_type: string; data: string } }

export interface CallOptions {
  parts: Part[]
  /** Schéma JSON de la réponse attendue. */
  schema: object
  system?: string
  /** Clé à utiliser (sinon celle des Réglages). */
  apiKey?: string
  /** Messages d'avancement (« Gemini est occupé, nouvel essai… »). */
  onStatus?: (status: string) => void
  /** Commencer directement par le modèle léger (bouton « Réessayer avec le modèle rapide »). */
  preferLite?: boolean
  /** Échanges précédents d'une discussion (coach), du plus ancien au plus récent. */
  history?: Array<{ role: 'user' | 'model'; text: string }>
  /** Créativité de la réponse (0,2 par défaut : réponses précises). */
  temperature?: number
}

export interface GeminiResult<T> {
  data: T
  /** Modèle qui a répondu. */
  model: string
  /** Vrai si on a dû basculer sur un modèle de secours. */
  usedFallback: boolean
}

/**
 * Retire de la clé ce qui ne peut jamais en faire partie : espaces, retours à la ligne,
 * caractères invisibles (espace insécable, largeur nulle…) et caractères non ASCII.
 * Un copier-coller sur iPhone en ajoute parfois, et le navigateur refuse alors d'envoyer
 * l'en-tête contenant la clé. Tous les caractères ASCII visibles sont gardés : les clés
 * Google peuvent contenir des points ou d'autres symboles (ex. « AQ.Ab8… »).
 */
export const cleanApiKey = (key: string) => key.replace(/[^\x21-\x7E]/g, '')

export async function getApiKey(): Promise<string | undefined> {
  return cleanApiKey((await db.settings.get('app'))?.geminiApiKey ?? '') || undefined
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Appelle Gemini et renvoie la réponse JSON déjà analysée. */
export async function askGemini<T>(opts: CallOptions): Promise<T> {
  return (await askGeminiFull<T>(opts)).data
}

/** Comme askGemini, mais indique aussi quel modèle a répondu. */
export async function askGeminiFull<T>({ parts, schema, system, apiKey, onStatus, preferLite, history, temperature }: CallOptions): Promise<GeminiResult<T>> {
  const key = apiKey !== undefined ? cleanApiKey(apiKey) : await getApiKey()
  if (!key) throw new GeminiError('no-key', 'Ajoute ta clé API Gemini dans les Réglages pour utiliser l’IA.')
  if (!navigator.onLine) throw new GeminiError('offline', 'Pas de connexion internet : l’IA a besoin du réseau.')

  const models = preferLite ? FALLBACK_MODELS : [GEMINI_MODEL, ...FALLBACK_MODELS]
  let lastError: GeminiError | null = null

  for (let m = 0; m < models.length; m++) {
    const model = models[m]
    if (m > 0 && lastError) onStatus?.('Modèle principal indisponible, essai avec un modèle plus léger…')

    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      let res: RawResponse
      try {
        res = await send(model, key, buildBody(model, parts, schema, system, history, temperature))
      } catch (e) {
        // Pas de réponse en 30 s : inutile d'insister sur ce modèle, on passe au plus léger.
        if (e instanceof GeminiError && e.kind === 'timeout') { lastError = e; break }
        throw e
      }

      if (res.ok) {
        return { data: parseAnswer<T>(res.body, model), model, usedFallback: model !== GEMINI_MODEL }
      }

      const err = toError(res.status, res.body, model)
      lastError = err
      // Modèle introuvable (retiré ou renommé) : on passe directement au suivant.
      if (res.status === 404) break
      // Surcharge ou quota : on attend un peu, puis on réessaie le même modèle.
      if (err.kind === 'busy' || err.kind === 'quota') {
        if (attempt < RETRY_DELAYS_MS.length) {
          onStatus?.('Gemini est occupé, nouvel essai…')
          await sleep(RETRY_DELAYS_MS[attempt])
          continue
        }
        break // essais épuisés : modèle suivant
      }
      throw err // clé invalide, contenu refusé… : inutile d'insister
    }
  }
  throw lastError ?? new GeminiError('other', 'Gemini n’a pas pu répondre. Réessaie.')
}

function buildBody(model: string, parts: Part[], schema: object, system?: string, history: CallOptions['history'] = [], temperature = 0.2) {
  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents: [...history.map((h) => ({ role: h.role, parts: [{ text: h.text }] })), { role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: schema,
      temperature,
      // Réflexion courte pour répondre vite (les modèles Lite n'ont pas ce réglage).
      ...(model.includes('lite') ? {} : { thinkingConfig: { thinkingLevel: 'low' } }),
    },
  }
}

function parseAnswer<T>(json: unknown, model: string): T {
  const j = json as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>
    promptFeedback?: { blockReason?: string }
  }
  const cand = j?.candidates?.[0]
  const text = cand?.content?.parts?.map((p) => p.text ?? '').join('')
  if (!text) {
    if (j?.promptFeedback?.blockReason || cand?.finishReason === 'SAFETY')
      throw new GeminiError('blocked', 'Gemini a refusé d’analyser ce contenu. Essaie une autre photo ou un autre texte.',
        `${model} · ${j?.promptFeedback?.blockReason ?? cand?.finishReason}`)
    throw new GeminiError('other', 'Gemini n’a pas renvoyé de réponse. Réessaie.', `${model} · finishReason ${cand?.finishReason ?? '?'}`)
  }
  try {
    return JSON.parse(text) as T
  } catch {
    throw new GeminiError('other', 'Réponse de Gemini illisible. Réessaie.', `${model} · ${text.slice(0, 120)}`)
  }
}

interface RawResponse {
  ok: boolean
  status: number
  body: unknown
}

/**
 * Envoie la requête avec un délai maximal de 30 s, réponse comprise.
 * Le délai est géré ici (et non par AbortSignal.timeout) : Safari signale la coupure
 * comme une « AbortError », qu'on doit reconnaître pour afficher le bon message.
 */
async function send(model: string, key: string, body: object): Promise<RawResponse> {
  const url = `${API}/${model}:generateContent`
  const json = JSON.stringify(body)
  try {
    // Envoi normal : clé dans l'en-tête (méthode recommandée par Google).
    return await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: json,
    })
  } catch (first) {
    if (first instanceof GeminiError) throw first // délai dépassé : pas de second essai
    try {
      // Secours : requête « simple » (clé dans l'adresse, corps en texte brut, que Gemini lit comme du JSON).
      // Le navigateur l'envoie sans vérification préalable : contourne un blocage de l'en-tête.
      return await fetchWithTimeout(`${url}?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: json,
      })
    } catch (second) {
      if (second instanceof GeminiError) throw second
      throw new GeminiError('offline', 'Impossible de joindre Gemini. Vérifie ta connexion.', `${model} · ${describe(second)}`)
    }
  }
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<RawResponse> {
  const controller = new AbortController()
  let timedOut = false
  let timer: ReturnType<typeof setTimeout> | undefined
  // Double sécurité : on coupe la requête ET on n'attend plus la promesse au-delà du délai.
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true
      controller.abort()
      reject(timeoutError(url))
    }, CALL_TIMEOUT_MS)
  })
  try {
    const run = (async () => {
      const res = await fetch(url, { ...init, signal: controller.signal })
      let body: unknown = null
      try { body = await res.json() } catch { /* corps vide ou non JSON */ }
      return { ok: res.ok, status: res.status, body }
    })()
    return await Promise.race([run, deadline])
  } catch (e) {
    if (timedOut) throw timeoutError(url)
    throw e
  } finally {
    clearTimeout(timer)
  }
}

function timeoutError(url: string): GeminiError {
  const model = url.match(/models\/([^:]+)/)?.[1] ?? '?'
  return new GeminiError(
    'timeout',
    'Gemini n’a pas répondu en 30 secondes. Il est sans doute surchargé : réessaie, ou essaie le modèle rapide.',
    `${model} · délai de ${CALL_TIMEOUT_MS / 1000} s dépassé`,
  )
}

const describe = (e: unknown) => (e instanceof Error ? `${e.name} : ${e.message}` : String(e))

/** Traduit une erreur HTTP de Gemini en message clair (le détail brut est conservé). */
function toError(status: number, body: unknown, model: string): GeminiError {
  const err = (body as { error?: { message?: string; status?: string; details?: Array<{ reason?: string }> } })?.error
  const message = err?.message ?? ''
  const reason = err?.details?.find((d) => d.reason)?.reason ?? err?.status ?? ''
  const detail = `${model} · HTTP ${status}${reason ? ` · ${reason}` : ''}${message ? ` · ${message}` : ''}`

  if (status === 429)
    return new GeminiError('quota', 'Quota gratuit de Gemini atteint. Attends une minute et réessaie (ou demain si la limite du jour est atteinte).', detail)
  if (reason === 'API_KEY_INVALID' || status === 401 || (status === 400 && /api key/i.test(message)))
    return new GeminiError('bad-key', 'Clé API Gemini invalide. Vérifie-la dans les Réglages.', detail)
  if (status === 403)
    return new GeminiError('bad-key', 'Cette clé n’a pas accès à Gemini. Crée une nouvelle clé sur aistudio.google.com.', detail)
  if (status === 503 || status === 500 || status === 502 || status === 504)
    return new GeminiError('busy', 'Gemini est surchargé pour le moment. Réessaie dans quelques instants.', detail)
  if (status === 404)
    return new GeminiError('other', 'Modèle Gemini introuvable.', detail)
  return new GeminiError('other', `Erreur Gemini (${status}).`, detail)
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
