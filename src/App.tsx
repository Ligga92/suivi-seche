import { useState } from 'react'
import { TabBar, type Tab } from './components/TabBar'
import { Toast } from './components/Toast'
import type { MealSlot } from './db/types'
import { todayKey } from './lib/date'
import { mealForHour } from './lib/meals'
import { AddSheet } from './screens/add/AddSheet'
import { FoodSheet, type FoodTarget } from './screens/add/FoodSheet'
import { QuickAddSheet } from './screens/add/QuickAddSheet'
import { JournalScreen } from './screens/journal/JournalScreen'
import { BodyScreen, CoachScreen, StatsScreen } from './screens/Placeholders'
import { SettingsScreen } from './screens/SettingsScreen'

const autoMeal = () => {
  const now = new Date()
  return mealForHour(now.getHours() + now.getMinutes() / 60)
}

export default function App() {
  const [tab, setTab] = useState<Tab>('journal')
  const [date, setDate] = useState(todayKey)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Panneaux d'ajout : le moment de repas est partagé entre « Ajouter » et « Ajout rapide ».
  const [meal, setMeal] = useState<MealSlot>(autoMeal)
  const [addOpen, setAddOpen] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)
  const [food, setFood] = useState<FoodTarget | null>(null)

  const openSettings = () => setSettingsOpen(true)
  const openAdd = (m: MealSlot) => {
    setMeal(m)
    setAddOpen(true)
  }

  return (
    <div className="app-frame overflow-hidden bg-bg">
      {/* Contenu de l'onglet : seule cette zone défile. La marge du bas laisse la place à la barre d'onglets. */}
      <main
        key={tab}
        className="no-scrollbar animate-fade-in h-full overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom)+90px)]"
      >
        <div className="mx-auto max-w-lg">
          {tab === 'journal' && <JournalScreen date={date} onDateChange={setDate} onAdd={openAdd} onSettings={openSettings} />}
          {tab === 'stats' && <StatsScreen onSettings={openSettings} />}
          {tab === 'body' && <BodyScreen onSettings={openSettings} />}
          {tab === 'coach' && <CoachScreen onSettings={openSettings} />}
        </div>
      </main>

      {/* Fond flouté derrière la barre d'état (heure, batterie) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[35] h-[env(safe-area-inset-top)] bg-bg/80 backdrop-blur-xl" />

      <TabBar active={tab} onChange={setTab} onAdd={() => openAdd(autoMeal())} />

      <AddSheet
        open={addOpen}
        date={date}
        meal={meal}
        onOpenFood={(draft) => setFood({ kind: 'add', draft, date, meal })}
        onMealChange={setMeal}
        onClose={() => setAddOpen(false)}
        onQuickAdd={() => {
          setAddOpen(false)
          setQuickOpen(true)
        }}
      />
      <QuickAddSheet
        open={quickOpen}
        date={date}
        meal={meal}
        onClose={() => setQuickOpen(false)}
        onAdded={() => setTab('journal')} // on montre le résultat dans le journal
      />

      <FoodSheet
        target={food}
        onClose={() => setFood(null)}
        onSaved={() => {
          // Après un ajout, on referme tout et on montre le journal.
          setAddOpen(false)
          setTab('journal')
        }}
      />

      {settingsOpen && <SettingsScreen onBack={() => setSettingsOpen(false)} />}
      <Toast />
    </div>
  )
}
