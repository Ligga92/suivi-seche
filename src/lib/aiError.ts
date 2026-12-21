/** Erreur commune aux deux IA (Claude et Gemini), avec un message clair en français. */
export type AiErrorKind = 'no-key' | 'offline' | 'timeout' | 'bad-key' | 'quota' | 'busy' | 'blocked' | 'other'

export class AiError extends Error {
  kind: AiErrorKind
  /** Détail technique brut (code HTTP, message du serveur ou du navigateur), pour le diagnostic. */
  detail?: string
  constructor(kind: AiErrorKind, message: string, detail?: string) {
    super(message)
    this.kind = kind
    this.detail = detail
  }
}

/**
 * Retire de la clé ce qui ne peut jamais en faire partie : espaces, retours à la ligne,
 * caractères invisibles (espace insécable, largeur nulle…) et caractères non ASCII.
 * Un copier-coller sur iPhone en ajoute parfois, et le navigateur refuse alors d'envoyer
 * l'en-tête contenant la clé. Tous les caractères ASCII visibles sont gardés.
 */
export const cleanApiKey = (key: string) => key.replace(/[^\x21-\x7E]/g, '')
