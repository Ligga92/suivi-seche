import { IconPlus } from '../../components/icons'
import { SourceBadge } from '../../components/SourceBadge'
import { fmt } from '../../lib/format'
import type { FoodDraft } from '../../lib/foodDraft'
import { scale } from '../../lib/nutrition'
import type { Usual } from '../../db/types'
import { quantityText } from '../../lib/portions'

/** Ligne de résultat : tap = fiche aliment, « + » = ajout direct de la portion habituelle. */
export function FoodRow({ draft, usual, onOpen, onQuickAdd }: {
  draft: FoodDraft
  /** Portion proposée (ajoutée par le « + »). */
  usual: Usual
  onOpen: () => void
  onQuickAdd: () => void
}) {
  const kcal = scale(draft.per100g, usual.grams).kcal
  return (
    <div className="flex min-h-[58px] items-center">
      <button onClick={onOpen} className="row-press flex min-w-0 flex-1 flex-col items-start px-4 py-2 text-left">
        <span className="w-full truncate text-[16px]">{draft.name}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted">
          {draft.brand && <span className="max-w-[40%] truncate">{draft.brand} ·</span>}
          <span className="tabular">{quantityText({ ...usual, portionOnly: draft.portionOnly })} · {fmt(kcal)} kcal</span>
          <SourceBadge source={draft.source} />
        </span>
      </button>
      <button
        onClick={onQuickAdd}
        aria-label={`Ajouter ${draft.name}`}
        className="pressable mr-2 grid size-11 shrink-0 place-items-center"
      >
        <span className="grid size-8 place-items-center rounded-full bg-accent/15 text-accent">
          <IconPlus width={18} height={18} strokeWidth={2.6} />
        </span>
      </button>
    </div>
  )
}

/** Liste groupée avec séparateurs. */
export function FoodList({ children }: { children: React.ReactNode[] }) {
  return (
    <div className="overflow-hidden rounded-2xl bg-card">
      {children.map((c, i) => (
        <div key={i} className="relative">
          {c}
          {i < children.length - 1 && <div className="pointer-events-none absolute right-0 bottom-0 left-4 h-px bg-sep" />}
        </div>
      ))}
    </div>
  )
}
