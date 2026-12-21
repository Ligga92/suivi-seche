import { useEffect, useMemo, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { detectPhoto, KIND_EMOJI, KIND_LABEL, type Detected, type PhotoKind } from '../../lib/photoKind'
import { useAiRun } from '../ai/AiParts'

const KINDS: PhotoKind[] = ['plate', 'label', 'barcode', 'menu', 'stock']
const KIND_SUB: Record<PhotoKind, string> = {
  plate: "L'IA estime les aliments et les quantités",
  label: 'Lecture du tableau nutritionnel',
  barcode: 'Recherche du produit',
  menu: 'Tes 3 meilleurs choix',
  stock: 'Inventaire pour « Que manger ? »',
}

/**
 * Bouton photo universel : reconnaît la photo puis lance le bon parcours.
 * `choose` : afficher directement le choix (correction après coup, ou reconnaissance impossible).
 */
export function PhotoRouter({ file, choose, onRoute, onClose }: {
  file: File | null
  choose: boolean
  onRoute: (d: Detected) => void
  onClose: () => void
}) {
  const [failed, setFailed] = useState(false)
  const ai = useAiRun()
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : undefined), [file])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  useEffect(() => {
    if (!file || choose) return
    setFailed(false)
    void (async () => {
      const r = await ai.run((opts) => detectPhoto(file, opts))
      if (!r) return
      if (r.ok) onRoute(r.value)
      else setFailed(true)
    })()
  }, [file, choose]) // eslint-disable-line react-hooks/exhaustive-deps

  const picking = choose || failed
  return (
    <BottomSheet open={!!file} onClose={() => { ai.cancel(); onClose() }} title={picking ? "C'est quoi ?" : 'Photo'}>
      <div className="pt-1 pb-2">
        {preview && <img src={preview} alt="" className="mx-auto mb-3 h-36 rounded-xl object-cover" />}
        {!picking ? (
          <div className="py-4 text-center">
            <div className="mx-auto size-8 animate-spin rounded-full border-[3px] border-white/15 border-t-accent" />
            <p className="mt-3 text-[16px] font-semibold">Je regarde ta photo…</p>
            {ai.status && <p className="mt-1 text-[13px] text-muted">{ai.status}</p>}
            <button onClick={() => { ai.cancel(); setFailed(true) }} className="pressable mt-3 min-h-10 text-[15px] text-accent">Choisir moi-même</button>
          </div>
        ) : (
          <>
            {failed && <p className="mb-3 text-[14px] leading-snug text-muted">Je n'ai pas pu reconnaître la photo (pas de réseau ou pas de clé IA ?). Dis-moi ce que c'est :</p>}
            <div className="overflow-hidden rounded-xl bg-card2">
              {KINDS.map((k, i) => (
                <button key={k} onClick={() => onRoute({ kind: k })} className={`row-press flex min-h-14 w-full items-center gap-3 px-4 text-left ${i < KINDS.length - 1 ? 'border-b border-sep' : ''}`}>
                  <span className="w-7 text-center text-[22px]">{KIND_EMOJI[k]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] font-medium">{KIND_LABEL[k]}</span>
                    <span className="block text-[12px] text-muted">{KIND_SUB[k]}</span>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  )
}

/** Gros bouton appareil photo (Journal et « + »). */
export const PhotoBigButton = ({ onClick, compact }: { onClick: () => void; compact?: boolean }) => (
  <button onClick={onClick} className={`pressable flex w-full items-center gap-3 rounded-2xl bg-accent px-4 text-left text-white ${compact ? 'min-h-[58px]' : 'min-h-[64px]'}`}>
    <span className="text-[24px]">📷</span>
    <span className="text-[16px] leading-tight font-semibold">
      Photo
      <span className="block text-[12px] font-normal text-white/80">Assiette, étiquette, code-barres, carte, frigo</span>
    </span>
  </button>
)
