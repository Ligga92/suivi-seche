import type { ReactNode } from 'react'

/** Message centré pour un écran ou une liste vide. */
export function EmptyState({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className="flex flex-col items-center px-8 py-16 text-center">
      <div className="mb-4 grid size-16 place-items-center rounded-full bg-card2 text-muted">{icon}</div>
      <p className="text-[17px] font-semibold">{title}</p>
      <p className="mt-1 text-[15px] leading-snug text-muted">{text}</p>
    </div>
  )
}
