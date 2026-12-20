import { useRef, type ReactNode } from 'react'
import { IconCamera } from '../../components/icons'
import { GeminiError } from '../../lib/gemini'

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

/** Indicateur pendant l'analyse. */
export function Analyzing({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center py-14 text-center">
      <span className="size-9 animate-spin rounded-full border-[3px] border-white/15 border-t-fiber" />
      <p className="mt-4 text-[17px] font-semibold">{text}</p>
      <p className="mt-1 text-[14px] text-muted">Quelques secondes…</p>
    </div>
  )
}

/** Message d'erreur IA, avec accès aux Réglages si la clé manque ou est invalide. */
export function AiErrorBox({ error, onRetry, onSettings, children }: {
  error: unknown
  onRetry: () => void
  onSettings: () => void
  children?: ReactNode
}) {
  const e = error instanceof GeminiError ? error : null
  const needsKey = e?.kind === 'no-key' || e?.kind === 'bad-key'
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
      {children}
    </div>
  )
}

/** Badge « IA » violet pour les titres. */
export const AiBadge = () => (
  <span className="ml-1.5 inline-flex h-[18px] items-center rounded-[5px] bg-fiber/20 px-1.5 align-middle text-[11px] font-semibold text-fiber">IA</span>
)
