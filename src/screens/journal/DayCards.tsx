import { Group, NumberRow, Row } from '../../components/Group'
import { IconDrop, IconMinus, IconPlus } from '../../components/icons'
import { Switch } from '../../components/Switch'
import { patchDay } from '../../db/journal'
import type { Day } from '../../db/types'
import { fmt, fmt1 } from '../../lib/format'
import { ProgressBar } from './MoreNutrients'
import { HealthImportRow } from '../health/HealthImport'

const GLASS = 250

/** Ligne Eau : total / objectif, boutons − et + (250 ml), barre. */
export function WaterCard({ day, goalMl }: { day: Day; goalMl: number }) {
  const set = (ml: number) => patchDay(day.date, { waterMl: Math.max(0, ml) })
  return (
    <div className="rounded-2xl bg-card p-4">
      <div className="flex items-center gap-3">
        <div className="grid size-9 place-items-center rounded-full bg-water/15 text-water">
          <IconDrop width={20} height={20} />
        </div>
        <div className="flex-1">
          <p className="text-[15px] font-semibold">Eau</p>
          <p className="tabular text-[13px] text-muted">
            <span className="font-semibold text-white">{fmt1(day.waterMl / 1000)} L</span> / {fmt1(goalMl / 1000)} L
          </p>
        </div>
        <button
          onClick={() => set(day.waterMl - GLASS)}
          disabled={day.waterMl === 0}
          aria-label="Retirer 250 ml"
          className="pressable grid size-11 place-items-center rounded-full bg-white/8 disabled:opacity-30"
        >
          <IconMinus width={20} height={20} strokeWidth={2.4} />
        </button>
        <button
          onClick={() => set(day.waterMl + GLASS)}
          aria-label="Ajouter 250 ml"
          className="pressable grid size-11 place-items-center rounded-full bg-water text-black"
        >
          <IconPlus width={20} height={20} strokeWidth={2.6} />
        </button>
      </div>
      <div className="mt-3">
        <ProgressBar ratio={day.waterMl / goalMl} color="var(--color-water)" />
      </div>
    </div>
  )
}

/** Ligne Journée : jour de séance, pas, sommeil. */
export function DayInfoCard({ day, kcalRest, kcalTraining, stepsGoal }: {
  day: Day
  kcalRest: number
  kcalTraining: number
  stepsGoal: number
}) {
  return (
    <Group title="Journée">
      <Row label={<span>Jour de séance <span className="tabular text-[13px] text-muted">· {fmt(day.training ? kcalTraining : kcalRest)} kcal</span></span>}>
        <Switch label="Jour de séance" checked={day.training} onChange={(training) => patchDay(day.date, { training })} />
      </Row>
      <NumberRow
        label={<span>Pas <span className="tabular text-[13px] text-muted">· objectif {fmt(stepsGoal)}</span></span>}
        value={day.steps}
        unit="pas"
        max={100000}
        onCommit={(steps) => patchDay(day.date, { steps })}
        onClear={() => patchDay(day.date, { steps: undefined })}
      />
      <NumberRow
        label="Sommeil"
        value={day.sleepHours}
        unit="h"
        decimals={1}
        max={24}
        onCommit={(sleepHours) => patchDay(day.date, { sleepHours })}
        onClear={() => patchDay(day.date, { sleepHours: undefined })}
      />
      <HealthImportRow />
    </Group>
  )
}
