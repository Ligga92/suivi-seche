import { useEffect, useRef, useState, type ReactNode } from 'react'

interface Props {
  open: boolean
  onClose: () => void
  title?: ReactNode
  children: ReactNode
  /** Hauteur max (par défaut 92 % de l'écran). */
  maxHeight?: string
  /** Hauteur fixe (évite que le panneau change de taille pendant une recherche). */
  height?: string
}

/**
 * Panneau qui monte du bas de l'écran, façon iOS.
 * Se ferme en tapant le fond, en glissant la poignée vers le bas, ou avec Échap.
 */
export function BottomSheet({ open, onClose, title, children, maxHeight = 'calc(var(--app-h) * 0.92)', height }: Props) {
  const [mounted, setMounted] = useState(open)
  const [closing, setClosing] = useState(false)
  const [dragY, setDragY] = useState(0)
  const startY = useRef<number | null>(null)

  // Garde le panneau affiché le temps de l'animation de fermeture.
  useEffect(() => {
    if (open) {
      setMounted(true)
      setClosing(false)
      setDragY(0)
    } else if (mounted) {
      setClosing(true)
      const t = setTimeout(() => setMounted(false), 250)
      return () => clearTimeout(t)
    }
  }, [open, mounted])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!mounted) return null

  const onPointerDown = (e: React.PointerEvent) => {
    startY.current = e.clientY
    ;(e.target as Element).setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (startY.current !== null) setDragY(Math.max(0, e.clientY - startY.current))
  }
  const onPointerUp = () => {
    if (startY.current === null) return
    startY.current = null
    if (dragY > 100) onClose()
    else setDragY(0)
  }

  return (
    <div className="app-frame z-50" role="dialog" aria-modal="true">
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/60 transition-opacity duration-250 ${closing ? 'opacity-0' : 'animate-fade-in'}`}
      />
      <div
        className={`pb-safe absolute inset-x-0 bottom-0 mx-auto flex max-w-lg flex-col rounded-t-[14px] bg-card2 shadow-2xl ${closing ? '' : 'animate-sheet-in'}`}
        style={{
          maxHeight,
          height,
          transform: closing ? 'translateY(100%)' : `translateY(${dragY}px)`,
          transition: startY.current !== null ? 'none' : 'transform 0.25s cubic-bezier(0.32,0.72,0,1)',
        }}
      >
        {/* Zone de prise : poignée + titre */}
        <div
          className="touch-none select-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="mx-auto mt-2 h-[5px] w-9 rounded-full bg-white/25" />
          {title && <div className="px-5 pt-3 pb-2 text-center text-[17px] font-semibold">{title}</div>}
        </div>
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
      </div>
    </div>
  )
}
