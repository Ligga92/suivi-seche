import { lazy, Suspense, useState } from 'react'
import { TabBar, type Tab } from './components/TabBar'
import { Toast } from './components/Toast'
import type { MealSlot } from './db/types'
import { todayKey } from './lib/date'
import { mealForHour } from './lib/meals'
import { AddSheet } from './screens/add/AddSheet'
import { FoodSheet, type FoodTarget } from './screens/add/FoodSheet'
import { QuickAddSheet, type NewProduct } from './screens/add/QuickAddSheet'
import { JournalScreen } from './screens/journal/JournalScreen'
import { BodyScreen, CoachScreen, StatsScreen } from './screens/Placeholders'
import { SettingsScreen } from './screens/SettingsScreen'
import { AiMealSheet, type AiMode } from './screens/ai/AiMealSheet'
import { LabelSheet } from './screens/ai/LabelSheet'

// Le scanner (et sa bibliothèque de lecture, ~500 Ko) n'est chargé qu'à la première ouverture.
const ScannerScreen = lazy(() => import('./screens/scan/ScannerScreen').then((m) => ({ default: m.ScannerScreen })))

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
  const [scanOpen, setScanOpen] = useState(false)
  // Produit scanné inconnu, à créer via l'ajout rapide.
  const [newProduct, setNewProduct] = useState<NewProduct | null>(null)
  // IA : lecture d'étiquette (avec code-barres éventuel) et repas en photo / texte.
  const [label, setLabel] = useState<{ open: boolean; barcode?: string }>({ open: false })
  const [ai, setAi] = useState<{ open: boolean; mode: AiMode }>({ open: false, mode: 'photo' })

  const openSettings = () => setSettingsOpen(true)
  const openAdd = (m: MealSlot) => {
    setMeal(m)
    setAddOpen(true)
  }

  return (
    <div data-app-frame className="app-frame overflow-hidden bg-bg">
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
          setNewProduct(null)
          setQuickOpen(true)
        }}
        onScan={() => setScanOpen(true)}
        onAiPhoto={() => setAi({ open: true, mode: 'photo' })}
        onLabel={() => setLabel({ open: true })}
      />
      <QuickAddSheet
        open={quickOpen}
        date={date}
        meal={meal}
        product={newProduct}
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

      <LabelSheet
        open={label.open}
        barcode={label.barcode}
        onClose={() => setLabel({ open: false })}
        onSaved={(draft) => setFood({ kind: 'add', draft, date, meal })}
        onSettings={openSettings}
      />
      <AiMealSheet
        open={ai.open}
        initialMode={ai.mode}
        date={date}
        meal={meal}
        onMealChange={setMeal}
        onClose={() => setAi((a) => ({ ...a, open: false }))}
        onAdded={() => {
          setAddOpen(false)
          setTab('journal')
        }}
        onSettings={openSettings}
      />

      {scanOpen && (
        <Suspense fallback={<div className="app-frame z-[55] bg-black" />}>
        <ScannerScreen
          onClose={() => setScanOpen(false)}
          onFound={(draft) => {
            setScanOpen(false)
            setFood({ kind: 'add', draft, date, meal })
          }}
          onCreate={(barcode, name, brand) => {
            setScanOpen(false)
            setAddOpen(false)
            setNewProduct({ barcode, name, brand })
            setQuickOpen(true)
          }}
          onLabel={(barcode) => {
            setScanOpen(false)
            setLabel({ open: true, barcode })
          }}
        />
        </Suspense>
      )}

      {settingsOpen && <SettingsScreen onBack={() => setSettingsOpen(false)} />}
      <Toast />
    </div>
  )
}
