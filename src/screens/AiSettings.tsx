import { useEffect, useState, type ReactNode } from 'react'
import { Group, Row, Segmented } from '../components/Group'
import { setAiPrimary, setApiKey, useSettings } from '../db/settings'
import type { AiProvider } from '../db/types'
import { AiError, cleanApiKey } from '../lib/aiError'
import { CLAUDE_MODEL, testClaudeKey } from '../lib/claude'
import { GEMINI_MODEL, testApiKey } from '../lib/gemini'
import { PROVIDER_NAMES } from '../lib/llm'

/** Réglages IA : IA principale (l'autre sert de secours) et les deux clés API. */
export function AiSettings() {
  const { aiPrimary = 'claude', claudeApiKey, geminiApiKey } = useSettings()
  const other = PROVIDER_NAMES[aiPrimary === 'claude' ? 'gemini' : 'claude']
  return (
    <>
      <Group
        title="Intelligence artificielle"
        footer={`${PROVIDER_NAMES[aiPrimary]} répond en premier. S’il est surchargé, à court de quota ou trop lent, ${other} prend le relais automatiquement (si sa clé est renseignée).`}
      >
        <Row label="IA principale">
          <Segmented
            value={aiPrimary}
            options={[{ value: 'claude', label: 'Claude' }, { value: 'gemini', label: 'Gemini' }]}
            onChange={(v) => setAiPrimary(v as AiProvider)}
          />
        </Row>
      </Group>

      <ApiKeyGroup
        provider="claude"
        saved={claudeApiKey}
        test={testClaudeKey}
        footer={
          <>
            Crée une clé sur{' '}
            <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer" className="text-accent underline">
              platform.claude.com
            </a>{' '}
            puis colle-la ici. Elle reste uniquement sur ce téléphone. Modèle : {CLAUDE_MODEL}.
            <br />
            <br />
            L’API Claude est payante à l’usage (crédit prépayé) : quelques centimes pour des centaines d’analyses avec Haiku.
          </>
        }
      />

      <ApiKeyGroup
        provider="gemini"
        saved={geminiApiKey}
        test={testApiKey}
        footer={
          <>
            Crée une clé gratuite sur{' '}
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-accent underline">
              aistudio.google.com
            </a>{' '}
            puis colle-la ici. Elle reste uniquement sur ce téléphone. Modèle : {GEMINI_MODEL}.
            <br />
            <br />
            Avec l'offre gratuite, Google peut utiliser les photos et textes envoyés pour améliorer ses produits : n'envoie rien de
            personnel.
          </>
        }
      />
    </>
  )
}

type TestState = { status: 'idle' } | { status: 'testing' } | { status: 'ok' } | { status: 'error'; message: string }

/** Une clé API : champ masqué, « Afficher », « Tester ». */
function ApiKeyGroup({ provider, saved, test: testKey, footer }: {
  provider: AiProvider
  saved?: string
  test: (key: string) => Promise<void>
  footer: ReactNode
}) {
  const name = PROVIDER_NAMES[provider]
  const [key, setKey] = useState(saved ?? '')
  const [visible, setVisible] = useState(false)
  const [test, setTest] = useState<TestState>({ status: 'idle' })
  const [junkRemoved, setJunkRemoved] = useState(false)

  useEffect(() => setKey(saved ?? ''), [saved])

  // Caractères retirés au collage (invisibles, espaces…) : on le signale.
  const cleaned = cleanApiKey(key)
  const hadJunk = key.length > 0 && cleaned !== key

  const save = async () => {
    if (cleaned !== (saved ?? '')) {
      await setApiKey(provider, cleaned)
      setTest({ status: 'idle' })
    }
    if (hadJunk) {
      setKey(cleaned)
      setJunkRemoved(true)
    }
  }

  const runTest = async () => {
    await save()
    setTest({ status: 'testing' })
    try {
      await testKey(cleaned)
      setTest({ status: 'ok' })
    } catch (e) {
      setTest({ status: 'error', message: e instanceof AiError ? e.message + (e.detail ? ` (Détail : ${e.detail})` : '') : 'Test impossible.' })
    }
  }

  return (
    <Group title={`Clé API ${name}`} footer={footer}>
      <div className="flex min-h-11 items-center gap-2 px-4 py-1.5">
        <input
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onBlur={save}
          type={visible ? 'text' : 'password'}
          placeholder={`Clé API ${name}`}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent font-mono text-[15px] outline-none placeholder:font-sans placeholder:text-muted"
        />
        {key && (
          <button onClick={() => setVisible(!visible)} className="pressable min-h-9 px-1 text-[15px] text-accent">
            {visible ? 'Masquer' : 'Afficher'}
          </button>
        )}
      </div>
      {(hadJunk || junkRemoved) && (
        <p className="px-4 pb-2 text-[13px] leading-snug text-carbs">
          Des espaces ou caractères invisibles ont été retirés de la clé collée.
        </p>
      )}
      <div className="flex min-h-11 items-center gap-3 px-4 py-2">
        <span className="flex-1 text-[15px] leading-snug break-words">
          {test.status === 'idle' && (
            <span className="text-muted">
              {saved ? `Clé enregistrée : ${saved.slice(0, provider === 'claude' ? 10 : 4)}… (${saved.length} caractères)` : 'Aucune clé'}
            </span>
          )}
          {test.status === 'testing' && <span className="text-muted">Test en cours…</span>}
          {test.status === 'ok' && <span className="text-kcal">La clé fonctionne ✓</span>}
          {test.status === 'error' && <span className="text-fat">{test.message}</span>}
        </span>
        <button
          onClick={runTest}
          disabled={!cleaned || test.status === 'testing'}
          className="pressable min-h-9 shrink-0 rounded-full bg-white/10 px-4 text-[15px] font-semibold text-accent disabled:opacity-40"
        >
          Tester
        </button>
      </div>
    </Group>
  )
}
