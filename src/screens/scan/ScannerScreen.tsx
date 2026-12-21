import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser'
import { BarcodeFormat, DecodeHintType } from '@zxing/library'
import { useEffect, useRef, useState } from 'react'
import { IconBarcode, IconClose, IconLabel } from '../../components/icons'
import { findByBarcode, saveFood } from '../../db/foods'
import { isValidGtin } from '../../lib/barcode'
import { draftFromFood, type FoodDraft } from '../../lib/foodDraft'
import { fetchOpenFoodFacts, OffError } from '../../lib/openFoodFacts'

type State =
  | { step: 'scan' }
  | { step: 'search'; code: string }
  | { step: 'unknown'; code: string; name?: string; brand?: string }
  | { step: 'error'; code: string; message: string }

interface Props {
  onClose: () => void
  /** Produit trouvé (Mes aliments ou Open Food Facts) : ouvrir la fiche aliment. */
  onFound: (d: FoodDraft) => void
  /** Produit inconnu : le créer à la main, le code-barres lui sera rattaché. */
  onCreate: (code: string, name?: string, brand?: string) => void
  /** Produit inconnu : lire son étiquette avec l'IA. */
  onLabel: (code: string) => void
  /** Code déjà lu sur une photo (bouton photo universel) : recherche directe, sans caméra. */
  initialCode?: string
}

/** Formats des produits alimentaires uniquement : lecture plus rapide et moins d'erreurs. */
const hints = new Map<DecodeHintType, unknown>([
  [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]],
])

/**
 * Scanner de code-barres plein écran (caméra arrière en direct).
 * Ordre de recherche : Mes aliments → Open Food Facts → « Produit inconnu ».
 */
export function ScannerScreen({ onClose, onFound, onCreate, onLabel, initialCode }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const controls = useRef<IScannerControls | null>(null)
  const [state, setState] = useState<State>(initialCode ? { step: 'search', code: initialCode } : { step: 'scan' })
  const [camError, setCamError] = useState<string | null>(null)
  const [manual, setManual] = useState(false)
  const [typed, setTyped] = useState('')

  const stopCamera = () => {
    controls.current?.stop()
    controls.current = null
  }

  // Démarre la caméra tant qu'on est à l'étape « scan ».
  useEffect(() => {
    if (state.step !== 'scan' || manual) return
    let cancelled = false
    const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 })
    reader
      .decodeFromConstraints(
        { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } },
        videoRef.current!,
        (result) => {
          if (!result || cancelled) return
          const code = result.getText()
          if (!isValidGtin(code)) return // lecture douteuse : on continue de viser
          cancelled = true
          stopCamera()
          void lookup(code)
        },
      )
      .then((c) => {
        if (cancelled) c.stop()
        else controls.current = c
      })
      .catch((e: unknown) => {
        const name = e instanceof Error ? e.name : ''
        setCamError(
          name === 'NotAllowedError'
            ? "L'accès à la caméra est refusé. Autorise-le dans Réglages iOS › Safari › Caméra, ou saisis le code à la main."
            : name === 'NotFoundError' || name === 'OverconstrainedError'
              ? 'Aucune caméra disponible. Saisis le code à la main.'
              : 'Impossible de démarrer la caméra. Saisis le code à la main.',
        )
      })
    return () => {
      cancelled = true
      stopCamera()
    }
  }, [state.step, manual])

  const lookup = async (code: string) => {
    setState({ step: 'search', code })
    // 1. Déjà scanné ou créé ?
    const mine = await findByBarcode(code)
    if (mine) return onFound(draftFromFood(mine))
    // 2. Open Food Facts (copié dans Mes aliments pour ne plus jamais le redemander).
    try {
      const r = await fetchOpenFoodFacts(code)
      if (r.kind === 'found') return onFound(draftFromFood(await saveFood(r.food)))
      setState({ step: 'unknown', code, ...(r.kind === 'noNutrition' ? { name: r.name, brand: r.brand } : {}) })
    } catch (e) {
      setState({ step: 'error', code, message: e instanceof OffError ? e.message : 'Erreur inattendue. Réessaie.' })
    }
  }

  useEffect(() => { if (initialCode) void lookup(initialCode) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const submitTyped = () => {
    const code = typed.replace(/\D/g, '')
    if (!isValidGtin(code)) return
    void lookup(code)
  }
  const typedCode = typed.replace(/\D/g, '')
  const typedInvalid = typedCode.length >= 8 && !isValidGtin(typedCode)

  const rescan = () => {
    setTyped('')
    setManual(false)
    setCamError(null)
    setState({ step: 'scan' })
  }

  const showCamera = state.step === 'scan' && !manual && !camError

  return (
    <div className="app-frame animate-fade-in z-[55] flex flex-col bg-black">
      {/* Vidéo en direct */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ${showCamera ? 'opacity-100' : 'opacity-0'}`}
      />

      {/* Cadre de visée : tout est assombri sauf le rectangle central */}
      {showCamera && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <div className="relative h-[150px] w-[280px] rounded-2xl shadow-[0_0_0_100vmax_rgba(0,0,0,0.55)]">
            {['top-0 left-0 border-t-4 border-l-4 rounded-tl-2xl', 'top-0 right-0 border-t-4 border-r-4 rounded-tr-2xl',
              'bottom-0 left-0 border-b-4 border-l-4 rounded-bl-2xl', 'bottom-0 right-0 border-b-4 border-r-4 rounded-br-2xl'].map((c) => (
              <span key={c} className={`absolute size-8 border-white ${c}`} />
            ))}
            <span className="absolute inset-x-6 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-accent/80 shadow-[0_0_12px_#FF5A36]" />
          </div>
          <p className="mt-6 text-[17px] font-semibold text-white">Vise un code-barres</p>
          <p className="mt-1 text-[14px] text-white/70">EAN-13, EAN-8 ou UPC</p>
        </div>
      )}

      {/* Barre du haut */}
      <div className="pt-header relative z-10 flex items-center justify-between px-3">
        <button onClick={onClose} aria-label="Fermer" className="pressable grid size-11 place-items-center rounded-full bg-black/50 text-white">
          <IconClose width={22} height={22} strokeWidth={2.4} />
        </button>
        <span className="text-[17px] font-semibold text-white">Scanner</span>
        <div className="size-11" />
      </div>

      {/* Panneau du bas : saisie manuelle, recherche, résultat */}
      <div className="relative z-10 mt-auto px-4 pb-[calc(env(safe-area-inset-bottom)+16px)]">
        {state.step === 'scan' && (
          <div className="rounded-2xl bg-card2/95 p-4">
            {camError && <p className="mb-3 text-[15px] leading-snug text-white/90">{camError}</p>}
            {manual || camError ? (
              <>
                <div className="flex h-12 items-center gap-2 rounded-xl bg-white/8 px-3">
                  <IconBarcode width={20} height={20} className="shrink-0 text-muted" />
                  <input
                    autoFocus
                    value={typed}
                    onChange={(e) => setTyped(e.target.value.replace(/[^\d ]/g, ''))}
                    onKeyDown={(e) => e.key === 'Enter' && submitTyped()}
                    inputMode="numeric"
                    enterKeyHint="search"
                    placeholder="Chiffres sous le code-barres"
                    className="tabular min-w-0 flex-1 bg-transparent tracking-wider outline-none placeholder:tracking-normal placeholder:text-muted"
                  />
                </div>
                {typedInvalid && <p className="mt-2 text-[13px] text-fat">Ce code n'est pas valide : vérifie les chiffres.</p>}
                <button
                  onClick={submitTyped}
                  disabled={!isValidGtin(typedCode)}
                  className="pressable mt-3 min-h-12 w-full rounded-xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40"
                >
                  Rechercher
                </button>
                {!camError && (
                  <button onClick={() => setManual(false)} className="pressable mt-1 min-h-11 w-full text-[15px] text-accent">
                    Revenir à la caméra
                  </button>
                )}
              </>
            ) : (
              <button onClick={() => { stopCamera(); setManual(true) }} className="pressable min-h-11 w-full text-[16px] font-semibold text-accent">
                Saisir le code à la main
              </button>
            )}
          </div>
        )}

        {state.step === 'search' && (
          <div className="flex items-center gap-3 rounded-2xl bg-card2 p-4">
            <span className="size-5 animate-spin rounded-full border-2 border-white/25 border-t-white" />
            <div>
              <p className="text-[16px] font-semibold">Recherche du produit…</p>
              <p className="tabular text-[13px] text-muted">{state.code}</p>
            </div>
          </div>
        )}

        {state.step === 'unknown' && (
          <div className="rounded-2xl bg-card2 p-4">
            <p className="text-[17px] font-semibold">{state.name ? 'Valeurs nutritionnelles absentes' : 'Produit inconnu'}</p>
            <p className="mt-1 text-[15px] leading-snug text-muted">
              {state.name ? `« ${state.name} » est connu d'Open Food Facts mais sans valeurs nutritionnelles.` : "Ce code n'est ni dans tes aliments ni dans Open Food Facts."}{' '}
              Le code <span className="tabular text-white">{state.code}</span> sera rattaché à l'aliment que tu crées.
            </p>
            <button
              onClick={() => onLabel(state.code)}
              className="pressable mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent text-[16px] font-semibold text-white"
            >
              <IconLabel width={20} height={20} /> Scanner l'étiquette
            </button>
            <button
              onClick={() => onCreate(state.code, state.name, state.brand)}
              className="pressable mt-2 min-h-12 w-full rounded-xl bg-white/8 text-[16px] font-semibold text-white"
            >
              Saisir les valeurs à la main
            </button>
            <button onClick={rescan} className="pressable mt-1 min-h-11 w-full text-[15px] text-accent">Scanner un autre produit</button>
          </div>
        )}

        {state.step === 'error' && (
          <div className="rounded-2xl bg-card2 p-4">
            <p className="text-[17px] font-semibold">Recherche impossible</p>
            <p className="mt-1 text-[15px] leading-snug text-muted">{state.message}</p>
            <button onClick={() => lookup(state.code)} className="pressable mt-4 min-h-12 w-full rounded-xl bg-accent text-[16px] font-semibold text-white">
              Réessayer
            </button>
            <button onClick={() => onCreate(state.code)} className="pressable mt-2 min-h-12 w-full rounded-xl bg-white/8 text-[16px] font-semibold">
              Saisir les valeurs à la main
            </button>
            <button onClick={rescan} className="pressable mt-1 min-h-11 w-full text-[15px] text-accent">Scanner un autre produit</button>
          </div>
        )}
      </div>
    </div>
  )
}
