import { EmptyState } from '../components/EmptyState'
import { IconBody, IconCoach, IconJournal, IconStats } from '../components/icons'
import { ScreenHeader } from '../components/ScreenHeader'
import { shortDate } from '../lib/format'

/* Écrans provisoires : leur contenu arrive dans les phases suivantes. */

type P = { onSettings: () => void }

export const JournalScreen = ({ onSettings }: P) => (
  <>
    <ScreenHeader title="Journal" subtitle={shortDate(new Date())} onSettings={onSettings} />
    <EmptyState icon={<IconJournal width={30} height={30} />} title="Le journal arrive bientôt" text="Anneaux, eau, repas et ajout d'aliments : phase 2." />
  </>
)

export const StatsScreen = ({ onSettings }: P) => (
  <>
    <ScreenHeader title="Tendances" onSettings={onSettings} />
    <EmptyState icon={<IconStats width={30} height={30} />} title="Pas encore de statistiques" text="Graphiques et dépense réelle : phase 8." />
  </>
)

export const BodyScreen = ({ onSettings }: P) => (
  <>
    <ScreenHeader title="Corps" onSettings={onSettings} />
    <EmptyState icon={<IconBody width={30} height={30} />} title="Poids, mensurations, photos" text="Arrivent à la phase 8." />
  </>
)

export const CoachScreen = ({ onSettings }: P) => (
  <>
    <ScreenHeader title="Coach" onSettings={onSettings} />
    <EmptyState icon={<IconCoach width={30} height={30} />} title="Ton coach IA" text="Discussion avec Gemini : phase 9." />
  </>
)
