import { useEffect, useState } from 'react'

export interface Action {
  label: string
  onSelect: () => void
  destructive?: boolean
}

/**
 * Menu d'actions iOS (le « … »). Monte du bas avec un bouton « Annuler » séparé.
 */
export function ActionSheet({ open, title, actions, onClose }: {
  open: boolean
  title?: string
  actions: Action[]
  onClose: () => void
}) {
  const [closing, setClosing] = useState(false)
  useEffect(() => { if (open) setClosing(false) }, [open])
  if (!open) return null

  const close = (then?: () => void) => {
    setClosing(true)
    setTimeout(() => { onClose(); then?.() }, 180)
  }

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true">
      <div onClick={() => close()} className={`absolute inset-0 bg-black/50 transition-opacity duration-200 ${closing ? 'opacity-0' : 'animate-fade-in'}`} />
      <div
        className={`absolute inset-x-0 bottom-0 mx-auto max-w-lg px-2 pb-[calc(env(safe-area-inset-bottom)+8px)] transition-transform duration-200 ${closing ? 'translate-y-full' : 'animate-sheet-in'}`}
      >
        <div className="overflow-hidden rounded-[14px] bg-[#2C2C2E]/95 backdrop-blur-xl">
          {title && <p className="border-b border-white/10 px-4 py-3 text-center text-[13px] text-muted">{title}</p>}
          {actions.map((a, i) => (
            <button
              key={a.label}
              onClick={() => close(a.onSelect)}
              className={`row-press block h-[57px] w-full text-[20px] ${a.destructive ? 'text-fat' : 'text-accent'} ${i > 0 ? 'border-t border-white/10' : ''}`}
            >
              {a.label}
            </button>
          ))}
        </div>
        <button onClick={() => close()} className="row-press mt-2 h-[57px] w-full rounded-[14px] bg-[#2C2C2E] text-[20px] font-semibold text-accent">
          Annuler
        </button>
      </div>
    </div>
  )
}
