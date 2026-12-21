import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { TabBar, type Tab } from './components/TabBar'
import { Toast } from './components/Toast'
import { db } from './db/db'
import { itemsFromEntries } from './db/meals'
import type { MealSlot, Recipe, SavedMeal } from './db/types'
import { draftFromRecipe } from './lib/foodDraft'
import { todayKey } from './lib/date'
import { mealForHour } from './lib/meals'
import { AddSheet } from './screens/add/AddSheet'
import { FoodSheet, type FoodTarget } from './screens/add/FoodSheet'
import { QuickAddSheet, type NewProduct } from './screens/add/QuickAddSheet'
import { JournalScreen } from './screens/journal/JournalScreen'
import { CoachScreen } from './screens/coach/CoachScreen'
import { backupReminderDue } from './lib/backup'
import { showToast } from './lib/toast'
import { SettingsScreen } from './screens/SettingsScreen'
import { AiMealSheet, type AiMode } from './screens/ai/AiMealSheet'
import { LabelSheet } from './screens/ai/LabelSheet'
import { MealEditorSheet, type MealDraft } from './screens/meals/MealEditorSheet'
import { MealSheet } from './screens/meals/MealSheet'
import { RecipeEditorSheet } from './screens/meals/RecipeEditorSheet'
import { WhatToEatSheet } from './screens/ideas/WhatToEatSheet'
import { RestaurantSheet } from './screens/resto/RestaurantSheet'
import { PlanningSheet } from './screens/plan/PlanningSheet'
import { AlcoholSheet } from './screens/alcohol/AlcoholSheet'
import { PhotoRouter } from './screens/photo/PhotoRouter'
import { KIND_LABEL, type Detected } from './lib/photoKind'

// Le scanner (et sa bibliothèque de lecture, ~500 Ko) n'est chargé qu'à la première ouverture.
// Tendances et Corps (avec la bibliothèque de graphiques) : chargés à la première ouverture de l'onglet.
const StatsScreen = lazy(() => import('./screens/stats/StatsScreen').then((m) => ({ default: m.StatsScreen })))
const BodyScreen = lazy(() => import('./screens/body/BodyScreen').then((m) => ({ default: m.BodyScreen })))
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
  const [label, setLabel] = useState<{ open: boolean; barcode?: string; photo?: File }>({ open: false })
  const [ai, setAi] = useState<{ open: boolean; mode: AiMode; photo?: File }>({ open: false, mode: 'photo' })
  const [ideas, setIdeas] = useState<{ open: boolean; photos?: File[] }>({ open: false })
  const [resto, setResto] = useState<{ open: boolean; photos?: File[] }>({ open: false })
  const [scanCode, setScanCode] = useState<string | undefined>()
  // Bouton photo universel : photo en cours de reconnaissance (ou à classer à la main).
  const [photo, setPhoto] = useState<{ file: File | null; choose: boolean }>({ file: null, choose: false })
  const photoInput = useRef<HTMLInputElement>(null)
  const lastPhoto = useRef<File | null>(null)
  const [planOpen, setPlanOpen] = useState(false)
  const [alcoholOpen, setAlcoholOpen] = useState(false)

  // Repas enregistrés et recettes.
  const [mealSheet, setMealSheet] = useState<SavedMeal | null>(null)
  const [mealDraft, setMealDraft] = useState<MealDraft | null>(null)
  const [recipeEditor, setRecipeEditor] = useState<{ open: boolean; recipe?: Recipe }>({ open: false })

  const openSettings = () => setSettingsOpen(true)

  // Rappel de sauvegarde au lancement si la dernière date de plus de 7 jours.
  useEffect(() => {
    const t = setTimeout(async () => {
      const due = await backupReminderDue()
      if (due === false) return
      showToast(
        due === 'never' ? 'Pense à sauvegarder tes données' : `Dernière sauvegarde il y a ${due} jours`,
        { label: 'Sauvegarder', run: () => setSettingsOpen(true) },
        8000,
      )
    }, 1500)
    return () => clearTimeout(t)
  }, [])
  /** Après un ajout au journal : on referme tout et on montre le journal. */
  const showJournal = () => {
    setAddOpen(false)
    setTab('journal')
  }
  const editRecipe = async (id: number) => {
    const recipe = await db.recipes.get(id)
    if (recipe) setRecipeEditor({ open: true, recipe })
  }
  const takePhoto = () => photoInput.current?.click()
  /** Photo reconnue (ou classée à la main) : on ferme les autres parcours et on ouvre le bon. */
  const routePhoto = (d: Detected) => {
    const f = photo.file ?? lastPhoto.current
    setPhoto({ file: null, choose: false })
    if (!f) return
    lastPhoto.current = f
    setAi((a) => ({ ...a, open: false })); setLabel({ open: false }); setResto({ open: false }); setIdeas({ open: false }); setScanOpen(false)
    setTimeout(() => {
      if (d.kind === 'plate') setAi({ open: true, mode: 'photo', photo: f })
      else if (d.kind === 'label') setLabel({ open: true, barcode: d.barcode, photo: f })
      else if (d.kind === 'barcode') { setScanCode(d.barcode); setScanOpen(true) }
      else if (d.kind === 'menu') setResto({ open: true, photos: [f] })
      else { setMeal(autoMeal()); setIdeas({ open: true, photos: [f] }) }
      showToast(`Photo : ${KIND_LABEL[d.kind].toLowerCase()}`, {
        label: 'Changer',
        run: () => {
          setAi((a) => ({ ...a, open: false })); setLabel({ open: false }); setResto({ open: false }); setIdeas({ open: false }); setScanOpen(false)
          setPhoto({ file: f, choose: true })
        },
      })
    }, 250)
  }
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
          {tab === 'journal' && <JournalScreen
              date={date}
              onDateChange={setDate}
              onAdd={openAdd}
              onIdeas={() => { setMeal(autoMeal()); setIdeas({ open: true }) }}
              onPhoto={takePhoto}
              onSettings={openSettings}
              onSaveAsMeal={(entries) => setMealDraft({ items: itemsFromEntries(entries) })}
            />}
          <Suspense fallback={null}>
            {tab === 'stats' && <StatsScreen onSettings={openSettings} />}
            {tab === 'body' && <BodyScreen onSettings={openSettings} />}
          </Suspense>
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
        onScan={() => { setScanCode(undefined); setScanOpen(true) }}
        onAiPhoto={() => setAi({ open: true, mode: 'photo' })}
        onLabel={() => setLabel({ open: true })}
        onIdeas={() => setIdeas({ open: true })}
        onPhoto={takePhoto}
        onOpenMeal={setMealSheet}
        onNewMeal={() => setMealDraft({})}
        onNewRecipe={() => setRecipeEditor({ open: true })}
        onResto={() => setResto({ open: true })}
        onPlanning={() => setPlanOpen(true)}
        onAlcohol={() => setAlcoholOpen(true)}
      />
      <QuickAddSheet
        open={quickOpen}
        date={date}
        meal={meal}
        product={newProduct}
        onClose={() => setQuickOpen(false)}
        onAdded={() => setTab('journal')} // on montre le résultat dans le journal
      />

      <FoodSheet target={food} onClose={() => setFood(null)} onSaved={showJournal} onEditRecipe={editRecipe} />

      <MealSheet
        meal={mealSheet}
        date={date}
        slot={meal}
        onClose={() => setMealSheet(null)}
        onAdded={showJournal}
        onEdit={(m) => setMealDraft({ meal: m })}
      />
      <MealEditorSheet draft={mealDraft} onClose={() => setMealDraft(null)} />
      <RecipeEditorSheet
        open={recipeEditor.open}
        recipe={recipeEditor.recipe}
        onClose={() => setRecipeEditor((r) => ({ ...r, open: false }))}
        // Recette enregistrée : on ouvre sa fiche pour l'ajouter tout de suite si on veut.
        onSaved={(r) => setFood({ kind: 'add', draft: draftFromRecipe(r), date, meal })}
        onSettings={openSettings}
      />

      <LabelSheet
        open={label.open}
        barcode={label.barcode}
        onClose={() => setLabel({ open: false })}
        onSaved={(draft) => setFood({ kind: 'add', draft, date, meal })}
        onSettings={openSettings}
        initialPhoto={label.photo}
      />
      <AiMealSheet
        open={ai.open}
        initialMode={ai.mode}
        date={date}
        meal={meal}
        onMealChange={setMeal}
        onClose={() => setAi((a) => ({ ...a, open: false }))}
        onAdded={showJournal}
        onSettings={openSettings}
        initialPhoto={ai.photo}
      />

      <RestaurantSheet
        open={resto.open}
        initialPhotos={resto.photos}
        date={date}
        meal={meal}
        onMealChange={setMeal}
        onClose={() => setResto((r) => ({ ...r, open: false }))}
        onAdded={showJournal}
        onSettings={openSettings}
      />
      <PlanningSheet open={planOpen} onClose={() => setPlanOpen(false)} />
      <AlcoholSheet open={alcoholOpen} date={date} meal={meal} onClose={() => setAlcoholOpen(false)} />

      <WhatToEatSheet
        open={ideas.open}
        initialPhotos={ideas.photos}
        date={date}
        meal={meal}
        onMealChange={setMeal}
        onClose={() => setIdeas((i) => ({ ...i, open: false }))}
        onAdded={showJournal}
        onSettings={openSettings}
      />

      {scanOpen && (
        <Suspense fallback={<div className="app-frame z-[55] bg-black" />}>
        <ScannerScreen
          initialCode={scanCode}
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

      <PhotoRouter file={photo.file} choose={photo.choose} onRoute={routePhoto} onClose={() => setPhoto({ file: null, choose: false })} />
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) { lastPhoto.current = f; setPhoto({ file: f, choose: false }) }
        }}
      />

      {settingsOpen && <SettingsScreen onBack={() => setSettingsOpen(false)} />}
      <Toast />
    </div>
  )
}
