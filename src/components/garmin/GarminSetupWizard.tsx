import { useEffect, useState } from 'react'
import Modal from '../ui/Modal'
import { useStore } from '../../store/useStore'
import { getDataRepo, setDataRepo, setPat } from '../../lib/garmin/pat'
import {
  getGcdcToken,
  setGcdcToken,
  clearGcdcToken,
  isValidGcdcToken,
} from '../../lib/garmin/gcdcToken'
import { getRepoOk, provisionSyncEngine, putSecret } from '../../lib/garmin/githubClient'
import { GarminApiError, fetchAndCacheDisplayName } from '../../lib/garmin/garminApiClient'
import { runDirectSync } from '../../lib/garmin/directSync'
import { garminErrorMessage, manualSync } from '../../lib/garmin/sync'

type Mode = 'direct' | 'github'

export default function GarminSetupWizard({
  open,
  onClose,
  startStep = 1,
}: {
  open: boolean
  onClose: () => void
  startStep?: 1 | 2 | 3 | 4
}) {
  const [mode, setMode] = useState<Mode>('direct')

  useEffect(() => {
    if (open) setMode('direct')
  }, [open])

  return (
    <Modal open={open} onClose={onClose} title="חיבור לגרמין">
      <div className="grid gap-5">
        <div className="flex gap-1 rounded-xl bg-ink/5 p-1">
          <button
            onClick={() => setMode('direct')}
            className={`flex-1 rounded-lg py-1.5 text-sm font-semibold transition ${
              mode === 'direct'
                ? 'bg-surface shadow text-ink'
                : 'text-muted hover:text-ink'
            }`}
          >
            API ישיר (חדש)
          </button>
          <button
            onClick={() => setMode('github')}
            className={`flex-1 rounded-lg py-1.5 text-sm font-semibold transition ${
              mode === 'github'
                ? 'bg-surface shadow text-ink'
                : 'text-muted hover:text-ink'
            }`}
          >
            GitHub Actions
          </button>
        </div>

        {mode === 'direct' ? (
          <DirectApiFlow onClose={onClose} onSwitchToGitHub={() => setMode('github')} />
        ) : (
          <GitHubActionsFlow startStep={startStep} onClose={onClose} />
        )}
      </div>
    </Modal>
  )
}

function DirectApiFlow({ onClose, onSwitchToGitHub }: { onClose: () => void; onSwitchToGitHub: () => void }) {
  const [token, setToken] = useState(() => getGcdcToken())
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [connected, setConnected] = useState(() => !!getGcdcToken())
  const [corsBlocked, setCorsBlocked] = useState(false)

  const syncStatus = useStore((s) => s.garminSyncStatus)

  async function connect() {
    const t = token.trim()
    if (!isValidGcdcToken(t)) {
      setError(
        'הטוקן לא נראה תקין — ודא שהוא מתחיל ב-GCDC_ ומכיל 4 חלקים מופרדים בנקודות',
      )
      return
    }
    setBusy(true)
    setError(null)
    setPhase('בודק חיבור…')
    setGcdcToken(t)
    try {
      await fetchAndCacheDisplayName()
      setPhase(null)
      setConnected(true)
    } catch (e) {
      clearGcdcToken()
      if (e instanceof GarminApiError && e.isCors) {
        setCorsBlocked(true)
      } else {
        setError(
          e instanceof GarminApiError
            ? e.message
            : e instanceof Error
              ? e.message
              : 'שגיאה לא צפויה',
        )
      }
    } finally {
      setBusy(false)
    }
  }

  async function syncNow() {
    setBusy(true)
    setError(null)
    setPhase('מסנכרן עם גרמין…')
    try {
      await runDirectSync((p) => {
        if (p.phase === 'activities') setPhase('מושך אימונים…')
        else if (p.phase === 'wellness')
          setPhase(
            `מושך נתוני בריאות… ${p.wellnessDone ?? 0}/${p.wellnessTotal ?? 0}`,
          )
        else if (p.phase === 'done') setPhase(null)
      })
    } catch {
      // errors surface through garminSyncStatus
    } finally {
      setBusy(false)
      setPhase(null)
    }
  }

  function disconnect() {
    clearGcdcToken()
    setToken('')
    setConnected(false)
    setError(null)
  }

  if (corsBlocked) {
    return (
      <div className="grid gap-3">
        <div className="rounded-xl border border-run/30 bg-run/5 px-3 py-3 text-sm grid gap-2">
          <p className="font-semibold text-run">הדפדפן חסם גישה ישירה ל-Garmin</p>
          <p className="text-muted leading-relaxed">
            Garmin לא מאפשר גישה ישירה מהדפדפן (CORS). עבור לשיטת <b>GitHub Actions</b> — היא עובדת בוודאות ולוקחת כ-5 דקות להגדיר.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={onSwitchToGitHub} className="btn-primary text-sm">
            עבור ל-GitHub Actions
          </button>
          <button onClick={() => setCorsBlocked(false)} className="btn-ghost text-sm">
            נסה שוב
          </button>
        </div>
      </div>
    )
  }

  if (connected) {
    return (
      <div className="grid gap-3">
        <div className="rounded-xl bg-accent-soft/50 px-3 py-2.5 text-sm flex items-center gap-2">
          <span className="text-accent font-bold">✓</span>
          <span>מחובר ל-Garmin Connect עם טוקן ישיר</span>
        </div>

        {busy && phase && (
          <p className="text-sm text-accent font-semibold">{phase}</p>
        )}
        {syncStatus.state === 'error' && syncStatus.error && (
          <p className="text-sm text-run">{syncStatus.error}</p>
        )}

        <div className="flex flex-wrap gap-2">
          <button onClick={syncNow} disabled={busy} className="btn-primary">
            {busy ? (phase ?? 'מסנכרן…') : 'סנכרן עכשיו'}
          </button>
          <button onClick={onClose} className="btn-ghost">
            סגור
          </button>
          <button onClick={disconnect} className="btn-ghost text-muted text-xs">
            נתק
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted leading-relaxed">
        חבר ישירות ב-API של Garmin Connect — בלי GitHub, בלי המתנה. הנתונים
        נמשכים <b>ישירות למכשיר שלך</b> בכל פתיחת האפליקציה.
      </p>

      <details className="text-sm">
        <summary className="cursor-pointer text-accent font-semibold select-none">
          איך מקבלים את הטוקן?
        </summary>
        <div className="mt-2 grid gap-2 text-muted leading-relaxed">
          <p>
            הטוקן הוא מפתח OAuth2 של Garmin. ניתן לקבל אותו עם Python:
          </p>
          <pre className="rounded-lg bg-ink/5 px-3 py-2 text-xs overflow-x-auto leading-5 select-all">{`pip install garth
python3 -c "
import garth
garth.login(input('Email: '), input('Password: '))
print('Token:', garth.client.oauth2_token['access_token'])
"`}</pre>
          <p>
            הרץ בטרמינל, התחבר עם אימייל וסיסמה של Garmin Connect, והעתק
            את הטוקן שמופיע (מתחיל ב-<code>GCDC_</code>).
          </p>
          <p className="text-xs">
            הטוקן נשמר רק <b>במכשיר שלך</b> ולא עובר לשום שרת חיצוני.
          </p>
        </div>
      </details>

      <label className="block">
        <span className="label">הדבק כאן את הטוקן</span>
        <input
          className="input text-sm font-mono"
          dir="ltr"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="GCDC_xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.xxx..."
          autoComplete="off"
        />
      </label>

      {error && <p className="text-sm text-run">{error}</p>}

      <button
        onClick={connect}
        disabled={busy || !token.trim()}
        className="btn-primary justify-self-start"
      >
        {busy ? (phase ?? 'בודק…') : 'התחבר'}
      </button>
    </div>
  )
}

type Step = 1 | 2 | 3 | 4

function GitHubActionsFlow({
  startStep,
  onClose,
}: {
  startStep: Step
  onClose: () => void
}) {
  const [step, setStep] = useState<Step>(startStep)
  const syncStatus = useStore((s) => s.garminSyncStatus)
  const setGarminSettings = useStore((s) => s.setGarminSettings)
  const lastEmail = useStore((s) => s.garminSettings.lastEmail)
  const repoName = getDataRepo().split('/')[1] ?? getDataRepo()

  return (
    <div className="grid gap-5">
      <GitHubStepDots step={step} />
      {step === 1 && <RepoStep repoName={repoName} onDone={() => setStep(2)} />}
      {step === 2 && <PatStep repoName={repoName} onDone={() => setStep(3)} />}
      {step === 3 && (
        <CredsStep
          defaultEmail={lastEmail}
          onDone={(email) => {
            setGarminSettings({ connected: true, lastEmail: email })
            setStep(4)
          }}
        />
      )}
      {step === 4 && <SyncStep status={syncStatus} onClose={onClose} />}
    </div>
  )
}

function GitHubStepDots({ step }: { step: Step }) {
  const labels = ['ריפו', 'הרשאה', 'פרטי גרמין', 'סנכרון']
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {labels.map((label, i) => {
        const n = (i + 1) as Step
        const active = n === step
        const done = n < step
        return (
          <div key={label} className="flex items-center gap-2">
            <span
              className={`w-6 h-6 grid place-items-center rounded-full text-xs font-bold ${
                active ? 'bg-ink text-bg' : done ? 'bg-accent text-white' : 'bg-ink/10 text-muted'
              }`}
            >
              {done ? '✓' : n}
            </span>
            <span className={`text-sm ${active ? 'font-semibold' : 'text-muted'}`}>
              {label}
            </span>
            {i < labels.length - 1 && <span className="text-muted">·</span>}
          </div>
        )
      })}
    </div>
  )
}

const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new'
const NEW_REPO_URL = 'https://github.com/new'

function RepoStep({ repoName, onDone }: { repoName: string; onDone: () => void }) {
  const [repo, setRepo] = useState(getDataRepo())
  const valid = /^[\w.-]+\/[\w.-]+$/.test(repo.trim())

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted leading-relaxed">
        הנתונים ומנוע הסנכרון חיים ב<b>ריפו פרטי משלך ב-GitHub</b>.
      </p>
      <div className="rounded-xl bg-accent-soft/50 text-sm px-3 py-2 leading-relaxed">
        כבר חיברת בעבר? הריפו שלך (<code>{repoName}</code>) כבר קיים — פשוט המשך.
      </div>
      <ol className="text-sm leading-relaxed list-decimal pr-5 grid gap-1.5">
        <li>
          אם אין לך GitHub —{' '}
          <a href="https://github.com/signup" target="_blank" rel="noreferrer" className="text-accent font-semibold underline">
            הירשם
          </a>
        </li>
        <li>
          צור{' '}
          <a href={NEW_REPO_URL} target="_blank" rel="noreferrer" className="text-accent font-semibold underline">
            ריפו פרטי ריק
          </a>{' '}
          עם <b>Add a README</b>
        </li>
      </ol>
      <label className="block">
        <span className="label">כתובת הריפו (owner/repo)</span>
        <input
          className="input text-sm"
          value={repo}
          dir="ltr"
          onChange={(e) => setRepo(e.target.value)}
          placeholder="your-username/trilife-data"
          autoComplete="off"
        />
      </label>
      <button
        onClick={() => { if (valid) { setDataRepo(repo.trim()); onDone() } }}
        disabled={!valid}
        className="btn-primary justify-self-start"
      >
        המשך
      </button>
    </div>
  )
}

function PatStep({ repoName, onDone }: { repoName: string; onDone: () => void }) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState<false | string>(false)
  const [error, setError] = useState<string | null>(null)

  async function validate() {
    if (!token.trim()) return
    setBusy('בודק הרשאה…')
    setError(null)
    setPat(token)
    try {
      await getRepoOk()
      setBusy('מתקין מנוע סנכרון…')
      await provisionSyncEngine()
      onDone()
    } catch (e) {
      setError(garminErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted leading-relaxed">
        צור <b>Fine-grained Token</b> ל-GitHub (חד-פעמי).
      </p>
      <ol className="text-sm leading-relaxed list-decimal pr-5 grid gap-1">
        <li>
          <a href={TOKEN_URL} target="_blank" rel="noreferrer" className="text-accent font-semibold underline">
            פתח עמוד יצירת ה-Token
          </a>
        </li>
        <li>שם + Expiration: שנה</li>
        <li>
          Repository access: <b>Only select repositories</b> ← <code>{repoName}</code>
        </li>
        <li>Permissions: Contents, Workflows, Actions, Secrets — <b>Read and write</b></li>
        <li>Generate → העתק</li>
      </ol>
      <label className="block">
        <span className="label">הדבק כאן את ה-Token</span>
        <input
          className="input text-sm"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="github_pat_…"
          autoComplete="off"
        />
      </label>
      {error && <p className="text-sm text-run">{error}</p>}
      <button onClick={validate} disabled={!!busy || !token.trim()} className="btn-primary justify-self-start">
        {busy || 'אמת והמשך'}
      </button>
    </div>
  )
}

function CredsStep({
  defaultEmail,
  onDone,
}: {
  defaultEmail?: string
  onDone: (email: string) => void
}) {
  const [email, setEmail] = useState(defaultEmail ?? '')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!email.trim() || !password) return
    setBusy(true)
    setError(null)
    try {
      await putSecret('GARMIN_EMAIL', email.trim())
      await putSecret('GARMIN_PASSWORD', password)
      onDone(email.trim())
    } catch (e) {
      setError(garminErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted leading-relaxed">
        פרטי Garmin Connect — נשמרים מוצפנים ב-GitHub, לא במכשיר.
      </p>
      <label className="block">
        <span className="label">אימייל</span>
        <input className="input text-sm" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="off" />
      </label>
      <label className="block">
        <span className="label">סיסמה</span>
        <input className="input text-sm" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="off" />
      </label>
      {error && <p className="text-sm text-run">{error}</p>}
      <button onClick={save} disabled={busy || !email.trim() || !password} className="btn-primary justify-self-start">
        {busy ? 'שומר…' : 'שמור פרטים והמשך'}
      </button>
    </div>
  )
}

function SyncStep({
  status,
  onClose,
}: {
  status: { state: string; errorCode?: string; error?: string }
  onClose: () => void
}) {
  const [mfa, setMfa] = useState('')
  const busy = status.state === 'dispatching' || status.state === 'running'
  const needsMfa = status.errorCode === 'mfa_required'

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted leading-relaxed">
        הסנכרון הראשון מושך <b>90 הימים האחרונים</b> — עשוי לקחת כמה דקות.
      </p>
      {busy && (
        <p className="text-sm text-accent font-semibold">
          {status.state === 'dispatching' ? 'מפעיל את הסנכרון…' : 'הסנכרון רץ בשרת…'}
        </p>
      )}
      {status.state === 'error' && status.error && (
        <p className="text-sm text-run">{status.error}</p>
      )}
      {needsMfa && (
        <label className="block">
          <span className="label">קוד אימות דו-שלבי (MFA)</span>
          <input className="input text-sm max-w-[12rem]" value={mfa} onChange={(e) => setMfa(e.target.value)} placeholder="123456" inputMode="numeric" autoComplete="off" />
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => void manualSync(needsMfa ? mfa.trim() || undefined : undefined)}
          disabled={busy || (needsMfa && !mfa.trim())}
          className="btn-primary"
        >
          {busy ? 'מסנכרן…' : needsMfa ? 'נסה שוב עם הקוד' : 'סנכרן עכשיו'}
        </button>
        <button onClick={onClose} className="btn-ghost">
          {status.state === 'idle' ? 'סיום' : 'סגור'}
        </button>
      </div>
    </div>
  )
}
