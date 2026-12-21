import { useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { useSettings } from '../../db/settings'
import { applyHealth, parseHealth, undoHealth } from '../../lib/health'
import { showToast } from '../../lib/toast'

/** Ligne « Importer depuis Santé » de la carte Journée. */
export function HealthImportRow() {
  const { healthImportedAt } = useSettings()
  const [sheet, setSheet] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  const importText = async (t: string): Promise<boolean> => {
    const days = parseHealth(t)
    if (!days.length) return false
    const before = await applyHealth(days)
    const parts = [days.some((d) => d.steps !== undefined) && 'pas', days.some((d) => d.sleepHours !== undefined) && 'sommeil'].filter(Boolean).join(' et ')
    showToast(`${days.length} jour${days.length > 1 ? 's' : ''} importé${days.length > 1 ? 's' : ''} (${parts})`, { label: 'Annuler', run: () => undoHealth(before) })
    return true
  }

  /** Lit le presse-papiers (iOS affiche la bulle « Coller ») ; sinon, champ à coller à la main. */
  const tap = async () => {
    try {
      const t = await navigator.clipboard.readText()
      if (await importText(t)) return
      setError("Le presse-papiers ne contient pas les données de Santé : lance d'abord le Raccourci « Santé → Suivi Sèche ».")
    } catch {
      setError(null)
    }
    setText('')
    setSheet(true)
  }

  const ago = healthImportedAt ? Math.round((Date.now() - healthImportedAt) / 3600000) : undefined
  const when = ago === undefined ? 'Pas et sommeil des 7 derniers jours' : ago < 1 ? "Dernier import : à l'instant" : ago < 24 ? `Dernier import : il y a ${ago} h` : `Dernier import : il y a ${Math.round(ago / 24)} j`

  return (
    <>
      <button onClick={tap} className="row-press flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#FF2D55] text-[16px] text-white">♥</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] text-accent">Importer depuis Santé</span>
          <span className="block text-[12px] text-muted">{when}</span>
        </span>
      </button>

      <BottomSheet open={sheet} onClose={() => setSheet(false)} title="Importer depuis Santé">
        <div className="pt-1 pb-2">
          {error && <p className="mb-3 rounded-xl bg-carbs/15 p-3 text-[14px] leading-snug">{error}</p>}
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            placeholder="Colle ici le texte copié par le Raccourci"
            className="w-full resize-none rounded-xl bg-white/6 p-3 font-mono text-[14px] leading-snug outline-none placeholder:font-sans placeholder:text-muted"
          />
          <button
            onClick={async () => { if (await importText(text)) setSheet(false); else setError('Rien de reconnu dans ce texte.') }}
            disabled={!text.trim()}
            className="pressable mt-2 min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40"
          >
            Importer
          </button>
          <details className="mt-4 rounded-xl bg-card p-3 text-[14px] leading-snug">
            <summary className="min-h-8 font-semibold">Créer le Raccourci (une seule fois)</summary>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted">
              <li>App Raccourcis → + → nomme-le « Santé → Suivi Sèche ».</li>
              <li>« Rechercher des échantillons de santé » : Type <b>Nombre de pas</b>, Date de début <b>au cours des 7 derniers jours</b>, Regrouper par <b>Jour</b>.</li>
              <li>« Répéter avec chaque élément » → « Texte » : <code>P|</code>[Date de début, format personnalisé <code>yyyy-MM-dd</code>]<code>|</code>[Valeur].</li>
              <li>Même chose avec Type <b>Sommeil</b>, sans regroupement, texte : <code>S|</code>[Date de début <code>yyyy-MM-dd HH:mm</code>]<code>|</code>[Date de fin <code>yyyy-MM-dd HH:mm</code>]<code>|</code>[Valeur].</li>
              <li>« Combiner le texte » (retour à la ligne) pour chaque boucle, puis « Copier dans le presse-papiers ».</li>
            </ol>
            <p className="mt-2 text-muted">Ensuite : lance le Raccourci, ouvre l'app, touche « Importer depuis Santé ».</p>
          </details>
        </div>
      </BottomSheet>
    </>
  )
}
