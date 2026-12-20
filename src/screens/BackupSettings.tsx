import { useRef, useState } from 'react'
import { ActionSheet } from '../components/ActionSheet'
import { Group, Row } from '../components/Group'
import { Switch } from '../components/Switch'
import { useSettings } from '../db/settings'
import { daysSinceBackup, exportBackup, readBackup, restoreBackup, type BackupSummary } from '../lib/backup'
import { fmt } from '../lib/format'
import { showToast } from '../lib/toast'

/** Réglages : exporter toutes les données dans un fichier, ou les restaurer. */
export function BackupSettings() {
  const { lastBackupAt } = useSettings()
  const [photos, setPhotos] = useState(true)
  const [busy, setBusy] = useState<'export' | 'import' | null>(null)
  const [pending, setPending] = useState<BackupSummary | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const days = daysSinceBackup(lastBackupAt)
  const late = days === undefined || days > 7
  const lastText =
    days === undefined ? 'Jamais' : days === 0 ? 'Aujourd’hui' : days === 1 ? 'Hier' : `Il y a ${days} jours`

  const doExport = async () => {
    setBusy('export')
    try {
      if (await exportBackup(photos)) showToast('Sauvegarde créée')
    } catch (e) {
      showToast(`Export impossible : ${(e as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  const pick = async (f: File) => {
    try {
      setPending(await readBackup(f))
    } catch (e) {
      showToast((e as Error).message, undefined, 6000)
    }
  }

  const doImport = async () => {
    if (!pending) return
    setBusy('import')
    try {
      await restoreBackup(pending)
      showToast('Données restaurées')
    } catch (e) {
      showToast(`Import impossible : ${(e as Error).message}`, undefined, 6000)
    } finally {
      setBusy(null)
      setPending(null)
    }
  }

  const c = pending?.counts
  return (
    <>
      <Group
        title="Sauvegarde"
        footer="Le fichier contient tout ton suivi (sauf ta clé Gemini). Sur iPhone, choisis « Enregistrer dans Fichiers » (iCloud Drive) pour le garder en sécurité, et refais-le chaque semaine."
      >
        <Row label="Dernière sauvegarde">
          <span className={`text-[15px] ${late ? 'text-carbs' : 'text-muted'}`}>{lastText}</span>
        </Row>
        <Row label="Inclure les photos">
          <Switch label="Inclure les photos" checked={photos} onChange={setPhotos} />
        </Row>
        <button onClick={doExport} disabled={!!busy} className="row-press min-h-11 w-full px-4 text-left text-[17px] text-accent disabled:opacity-50">
          {busy === 'export' ? 'Préparation du fichier…' : 'Exporter mes données'}
        </button>
        <button onClick={() => input.current?.click()} disabled={!!busy} className="row-press min-h-11 w-full px-4 text-left text-[17px] text-accent disabled:opacity-50">
          {busy === 'import' ? 'Restauration…' : 'Importer une sauvegarde'}
        </button>
      </Group>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) pick(f)
        }}
      />
      <ActionSheet
        open={!!pending}
        title={
          c
            ? `Sauvegarde du ${pending!.exportedAt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} : ${fmt(c.entries)} aliments notés, ${fmt(c.foods)} dans Mes aliments, ${fmt(c.weights)} pesées${pending!.includesPhotos ? `, ${fmt(c.photos)} photos` : ' (sans photos : les tiennes sont gardées)'}. Tes données actuelles seront remplacées.`
            : undefined
        }
        actions={[{ label: 'Remplacer mes données', destructive: true, onSelect: doImport }]}
        onClose={() => setPending(null)}
      />
    </>
  )
}
