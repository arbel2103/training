import { useCallback, useEffect, useRef, useState } from 'react'
import HomePage from './pages/Home/HomePage'
import ProgramPage from './pages/Program/ProgramPage'
import PlanningPage from './pages/Planning/PlanningPage'
import HealthPage from './pages/Health/HealthPage'
import SyncModal from './components/SyncModal'
import ErrorBoundary from './components/ErrorBoundary'
import AppSwitcher from './components/AppSwitcher'
import { useAppShell } from './lib/appShell'
import { useStore } from './store/useStore'
import { startOfWeek, toISODate } from './lib/dates'
import { useGarminRefreshOnMount } from './lib/garmin/useGarminData'
import { useAppUpdate } from './lib/useAppUpdate'
import Icon from './components/ui/Icon'
import {
  IconToday,
  IconProgram,
  IconCalendar,
  IconHealth,
  IconHelp,
  IconCloud,
} from './components/ui/NavIcons'

const PAGES = [
  { key: 'home', Icon: IconToday, label: 'היום', short: 'היום', el: <HomePage /> },
  { key: 'program', Icon: IconProgram, label: 'תוכנית אימונים', short: 'תוכנית', el: <ProgramPage /> },
  { key: 'planning', Icon: IconCalendar, label: 'שיבוץ ליומן', short: 'יומן', el: <PlanningPage /> },
  { key: 'health', Icon: IconHealth, label: 'מעקב בריאות', short: 'בריאות', el: <HealthPage /> },
]

export default function App() {
  const [index, setIndex] = useState(0)
  const [syncOpen, setSyncOpen] = useState(false)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const indexRef = useRef(0)
  const openGuide = useAppShell((s) => s.openGuide)
  const guideNav = useAppShell((s) => s.guideNav)
  const appNav = useAppShell((s) => s.appNav)

  // pull fresh Garmin data from the private repo on load (throttled, no-op without setup)
  useGarminRefreshOnMount()

  const { hasUpdate, checking, checkAndReload } = useAppUpdate()

  // Heal any drift between the planning board and the training plan on load, so
  // a workout scheduled before this reconciliation existed (or through a path
  // that forgot to sync) still reaches the plan and the "today" tile. The action
  // is idempotent and writes nothing when the two already agree.
  const syncPlanWeekWithBoard = useStore((s) => s.syncPlanWeekWithBoard)
  useEffect(() => {
    syncPlanWeekWithBoard(toISODate(startOfWeek(new Date())))
  }, [syncPlanWeekWithBoard])

  // derive the active page from the horizontal scroll position
  // (Math.abs handles RTL, where scrollLeft is negative)
  const onScroll = () => {
    const el = scrollerRef.current
    if (!el || el.clientWidth === 0) return
    const i = Math.min(PAGES.length - 1, Math.max(0, Math.round(Math.abs(el.scrollLeft) / el.clientWidth)))
    indexRef.current = i
    setIndex(i)
  }

  // stable identity so GuideOverlay's navigation effect doesn't refire each render
  const goTo = useCallback((i: number) => {
    const panel = scrollerRef.current?.children[i] as HTMLElement | undefined
    // tapping the already-active page scrolls it back to the top
    if (i === indexRef.current && panel) {
      panel.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    panel?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
    indexRef.current = i
    setIndex(i)
  }, [])

  // follow the guide's navigation requests aimed at this app
  useEffect(() => {
    if (guideNav && guideNav.app === 'tri') goTo(guideNav.page)
  }, [guideNav, goTo])

  // follow shortcut navigation requests aimed at this app
  useEffect(() => {
    if (appNav && appNav.app === 'tri') goTo(appNav.page)
  }, [appNav, goTo])

  return (
    <div className="flex flex-col h-full">
      <header className="sticky top-0 z-30 chrome border-b">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 md:h-16 flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-3 shrink-0">
            <AppSwitcher />
            <span className="hidden md:block h-6 w-px bg-line" />
          </div>
          {/* top nav — desktop only; on phones navigation moves to the bottom bar */}
          <nav className="hidden md:flex flex-1 gap-2 min-w-0">
            {PAGES.map((p, i) => {
              const active = i === index
              return (
                <button
                  key={p.key}
                  data-guide={`nav-${p.key}`}
                  onClick={() => goTo(i)}
                  className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2 font-semibold text-base transition ${
                    active
                      ? 'seg-btn-active'
                      : 'text-muted hover:text-accent hover:bg-accent/5'
                  }`}
                >
                  <p.Icon className="w-5 h-5 shrink-0" />
                  <span>{p.label}</span>
                </button>
              )
            })}
          </nav>
          <div className="flex-1 md:hidden" />
          <button
            onClick={openGuide}
            className="shrink-0 w-8 h-8 sm:w-9 sm:h-9 grid place-items-center rounded-xl text-muted hover:text-ink hover:bg-ink/5 transition"
            title="מדריך שימוש"
            aria-label="מדריך שימוש"
          >
            <IconHelp className="w-5 h-5" />
          </button>
          <button
            data-guide="sync"
            onClick={() => setSyncOpen(true)}
            className="shrink-0 w-8 h-8 sm:w-9 sm:h-9 grid place-items-center rounded-xl text-muted hover:text-ink hover:bg-ink/5 transition"
            title="גיבוי וסנכרון"
            aria-label="גיבוי וסנכרון"
          >
            <IconCloud className="w-5 h-5" />
          </button>
          <button
            onClick={() => void checkAndReload()}
            disabled={checking}
            className={`relative shrink-0 w-8 h-8 sm:w-9 sm:h-9 grid place-items-center rounded-xl transition ${
              checking
                ? 'text-muted animate-spin'
                : hasUpdate
                  ? 'text-accent hover:bg-accent/10'
                  : 'text-muted hover:text-ink hover:bg-ink/5'
            }`}
            title={hasUpdate ? 'עדכון זמין — לחץ לרענן' : 'רענן את האפליקציה'}
            aria-label="רענן"
          >
            <Icon name="refresh" className="w-5 h-5" />
            {hasUpdate && (
              <span className="absolute top-0.5 end-0.5 w-2 h-2 rounded-full bg-accent" />
            )}
          </button>
        </div>
      </header>

      <div
        ref={scrollerRef}
        onScroll={onScroll}
        className="flex-1 flex overflow-x-auto overflow-y-hidden snap-x snap-mandatory no-scrollbar"
      >
        {PAGES.map((p) => (
          <section
            key={p.key}
            className="min-w-full h-full overflow-y-auto overflow-x-hidden snap-start no-scrollbar"
          >
            <div className="px-4 sm:px-6 md:px-10 py-6 max-w-6xl mx-auto">
              <ErrorBoundary>{p.el}</ErrorBoundary>
            </div>
          </section>
        ))}
      </div>

      {/* bottom tab bar — phones only, like a native app */}
      <nav
        className="md:hidden chrome chrome-warm border-t"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="flex">
          {PAGES.map((p, i) => {
            const active = i === index
            return (
              <button
                key={p.key}
                data-guide={`nav-${p.key}`}
                onClick={() => goTo(i)}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 pt-1.5 pb-1 text-[11px] font-semibold transition ${
                  active ? 'text-accent' : 'text-muted'
                }`}
                aria-label={p.label}
                aria-current={active ? 'page' : undefined}
              >
                <span
                  className={`grid place-items-center px-4 py-1 rounded-full transition ${
                    active ? 'nav-active' : ''
                  }`}
                >
                  <p.Icon className="w-6 h-6" />
                </span>
                <span>{p.short}</span>
              </button>
            )
          })}
        </div>
      </nav>

      <SyncModal open={syncOpen} onClose={() => setSyncOpen(false)} />
    </div>
  )
}
