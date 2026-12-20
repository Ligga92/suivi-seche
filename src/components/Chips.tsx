/** Rangée de puces à choix unique, qui défile horizontalement si besoin. */
export function Chips<T extends string | number>({ value, options, onChange }: {
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (v: T) => void
}) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={String(o.value)}
            onClick={() => onChange(o.value)}
            className={`pressable min-h-9 shrink-0 rounded-full px-3.5 text-[15px] font-medium transition-colors ${
              on ? 'bg-white text-black' : 'bg-white/8 text-white'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
