import { hideToast, useToast } from '../lib/toast'

/** Affiche le message temporaire courant au-dessus de la barre d'onglets. */
export function Toast() {
  const t = useToast()
  if (!t) return null
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+76px)] z-[70] flex justify-center px-4">
      <div key={t.id} className="animate-fade-in pointer-events-auto flex min-h-11 items-center gap-4 rounded-full bg-[#3A3A3C] py-1 pr-2 pl-5 shadow-xl">
        <span className="text-[15px]">{t.text}</span>
        {t.action && (
          <button
            onClick={() => { t.action!.run(); hideToast() }}
            className="pressable min-h-9 rounded-full px-3 text-[15px] font-semibold text-accent"
          >
            {t.action.label}
          </button>
        )}
      </div>
    </div>
  )
}
