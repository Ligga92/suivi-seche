import type { ReactNode } from 'react'
import { IconGear } from './icons'

interface Props {
  title: string
  subtitle?: ReactNode
  onSettings?: () => void
}

/** Grand titre façon iOS, avec accès aux Réglages en haut à droite. */
export function ScreenHeader({ title, subtitle, onSettings }: Props) {
  return (
    <header className="pt-header px-5">
      <div className="flex h-11 items-center justify-end">
        {onSettings && (
          <button onClick={onSettings} aria-label="Réglages" className="pressable -mr-2 grid size-11 place-items-center text-muted">
            <IconGear width={24} height={24} />
          </button>
        )}
      </div>
      <h1 className="text-[34px] leading-tight font-bold tracking-tight">{title}</h1>
      {subtitle && <p className="mt-0.5 text-[15px] text-muted">{subtitle}</p>}
    </header>
  )
}
