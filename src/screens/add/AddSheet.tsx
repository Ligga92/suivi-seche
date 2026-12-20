import type { ComponentType, SVGProps } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { Chips } from '../../components/Chips'
import { IconBarcode, IconBolt, IconCamera, IconLabel } from '../../components/icons'
import type { MealSlot } from '../../db/types'
import { MEAL_ORDER, MEAL_SHORT, MEAL_TO } from '../../lib/meals'

interface Props {
  open: boolean
  meal: MealSlot
  onMealChange: (m: MealSlot) => void
  onClose: () => void
  onQuickAdd: () => void
}

/** Panneau « Ajouter au … » ouvert par le bouton +. */
export function AddSheet({ open, meal, onMealChange, onClose, onQuickAdd }: Props) {
  return (
    <BottomSheet open={open} onClose={onClose} title={`Ajouter ${MEAL_TO[meal]}`}>
      <div className="pt-1">
        <Chips value={meal} onChange={onMealChange} options={MEAL_ORDER.map((m) => ({ value: m, label: MEAL_SHORT[m] }))} />

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Action Icon={IconBarcode} label="Scanner un code-barres" color="var(--color-carbs)" soon="Phase 5" />
          <Action Icon={IconCamera} label="Photo IA" color="var(--color-fiber)" soon="Phase 6" />
          <Action Icon={IconLabel} label="Scanner une étiquette" color="var(--color-protein)" soon="Phase 6" />
          <Action Icon={IconBolt} label="Ajout rapide" color="var(--color-kcal)" onClick={onQuickAdd} />
        </div>

        <p className="py-8 text-center text-[15px] text-muted">
          Recherche, récents, favoris et Mes aliments arrivent à la phase 3.
        </p>
      </div>
    </BottomSheet>
  )
}

function Action({ Icon, label, color, onClick, soon }: {
  Icon: ComponentType<SVGProps<SVGSVGElement>>
  label: string
  color: string
  onClick?: () => void
  soon?: string
}) {
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className="pressable flex min-h-[88px] flex-col items-start justify-between rounded-2xl bg-card p-3.5 text-left disabled:opacity-45"
    >
      <span className="grid size-9 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)`, color }}>
        <Icon width={21} height={21} />
      </span>
      <span className="mt-2 text-[15px] leading-tight font-semibold">
        {label}
        {soon && <span className="block text-[12px] font-normal text-muted">{soon}</span>}
      </span>
    </button>
  )
}
