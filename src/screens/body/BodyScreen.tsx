import { useState } from 'react'
import { ScreenHeader } from '../../components/ScreenHeader'
import { PhotoSeriesSheet } from './PhotoSeries'
import { useMeasurements, usePhotos, useWeights } from '../../db/body'
import { useSettings } from '../../db/settings'
import { MeasureSection } from './MeasureSection'
import { PhotoSection } from './PhotoSection'
import { WeightSection } from './WeightSection'

/** Écran Corps : poids, mensurations et photos de progression. */
export function BodyScreen({ onSettings }: { onSettings: () => void }) {
  const { goals } = useSettings()
  const weights = useWeights()
  const measurements = useMeasurements()
  const photos = usePhotos()
  const [series, setSeries] = useState(false)
  return (
    <>
      <ScreenHeader title="Corps" onSettings={onSettings} />
      <div className="space-y-3 px-4 pt-3">
        {weights && <WeightSection weights={weights} targetKg={goals.targetWeightKg} />}
        {measurements && <MeasureSection list={measurements} />}
        {photos && <PhotoSection photos={photos} />}
        <button onClick={() => setSeries(true)} className="pressable min-h-12 w-full rounded-2xl bg-card text-[16px] font-semibold text-accent">
          📸 Nouvelle série : photos + mensurations
        </button>
      </div>
      <PhotoSeriesSheet open={series} onClose={() => setSeries(false)} />
    </>
  )
}
