/** Ligne de formulaire iOS : libellé à gauche, champ aligné à droite, unité. */
export function FormField({ label, value, onChange, unit, placeholder = '0', dot, text, last, autoFocus }: {
  label: string
  value: string
  onChange: (v: string) => void
  unit?: string
  placeholder?: string
  dot?: string
  /** Champ texte libre (sinon numérique). */
  text?: boolean
  last?: boolean
  autoFocus?: boolean
}) {
  return (
    <label className={`flex min-h-11 items-center gap-3 px-4 py-1.5 ${last ? '' : 'border-b border-sep'}`}>
      {dot && <span className="size-2.5 shrink-0 rounded-full" style={{ background: dot }} />}
      <span className="shrink-0 text-[16px]">{label}</span>
      <input
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(text ? e.target.value : e.target.value.replace(/[^\d.,]/g, ''))}
        placeholder={placeholder}
        inputMode={text ? 'text' : 'decimal'}
        className="tabular min-w-0 flex-1 bg-transparent text-right font-semibold outline-none placeholder:font-normal placeholder:text-muted/60"
      />
      {unit && <span className="w-8 text-[15px] text-muted">{unit}</span>}
    </label>
  )
}

/** « 12,5 » → 12.5 ; vide ou invalide → undefined. */
export const parseNum = (s: string): number | undefined => {
  const n = Number(s.replace(',', '.').trim())
  return s.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : undefined
}

/** 12.5 → « 12,5 » ; undefined → « ». */
export const showNum = (n: number | undefined): string =>
  n === undefined ? '' : String(Math.round(n * 100) / 100).replace('.', ',')

/** Ligne de date (sélecteur natif iOS). */
export function DateField({ label = 'Date', value, onChange, max, last }: {
  label?: string
  value: string
  onChange: (v: string) => void
  max?: string
  last?: boolean
}) {
  return (
    <label className={`flex min-h-11 items-center gap-3 px-4 py-1.5 ${last ? '' : 'border-b border-sep'}`}>
      <span className="flex-1 text-[16px]">{label}</span>
      <input
        type="date"
        value={value}
        max={max}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="tabular min-h-8 rounded-lg bg-white/8 px-2.5 text-right font-semibold [color-scheme:dark] outline-none"
      />
    </label>
  )
}
