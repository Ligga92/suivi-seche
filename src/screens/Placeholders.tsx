import { EmptyState } from '../components/EmptyState'
import { IconCoach } from '../components/icons'
import { ScreenHeader } from '../components/ScreenHeader'

/* Écrans provisoires : leur contenu arrive dans les phases suivantes. */

type P = { onSettings: () => void }

export const CoachScreen = ({ onSettings }: P) => (
  <>
    <ScreenHeader title="Coach" onSettings={onSettings} />
    <EmptyState icon={<IconCoach width={30} height={30} />} title="Ton coach IA" text="Discussion avec Gemini : phase 9." />
  </>
)
