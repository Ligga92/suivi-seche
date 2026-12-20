import { ScreenHeader } from '../../components/ScreenHeader'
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
  return (
    <>
      <ScreenHeader title="Corps" onSettings={onSettings} />
      <div className="space-y-3 px-4 pt-3">
        {weights && <WeightSection weights={weights} targetKg={goals.targetWeightKg} />}
        {measurements && <MeasureSection list={measurements} />}
        {photos && <PhotoSection photos={photos} />}
      </div>
    </>
  )
}
