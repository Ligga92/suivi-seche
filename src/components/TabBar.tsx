import type { ComponentType, SVGProps } from 'react'
import { IconBody, IconCoach, IconJournal, IconPlus, IconStats } from './icons'

export type Tab = 'journal' | 'stats' | 'body' | 'coach'

const TABS: Array<{ id: Tab; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }> = [
  { id: 'journal', label: 'Journal', Icon: IconJournal },
  { id: 'stats', label: 'Stats', Icon: IconStats },
  { id: 'body', label: 'Corps', Icon: IconBody },
  { id: 'coach', label: 'Coach', Icon: IconCoach },
]

interface Props {
  active: Tab
  onChange: (t: Tab) => void
  onAdd: () => void
}

/** Barre d'onglets du bas : Journal · Stats · (+) · Corps · Coach */
export function TabBar({ active, onChange, onAdd }: Props) {
  const item = ({ id, label, Icon }: (typeof TABS)[number]) => {
    const on = id === active
    return (
      <button
        key={id}
        onClick={() => onChange(id)}
        aria-current={on ? 'page' : undefined}
        className={`pressable flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 pt-1.5 ${on ? 'text-white' : 'text-muted'}`}
      >
        <Icon width={25} height={25} strokeWidth={on ? 2.2 : 1.8} />
        <span className="text-[10px] font-medium tracking-wide">{label}</span>
      </button>
    )
  }

  return (
    <nav className="pb-safe absolute inset-x-0 bottom-0 z-30 border-t border-sep/70 bg-card/85 backdrop-blur-xl">
      <div className="mx-auto flex h-[54px] max-w-lg items-stretch">
        {TABS.slice(0, 2).map(item)}
        <div className="flex flex-1 items-start justify-center">
          <button
            onClick={onAdd}
            aria-label="Ajouter"
            className="pressable -mt-4 grid size-[58px] place-items-center rounded-full bg-accent text-white shadow-[0_6px_20px_rgba(255,90,54,0.45)]"
          >
            <IconPlus width={30} height={30} strokeWidth={2.6} />
          </button>
        </div>
        {TABS.slice(2).map(item)}
      </div>
    </nav>
  )
}
