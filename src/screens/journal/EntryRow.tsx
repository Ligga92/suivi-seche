import { useRef, useState } from 'react'
import { SourceBadge } from '../../components/SourceBadge'
import type { Entry } from '../../db/types'
import { fmt, fmt1 } from '../../lib/format'

const REVEAL = 88 // largeur du bouton « Supprimer » révélé
const FULL = 0.55 // au-delà de 55 % de la largeur, la ligne est supprimée directement

/** Quantité lisible : « 150 g » ou « 1,5 portion ». */
export function quantityLabel(e: Pick<Entry, 'grams' | 'portionOnly'>): string {
  if (e.portionOnly) {
    const n = e.grams / 100
    return `${fmt1(n)} portion${n > 1 ? 's' : ''}`
  }
  return `${fmt(e.grams)} g`
}

export function MacroDots({ protein, carbs, fat }: { protein: number; carbs: number; fat: number }) {
  const dot = (v: number, color: string, l: string) => (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <span className="size-1.5 rounded-full" style={{ background: color }} />
      <span className="tabular">{fmt(v)} g</span>
      <span className="sr-only">{l}</span>
    </span>
  )
  return (
    <span className="flex items-center gap-2.5 text-[12px] text-muted">
      {dot(protein, 'var(--color-protein)', 'protéines')}
      {dot(carbs, 'var(--color-carbs)', 'glucides')}
      {dot(fat, 'var(--color-fat)', 'lipides')}
    </span>
  )
}

/**
 * Une ligne d'aliment. Tap = ouvrir la fiche ; glisser vers la gauche = révéler
 * « Supprimer » (ou supprimer directement en glissant loin).
 */
export function EntryRow({ entry, onOpen, onDelete }: { entry: Entry; onOpen: () => void; onDelete: () => void }) {
  const [x, setX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const g = useRef<{ x0: number; y0: number; base: number; axis: 'x' | 'y' | null } | null>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  // Vrai si le dernier geste était un glissement : le « click » qui suit doit être ignoré.
  const swiped = useRef(false)

  const onDown = (e: React.PointerEvent) => {
    swiped.current = false
    g.current = { x0: e.clientX, y0: e.clientY, base: x, axis: null }
  }
  const onMove = (e: React.PointerEvent) => {
    const s = g.current
    if (!s) return
    const dx = e.clientX - s.x0
    const dy = e.clientY - s.y0
    if (!s.axis) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
        s.axis = 'x'
        ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
        setDragging(true)
      } else if (Math.abs(dy) > 8) s.axis = 'y'
    }
    if (s.axis === 'x') {
      swiped.current = true
      const w = rowRef.current?.offsetWidth ?? 390
      setX(Math.min(0, Math.max(-w, s.base + dx)))
    }
    if (s.axis === 'y') swiped.current = true
  }
  const onUp = () => {
    const s = g.current
    g.current = null
    setDragging(false)
    if (!s || s.axis !== 'x') return
    const w = rowRef.current?.offsetWidth ?? 390
    if (-x > w * FULL) {
      setX(-w)
      setTimeout(onDelete, 180)
    } else setX(-x > REVEAL / 2 ? -REVEAL : 0)
  }
  const onClick = () => {
    if (x !== 0) return setX(0) // un tap referme le bouton révélé
    onOpen()
  }

  return (
    <div ref={rowRef} className="relative overflow-hidden">
      {/* Fond rouge révélé par le glissement */}
      <button
        onClick={onDelete}
        aria-label={`Supprimer ${entry.name}`}
        className="absolute inset-y-0 right-0 flex items-center justify-end bg-fat pr-5 text-[15px] font-semibold text-white"
        style={{ width: Math.max(REVEAL, -x) }}
      >
        Supprimer
      </button>
      <div
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClick={() => { if (!swiped.current) onClick() }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && onOpen()}
        className="row-press relative flex min-h-[60px] cursor-pointer touch-pan-y items-center gap-3 bg-card px-4 py-2.5 select-none"
        style={{ transform: `translateX(${x}px)`, transition: dragging ? 'none' : 'transform 0.25s cubic-bezier(0.32,0.72,0,1)' }}
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px]">{entry.name}</p>
          <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted">
            <span className="tabular">{quantityLabel(entry)}</span>
            <SourceBadge source={entry.source} />
          </div>
          <div className="mt-1">
            <MacroDots protein={entry.totals.protein} carbs={entry.totals.carbs} fat={entry.totals.fat} />
          </div>
        </div>
        <span className="tabular text-[16px] font-semibold">{fmt(entry.totals.kcal)}</span>
      </div>
    </div>
  )
}
