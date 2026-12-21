/**
 * Appels à l'API Claude (Anthropic), directement depuis le navigateur avec la clé de
 * l'utilisateur, stockée uniquement sur son téléphone (IndexedDB). Le SDK officiel, avec
 * `dangerouslyAllowBrowser`, ajoute l'en-tête `anthropic-dangerous-direct-browser-access`
 * qui autorise l'appel depuis une page web (CORS).
 *
 * Mêmes entrées que Gemini (consignes, morceaux de texte / photo, schéma JSON) ; la réponse
 * est contrainte par le schéma grâce aux sorties structurées (`output_config.format`).
 */
import Anthropic from '@anthropic-ai/sdk'
import { db } from '../db/db'
import { AiError, cleanApiKey } from './aiError'
import type { CallOptions, GeminiResult } from './gemini'

/** Modèle Claude Haiku le plus récent (vérifié sur la doc Anthropic en décembre 2026). */
export const CLAUDE_MODEL = 'claude-haiku-5-5'

const CALL_TIMEOUT_MS = 30_000
/** Lire une page web prend plus de temps (récupération de la page, puis analyse). */
const WEB_TIMEOUT_MS = 90_000
/** Attente avant l'unique nouvel essai si Claude est surchargé. */
const RETRY_DELAY_MS = 2_000

export async function getClaudeKey(): Promise<string | undefined> {
  return cleanApiKey((await db.settings.get('app'))?.claudeApiKey ?? '') || undefined
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Les sorties structurées exigent `additionalProperties: false` sur chaque objet :
 * on l'ajoute aux schémas écrits pour Gemini, sans les modifier.
 */
function strictSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(strictSchema)
  if (!schema || typeof schema !== 'object') return schema
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(schema)) {
    out[k] = k === 'properties' && v && typeof v === 'object'
      ? Object.fromEntries(Object.entries(v).map(([name, sub]) => [name, strictSchema(sub)]))
      : strictSchema(v)
  }
  if (out.type === 'object') out.additionalProperties = false
  return out
}

/** Appelle Claude et renvoie la réponse JSON déjà analysée. */
export async function askClaudeFull<T>({ parts, schema, system, apiKey, onStatus, history = [], webFetch }: CallOptions): Promise<GeminiResult<T>> {
  const key = apiKey !== undefined ? cleanApiKey(apiKey) : await getClaudeKey()
  if (!key) throw new AiError('no-key', 'Ajoute ta clé API Claude dans les Réglages pour utiliser l’IA.')
  if (!navigator.onLine) throw new AiError('offline', 'Pas de connexion internet : l’IA a besoin du réseau.')

  // maxRetries à 0 : les nouveaux essais sont gérés ici, pour ne jamais dépasser le délai annoncé.
  const timeout = webFetch ? WEB_TIMEOUT_MS : CALL_TIMEOUT_MS
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 0, timeout })

  // Historique du coach : « model » devient « assistant », et la discussion doit commencer par l'utilisateur.
  const past: Anthropic.MessageParam[] = history.map((h) => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text }))
  while (past[0]?.role === 'assistant') past.shift()

  const content: Anthropic.ContentBlockParam[] = parts.map((p) =>
    'text' in p
      ? { type: 'text', text: p.text }
      : { type: 'image', source: { type: 'base64', media_type: p.inline_data.mime_type as 'image/jpeg', data: p.inline_data.data } },
  )

  const params: Anthropic.MessageCreateParamsNonStreaming = {
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    ...(system ? { system } : {}),
    messages: [...past, { role: 'user', content }],
    // Réflexion courte pour répondre vite, comme pour Gemini.
    output_config: { effort: 'low', format: { type: 'json_schema', schema: strictSchema(schema) as Record<string, unknown> } },
    // Lecture de page : l'API récupère la page elle-même (seules les adresses données par l'utilisateur sont autorisées).
    ...(webFetch ? { tools: [{ type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 3, max_content_tokens: 40_000 }] } : {}),
  }

  for (let attempt = 0; ; attempt++) {
    try {
      let res = await client.messages.create(params)
      // Outil côté serveur : la réponse peut être mise en pause ; on la relance telle quelle pour qu'elle continue.
      for (let i = 0; res.stop_reason === 'pause_turn' && i < 3; i++) {
        onStatus?.('Lecture de la page…')
        params.messages = [...params.messages, { role: 'assistant', content: res.content }]
        res = await client.messages.create(params)
      }
      return { data: parseAnswer<T>(res), model: CLAUDE_MODEL, usedFallback: false }
    } catch (e) {
      const err = e instanceof AiError ? e : toError(e)
      if (err.kind === 'busy' && attempt === 0) {
        onStatus?.('Claude est occupé, nouvel essai…')
        await sleep(RETRY_DELAY_MS)
        continue
      }
      throw err
    }
  }
}

function parseAnswer<T>(res: Anthropic.Message): T {
  if (res.stop_reason === 'refusal')
    throw new AiError('blocked', 'Claude a refusé d’analyser ce contenu. Essaie une autre photo ou un autre texte.',
      `${CLAUDE_MODEL} · refusal${res.stop_details?.category ? ` · ${res.stop_details.category}` : ''}`)
  // La réponse peut commencer par des blocs de réflexion ou de lecture de page : on ne garde que le texte final.
  const lastTool = res.content.findLastIndex((b) => b.type === 'server_tool_use' || b.type === 'web_fetch_tool_result')
  const text = res.content.slice(lastTool + 1).filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('')
  if (!text) throw new AiError('other', 'Claude n’a pas renvoyé de réponse. Réessaie.', `${CLAUDE_MODEL} · stop_reason ${res.stop_reason}`)
  try {
    return JSON.parse(text) as T
  } catch {
    throw new AiError('other', 'Réponse de Claude illisible. Réessaie.', `${CLAUDE_MODEL} · ${res.stop_reason} · ${text.slice(0, 120)}`)
  }
}

/** Traduit une erreur du SDK en message clair (le détail brut est conservé). */
function toError(e: unknown): AiError {
  if (e instanceof Anthropic.APIConnectionTimeoutError)
    return new AiError('timeout', 'Claude n’a pas répondu à temps. Réessaie.', `${CLAUDE_MODEL} · délai dépassé`)
  if (e instanceof Anthropic.APIUserAbortError)
    return new AiError('timeout', 'Appel à Claude interrompu.', `${CLAUDE_MODEL} · annulé`)
  if (e instanceof Anthropic.APIConnectionError)
    return new AiError('offline', 'Impossible de joindre Claude. Vérifie ta connexion.', `${CLAUDE_MODEL} · ${e.message}`)
  if (!(e instanceof Anthropic.APIError))
    return new AiError('other', 'Erreur inattendue avec Claude. Réessaie.', e instanceof Error ? `${e.name} : ${e.message}` : String(e))

  const body = e.error as { error?: { type?: string; message?: string } } | undefined
  const message = body?.error?.message ?? e.message
  const detail = `${CLAUDE_MODEL} · HTTP ${e.status ?? '?'}${body?.error?.type ? ` · ${body.error.type}` : ''}${message ? ` · ${message}` : ''}`

  if (e instanceof Anthropic.AuthenticationError)
    return new AiError('bad-key', 'Clé API Claude invalide. Vérifie-la dans les Réglages.', detail)
  if (e instanceof Anthropic.PermissionDeniedError)
    return new AiError('bad-key', 'Cette clé n’a pas accès à Claude. Crée une nouvelle clé sur platform.claude.com.', detail)
  if (e instanceof Anthropic.RateLimitError)
    return new AiError('quota', 'Limite d’utilisation de Claude atteinte. Attends une minute et réessaie.', detail)
  if (e instanceof Anthropic.BadRequestError && /web fetch/i.test(message))
    return new AiError('other', 'La lecture de pages web est désactivée pour ta clé Claude (réglage « Capabilities » sur platform.claude.com). Colle plutôt le texte de la recette.', detail)
  if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(message))
    return new AiError('quota', 'Crédit API Claude épuisé. Recharge-le sur platform.claude.com (Billing).', detail)
  if (e instanceof Anthropic.InternalServerError)
    return new AiError('busy', 'Claude est surchargé pour le moment. Réessaie dans quelques instants.', detail)
  if (e instanceof Anthropic.NotFoundError)
    return new AiError('other', 'Modèle Claude introuvable.', detail)
  return new AiError('other', `Erreur Claude (${e.status ?? '?'}).`, detail)
}

/** Vérifie qu'une clé fonctionne (bouton « Tester » des Réglages). */
export async function testClaudeKey(key: string): Promise<void> {
  const r = await askClaudeFull<{ ok: boolean }>({
    apiKey: key,
    parts: [{ text: 'Réponds simplement ok = true.' }],
    schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
  })
  if (!r || typeof r.data.ok !== 'boolean') throw new AiError('other', 'Réponse inattendue de Claude.')
}
