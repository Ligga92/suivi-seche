import { useSettings } from '../../db/settings'
import { dismissAdjust, LOSS_MAX, LOSS_MIN, undoAdjust } from '../../lib/autoAdjust'
import { fmt, fmt1 } from '../../lib/format'
import { showToast } from '../../lib/toast'

/** Notification : objectifs ajustés automatiquement ce mois-ci (avec Annuler). */
export function AdjustCard() {
  const { autoAdjust } = useSettings()
  const last = autoAdjust?.last
  if (!last || last.seen) return null
  const loss = -last.kgPerWeek
  const why = loss > LOSS_MAX
    ? `Tu perds ${fmt1(loss)} kg par semaine : un peu trop vite pour garder ton muscle.`
    : loss > 0
      ? `Tu perds ${fmt1(loss)} kg par semaine : moins que les ${fmt1(LOSS_MIN)} kg visés.`
      : 'Ton poids ne baisse plus ces dernières semaines.'
  return (
    <div className="rounded-2xl bg-card p-4">
      <p className="text-[16px] font-semibold">⚙️ Objectifs ajustés pour le mois</p>
      <p className="mt-1 text-[14px] leading-snug text-muted">
        {why} D'après ta dépense réelle (~{fmt(last.tdee)} kcal) :
      </p>
      <p className="tabular mt-2 text-[15px]">
        Repos {fmt(last.before.kcalRest)} → <span className="font-semibold">{fmt(last.after.kcalRest)} kcal</span>
        <br />
        Séance {fmt(last.before.kcalTraining)} → <span className="font-semibold">{fmt(last.after.kcalTraining)} kcal</span>
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button onClick={() => dismissAdjust()} className="pressable min-h-11 rounded-xl bg-white/12 text-[15px] font-semibold text-kcal">OK</button>
        <button onClick={async () => { await undoAdjust(); showToast('Objectifs remis comme avant') }} className="pressable min-h-11 rounded-xl bg-white/6 text-[15px] font-medium text-muted">Annuler</button>
      </div>
    </div>
  )
}
