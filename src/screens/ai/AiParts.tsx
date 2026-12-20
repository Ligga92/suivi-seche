import { useRef, useState, type ReactNode } from 'react'
import { IconCamera } from '../../components/icons'
import { GeminiError } from '../../lib/gemini'
import type { AiOptions } from '../../lib/ai'

/**
 * Suivi d'un appel IA : message d'avancement, annulation, modèle de secours utilisé.
 * Chaque lancement reçoit un numéro : une réponse arrivée après « Annuler » (ou après un
 * nouvel essai) est simplement ignorée.
 */
export function useAiRun() {
  const runId = useRef(0)
  const [status, setStatus] = useState<string | null>(null)
  const [fallback, setFallback] = useState<string | null>(null)

  /** Lance une tâche IA ; renvoie null si elle a été annulée entre-temps. */
  const run = async <T,>(task: (opts: AiOptions) => Promise<T>, preferLite = false): Promise<{ ok: true; value: T } | { ok: false; error: unknown } | null> => {
    const id = ++runId.current
    setStatus(null)
    setFallback(null)
    const live = () => id === runId.current
    try {
      const value = await task({
        preferLite,
        onStatus: (s) => live() && setStatus(s),
        onModel: (model, used) => live() && setFallback(used ? model : null),
      })
      return live() ? { ok: true, value } : null
    } catch (error) {
      return live() ? { ok: false, error } : null
    }
  }
  /** Abandonne l'appel en cours (sa réponse sera ignorée). */
  const cancel = () => { runId.current++ }
  return { run, cancel, status, fallback }
}

/**
 * Bouton qui ouvre l'appareil photo ou la photothèque (choix proposé par iOS).
 * `capture` n'est volontairement pas utilisé : il empêcherait de choisir une photo existante.
 */
export function PhotoButton({ label, onPick, secondary }: { label: string; onPick: (f: File) => void; secondary?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button
        onClick={() => input.current?.click()}
        className={`pressable flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-semibold ${
          secondary ? 'bg-white/8 text-white' : 'bg-accent text-white'
        }`}
      >
        <IconCamera width={22} height={22} /> {label}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = '' // permet de reprendre la même photo
          if (f) onPick(f)
        }}
      />
    </>
  )
}

/** Indicateur pendant l'analyse, avec l'avancement (nouvel essai, modèle léger) et « Annuler ». */
export function Analyzing({ text, status, onCancel }: { text: string; status?: string | null; onCancel: () => void }) {
  return (
    <div className="flex flex-col items-center py-14 text-center">
      <span className="size-9 animate-spin rounded-full border-[3px] border-white/15 border-t-fiber" />
      <p className="mt-4 text-[17px] font-semibold">{text}</p>
      <p className="mt-1 text-[14px] text-muted">{status ?? 'Quelques secondes…'}</p>
      <button onClick={onCancel} className="pressable mt-6 min-h-11 px-6 text-[16px] font-medium text-accent">
        Annuler
      </button>
    </div>
  )
}

/** Mention discrète quand la réponse vient du modèle de secours. */
export const FallbackNote = ({ model }: { model: string | null }) =>
  model ? <p className="mb-3 text-[12px] text-muted">Analysé avec le modèle léger ({model}), Gemini principal étant surchargé.</p> : null

/** Message d'erreur IA, avec accès aux Réglages si la clé manque ou est invalide. */
export function AiErrorBox({ error, onRetry, onRetryLite, onSettings, children }: {
  error: unknown
  onRetry: () => void
  /** Nouvel essai directement avec le modèle léger (si Gemini est surchargé ou trop lent). */
  onRetryLite?: () => void
  onSettings: () => void
  children?: ReactNode
}) {
  const e = error instanceof GeminiError ? error : null
  const needsKey = e?.kind === 'no-key' || e?.kind === 'bad-key'
  const overloaded = e?.kind === 'busy' || e?.kind === 'timeout' || e?.kind === 'quota' || e?.kind === 'other'
  // Détail brut à recopier pour le diagnostic (code HTTP, message du serveur ou du navigateur).
  const detail = e?.detail ?? (error instanceof Error && !e ? `${error.name} : ${error.message || 'réponse vide'}` : undefined)
  return (
    <div className="rounded-2xl bg-card p-4">
      <p className="text-[17px] font-semibold">{needsKey ? 'Clé API nécessaire' : 'Analyse impossible'}</p>
      <p className="mt-1 text-[15px] leading-snug text-muted">{e?.message ?? 'Erreur inattendue. Réessaie.'}</p>
      {needsKey ? (
        <button onClick={onSettings} className="pressable mt-4 min-h-12 w-full rounded-xl bg-accent text-[16px] font-semibold text-white">
          Ouvrir les Réglages
        </button>
      ) : (
        <button onClick={onRetry} className="pressable mt-4 min-h-12 w-full rounded-xl bg-accent text-[16px] font-semibold text-white">
          Réessayer
        </button>
      )}
      {!needsKey && overloaded && onRetryLite && (
        <button onClick={onRetryLite} className="pressable mt-2 min-h-12 w-full rounded-xl bg-white/8 text-[16px] font-semibold text-white">
          Réessayer avec le modèle rapide
        </button>
      )}
      {children}
      {detail && <p className="mt-3 text-[12px] leading-snug break-words text-muted/80 select-text">Détail : {detail}</p>}
    </div>
  )
}

/** Badge « IA » violet pour les titres. */
export const AiBadge = () => (
  <span className="ml-1.5 inline-flex h-[18px] items-center rounded-[5px] bg-fiber/20 px-1.5 align-middle text-[11px] font-semibold text-fiber">IA</span>
)
