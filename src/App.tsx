import { useState } from 'react'
import { BottomSheet } from './components/BottomSheet'
import { TabBar, type Tab } from './components/TabBar'
import { MEAL_LABELS, mealForHour } from './lib/meals'
import { BodyScreen, CoachScreen, JournalScreen, StatsScreen } from './screens/Placeholders'
import { SettingsScreen } from './screens/SettingsScreen'

export default function App() {
  const [tab, setTab] = useState<Tab>('journal')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)

  const openSettings = () => setSettingsOpen(true)
  const meal = mealForHour(new Date().getHours() + new Date().getMinutes() / 60)

  return (
    <div className="h-full">
      {/* Contenu de l'onglet : seule cette zone défile. La marge du bas laisse la place à la barre d'onglets. */}
      <main
        key={tab}
        className="no-scrollbar animate-fade-in h-full overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom)+90px)]"
      >
        <div className="mx-auto max-w-lg">
          {tab === 'journal' && <JournalScreen onSettings={openSettings} />}
          {tab === 'stats' && <StatsScreen onSettings={openSettings} />}
          {tab === 'body' && <BodyScreen onSettings={openSettings} />}
          {tab === 'coach' && <CoachScreen onSettings={openSettings} />}
        </div>
      </main>

      <TabBar active={tab} onChange={setTab} onAdd={() => setAddOpen(true)} />

      <BottomSheet open={addOpen} onClose={() => setAddOpen(false)} title={`Ajouter au ${MEAL_LABELS[meal]}`}>
        <p className="py-10 text-center text-[15px] text-muted">La recherche et l'ajout d'aliments arrivent à la phase 2.</p>
      </BottomSheet>

      {settingsOpen && <SettingsScreen onBack={() => setSettingsOpen(false)} />}
    </div>
  )
}
