import { useEffect, useState } from 'react'
import { Group, NumberRow, Row, Segmented } from '../components/Group'
import { BackupSettings } from './BackupSettings'
import { AiSettings } from './AiSettings'
import { IconChevronLeft } from '../components/icons'
import { DEFAULT_GOALS, DEFAULT_SETTINGS, updateGoals, updateProfile, useSettings } from '../db/settings'
import { db } from '../db/db'

async function reenableRoutines() {
  const s = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
  await db.settings.put({ ...s, routinesOff: [] })
}
import { carbsGoal } from '../lib/nutrition'
import { fmt } from '../lib/format'
import { measureViewport } from '../lib/viewport'

/** Réglages : objectifs nutritionnels et profil. Tout est enregistré automatiquement. */
export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const { goals, profile, routinesOff } = useSettings()
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [vp] = useState(measureViewport)

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted)
  }, [])

  const carbsRest = carbsGoal(goals.kcalRest, goals.protein, goals.fat)
  const carbsTraining = carbsGoal(goals.kcalTraining, goals.protein, goals.fat)

  return (
    <div className="animate-push-in app-frame z-[58] flex flex-col bg-bg">
      {/* Barre de navigation */}
      <div className="pt-header border-b border-sep/60 bg-bg">
        <div className="relative flex h-11 items-center justify-center">
          <button onClick={onBack} className="pressable absolute left-1 flex h-11 items-center pr-3 text-[17px] text-accent">
            <IconChevronLeft width={26} height={26} strokeWidth={2.4} />
            Retour
          </button>
          <span className="text-[17px] font-semibold">Réglages</span>
        </div>
      </div>

      <div className="no-scrollbar flex-1 overflow-y-auto px-4 pt-6 pb-[calc(env(safe-area-inset-bottom)+24px)]">
        <div className="mx-auto max-w-lg">
          <Group title="Calories">
            <NumberRow label="Jour de repos" value={goals.kcalRest} unit="kcal" min={1200} max={6000} dot="var(--color-kcal)" onCommit={(v) => updateGoals({ kcalRest: v })} />
            <NumberRow label="Jour de séance" value={goals.kcalTraining} unit="kcal" min={1200} max={6000} dot="var(--color-kcal)" onCommit={(v) => updateGoals({ kcalTraining: v })} />
          </Group>

          <Group
            title="Macros"
            footer="Les glucides sont calculés automatiquement : ce qu'il reste des calories une fois les protéines (4 kcal/g) et les lipides (9 kcal/g) comptés."
          >
            <NumberRow label="Protéines" value={goals.protein} unit="g" max={500} dot="var(--color-protein)" onCommit={(v) => updateGoals({ protein: v })} />
            <NumberRow label="Lipides" value={goals.fat} unit="g" max={300} dot="var(--color-fat)" onCommit={(v) => updateGoals({ fat: v })} />
            <Row label="Glucides" dot="var(--color-carbs)">
              <span className="tabular text-right text-[15px] text-muted">
                <span className="font-semibold text-white">{fmt(carbsRest)} g</span> repos ·{' '}
                <span className="font-semibold text-white">{fmt(carbsTraining)} g</span> séance
              </span>
            </Row>
            <NumberRow label="Fibres" value={goals.fiber} unit="g" max={150} dot="var(--color-fiber)" onCommit={(v) => updateGoals({ fiber: v })} />
          </Group>

          <Group title="Activité et hydratation">
            <NumberRow label="Eau" value={goals.waterMl / 1000} unit="L" decimals={2} min={0.5} max={10} dot="var(--color-water)" onCommit={(v) => updateGoals({ waterMl: Math.round(v * 1000) })} />
            <NumberRow label="Pas" value={goals.steps} unit="pas" max={100000} onCommit={(v) => updateGoals({ steps: v })} />
          </Group>

          <Group title="Poids">
            <NumberRow label="Poids visé" value={goals.targetWeightKg} unit="kg" decimals={1} min={30} max={300} onCommit={(v) => updateGoals({ targetWeightKg: v })} />
          </Group>

          <Group title="Profil" footer="Utilisé par le coach pour adapter ses conseils.">
            <NumberRow label="Taille" value={profile.heightCm} unit="cm" min={100} max={250} onCommit={(v) => updateProfile({ heightCm: v })} />
            <NumberRow label="Âge" value={profile.age} unit="ans" min={10} max={120} onCommit={(v) => updateProfile({ age: v })} />
            <Row label="Sexe">
              <Segmented
                value={profile.sex}
                options={[{ value: 'homme', label: 'Homme' }, { value: 'femme', label: 'Femme' }]}
                onChange={(sex) => updateProfile({ sex })}
              />
            </Row>
          </Group>

          <AiSettings />

          <BackupSettings />

          {!!routinesOff?.length && (
            <Group title="Repas habituels" footer="Les repas habituels désactivés ne te sont plus proposés dans le Journal.">
              <button onClick={() => reenableRoutines()} className="row-press min-h-11 w-full px-4 text-left text-[17px] text-accent">
                Réactiver {routinesOff.length} repas habituel{routinesOff.length > 1 ? 's' : ''}
              </button>
            </Group>
          )}

          <Group>
            <button
              onClick={() => confirm('Remettre les objectifs par défaut ?') && updateGoals(DEFAULT_GOALS)}
              className="row-press min-h-11 w-full px-4 text-left text-[17px] text-fat"
            >
              Réinitialiser les objectifs
            </button>
          </Group>

          <Group
            title="Données"
            footer="Tes données restent uniquement sur ce téléphone. Le stockage persistant empêche Safari de les effacer en cas de manque de place (accordé quand l'app est installée sur l'écran d'accueil)."
          >
            <Row label="Stockage persistant">
              <span className={`text-[15px] ${persisted ? 'text-kcal' : 'text-muted'}`}>
                {persisted === null ? '…' : persisted ? 'Activé' : 'Non accordé'}
              </span>
            </Row>
            {vp && (
              <Row label="Écran">
                <span className="tabular text-right text-[13px] leading-snug text-muted">
                  hauteur {vp.innerHeight} · 100dvh {vp.dvh} · bords {vp.insetTop} / {vp.insetBottom}
                  {vp.standalone ? ' · app' : ' · navigateur'}
                  <br />
                  html {vp.html} · body {vp.body} · #root {vp.root} · cadre {vp.frame}
                </span>
              </Row>
            )}
          </Group>

          <p className="text-center text-[13px] leading-relaxed text-muted">
            Suivi Sèche · v{__APP_VERSION__}
            <br />
            Valeurs nutritionnelles : table Ciqual 2025, Anses (Licence Ouverte).
          </p>
        </div>
      </div>
    </div>
  )
}
