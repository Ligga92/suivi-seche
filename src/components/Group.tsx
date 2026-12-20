import { Children, useEffect, useState, type ReactNode } from 'react'

/** Section de liste groupée iOS : titre gris au-dessus, carte arrondie, note en dessous. */
export function Group({ title, footer, children }: { title?: string; footer?: ReactNode; children: ReactNode }) {
  const rows = Children.toArray(children).filter(Boolean)
  return (
    <section className="mb-7">
      {title && <h2 className="mb-1.5 px-4 text-[13px] font-normal tracking-wide text-muted uppercase">{title}</h2>}
      <div className="overflow-hidden rounded-xl bg-card2">
        {rows.map((row, i) => (
          <div key={i} className="relative">
            {row}
            {i < rows.length - 1 && <div className="absolute right-0 bottom-0 left-4 h-px bg-sep" />}
          </div>
        ))}
      </div>
      {footer && <p className="mt-1.5 px-4 text-[13px] leading-snug text-muted">{footer}</p>}
    </section>
  )
}

/** Ligne simple : libellé à gauche, contenu à droite. */
export function Row({ label, dot, children }: { label: ReactNode; dot?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center gap-3 px-4 py-2">
      {dot && <span className="size-2.5 shrink-0 rounded-full" style={{ background: dot }} />}
      <span className="flex-1 text-[17px]">{label}</span>
      {children}
    </div>
  )
}

interface NumberRowProps {
  label: ReactNode
  /** `undefined` = pas encore renseigné (affiche « — »). */
  value: number | undefined
  unit: string
  onCommit: (v: number) => void
  /** Si fourni, vider le champ efface la valeur. */
  onClear?: () => void
  min?: number
  max?: number
  /** Nombre de décimales autorisées. */
  decimals?: number
  dot?: string
}

/**
 * Ligne avec un nombre modifiable. La valeur est enregistrée quand on quitte le champ
 * (ou touche « OK »). Une valeur hors limites est refusée et l'ancienne revient.
 */
export function NumberRow({ label, value, unit, onCommit, onClear, min = 0, max = 100000, decimals = 0, dot }: NumberRowProps) {
  const show = (v: number | undefined) =>
    v === undefined ? '' : decimals ? String(v).replace('.', ',') : String(Math.round(v))
  const [text, setText] = useState(show(value))
  const [focused, setFocused] = useState(false)

  // Resynchronise si la valeur change ailleurs (ex. réinitialisation).
  useEffect(() => {
    if (!focused) setText(show(value))
  }, [value, focused])

  const commit = () => {
    setFocused(false)
    if (text.trim() === '' && onClear) {
      if (value !== undefined) onClear()
      return
    }
    const n = Number(text.replace(',', '.').replace(/\s/g, ''))
    if (text.trim() === '' || !Number.isFinite(n) || n < min || n > max) {
      setText(show(value))
      return
    }
    const rounded = Number(n.toFixed(decimals))
    setText(show(rounded))
    if (rounded !== value) onCommit(rounded)
  }

  return (
    <label className="flex min-h-11 items-center gap-3 px-4 py-1.5">
      {dot && <span className="size-2.5 shrink-0 rounded-full" style={{ background: dot }} />}
      <span className="flex-1 text-[17px]">{label}</span>
      <input
        value={text}
        placeholder="—"
        inputMode={decimals ? 'decimal' : 'numeric'}
        enterKeyHint="done"
        onFocus={(e) => { setFocused(true); e.currentTarget.select() }}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="tabular w-24 bg-transparent text-right font-semibold text-white outline-none placeholder:text-muted focus:text-accent"
      />
      <span className="w-9 text-[15px] text-muted">{unit}</span>
    </label>
  )
}

/** Contrôle segmenté iOS. */
export function Segmented<T extends string>({ value, options, onChange }: {
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (v: T) => void
}) {
  return (
    <div className="flex rounded-[9px] bg-white/8 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-8 rounded-[7px] px-3.5 text-[14px] font-medium transition-colors ${
            o.value === value ? 'bg-white/20 text-white shadow' : 'text-muted'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
