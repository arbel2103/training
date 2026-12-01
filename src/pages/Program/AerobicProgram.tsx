import { useState } from 'react'
import {
  useStore,
  type PlanSport,
  type PlanWeek,
  type PlanSession,
  type ID,
} from '../../store/useStore'
import { sportLabel } from '../../lib/labels'
import Icon, { type IconName } from '../../components/ui/Icon'
import { formatDuration, sportUnit } from '../../lib/calc'
import {
  HEB_DAYS,
  HEB_DAYS_SHORT,
  addDays,
  formatDayMonth,
  fromISO,
  startOfWeek,
  toISODate,
  weekDays,
} from '../../lib/dates'
import { weekCompletion } from '../../lib/planMatch'
import { isTaperWeek } from '../../lib/taper'
import TaperGuidance from '../../components/TaperGuidance'
import PlanProposals from './PlanProposals'
import PlanHistory from '../../components/PlanHistory'
import WeekReview from '../../components/WeekReview'

/* ---- workout types per sport ---- */
const WORKOUT_TYPES: Record<PlanSport, { value: string; label: string }[]> = {
  run: [
    { value: 'easy', label: 'קל' },
    { value: 'volume', label: 'נפח' },
    { value: 'tempo', label: 'טמפו' },
    { value: 'intervals', label: 'אינטרוולים' },
    { value: 'long', label: 'ריצה ארוכה' },
    { value: 'race', label: 'תחרות' },
  ],
  bike: [
    { value: 'easy', label: 'קל' },
    { value: 'volume', label: 'נפח' },
    { value: 'tempo', label: 'טמפו' },
    { value: 'intervals', label: 'אינטרוולים' },
    { value: 'long', label: 'ארוכה' },
    { value: 'race', label: 'תחרות' },
  ],
  swim: [
    { value: 'easy', label: 'קל' },
    { value: 'volume', label: 'נפח' },
    { value: 'tempo', label: 'טמפו' },
    { value: 'intervals', label: 'אינטרוולים' },
    { value: 'technique', label: 'טכניקה' },
    { value: 'race', label: 'תחרות' },
  ],
  strength: [
    { value: 'general', label: 'כללי' },
    { value: 'upper', label: 'פלג עליון' },
    { value: 'lower', label: 'פלג תחתון' },
    { value: 'core', label: 'ליבה' },
  ],
  other: [{ value: 'general', label: 'כללי' }],
}

const EDITABLE_SPORTS: PlanSport[] = ['run', 'bike', 'swim', 'strength']

const planSportMeta: Record<PlanSport, { iconName: IconName; label: string }> = {
  run: { iconName: 'run', label: sportLabel.run },
  bike: { iconName: 'bike', label: sportLabel.bike },
  swim: { iconName: 'swim', label: sportLabel.swim },
  strength: { iconName: 'strength', label: 'כוח' },
  other: { iconName: 'other', label: 'אחר' },
}

const sportTint: Record<PlanSport, string> = {
  run: 'bg-run/10 text-run',
  bike: 'bg-bike/10 text-bike',
  swim: 'bg-swim/10 text-swim',
  strength: 'bg-strength/10 text-strength',
  other: 'bg-other/10 text-other',
}

const SPORT_ORDER: PlanSport[] = ['run', 'bike', 'swim', 'strength', 'other']

function unitFor(sport: PlanSport): string {
  return sport === 'run' || sport === 'bike' || sport === 'swim' ? sportUnit(sport) : ''
}

function workoutTypeLabel(sport: PlanSport, type?: string): string {
  if (!type) return ''
  return WORKOUT_TYPES[sport]?.find((t) => t.value === type)?.label ?? type
}

/* ---- session label for display (workout type or fallback) ---- */
function sessionDisplayLabel(s: PlanSession): string {
  const typeLabel = workoutTypeLabel(s.sport, s.workoutType)
  return typeLabel || s.label || planSportMeta[s.sport]?.label || ''
}

/* ---- Add/Edit session form ---- */
interface SessionFormState {
  sport: PlanSport
  day: number
  workoutType: string
  durationBased: boolean
  distance: string
  durationMin: string
  note: string
}

function defaultForm(sport: PlanSport = 'run'): SessionFormState {
  return {
    sport,
    day: 0,
    workoutType: WORKOUT_TYPES[sport]?.[0]?.value ?? '',
    durationBased: false,
    distance: '',
    durationMin: '',
    note: '',
  }
}

function SessionForm({
  initial,
  weekStart,
  sessionId,
  onDone,
}: {
  initial?: SessionFormState
  weekStart: string
  sessionId?: ID
  onDone: () => void
}) {
  const addPlanSession = useStore((s) => s.addPlanSession)
  const updatePlanSession = useStore((s) => s.updatePlanSession)
  const [form, setForm] = useState<SessionFormState>(initial ?? defaultForm())

  function set<K extends keyof SessionFormState>(key: K, value: SessionFormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  function handleSportChange(sport: PlanSport) {
    setForm((f) => ({
      ...f,
      sport,
      workoutType: WORKOUT_TYPES[sport]?.[0]?.value ?? '',
    }))
  }

  function handleSubmit() {
    const session: Omit<PlanSession, 'id'> = {
      sport: form.sport,
      day: form.day,
      workoutType: form.workoutType || undefined,
      durationBased: form.durationBased || undefined,
      distance: !form.durationBased && form.distance ? Number(form.distance) : undefined,
      durationMin: form.durationBased && form.durationMin ? Number(form.durationMin) : undefined,
      note: form.note.trim() || undefined,
    }
    if (sessionId) {
      updatePlanSession(weekStart, sessionId, session)
    } else {
      addPlanSession(weekStart, session)
    }
    onDone()
  }

  const types = WORKOUT_TYPES[form.sport] ?? []
  const unit = unitFor(form.sport)

  return (
    <div className="border border-line rounded-xl p-3 bg-bg-card space-y-3">
      {/* sport tabs */}
      <div className="flex gap-1 flex-wrap">
        {EDITABLE_SPORTS.map((sp) => {
          const meta = planSportMeta[sp]
          return (
            <button
              key={sp}
              type="button"
              onClick={() => handleSportChange(sp)}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                form.sport === sp
                  ? sportTint[sp] + ' ring-1 ring-current'
                  : 'text-muted hover:bg-line'
              }`}
            >
              <Icon name={meta.iconName} className="w-4 h-4" />
              {meta.label}
            </button>
          )
        })}
      </div>

      {/* day + workout type */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-xs text-muted block mb-1">יום</label>
          <select
            value={form.day}
            onChange={(e) => set('day', Number(e.target.value))}
            className="w-full border border-line rounded-lg px-2 py-1.5 text-sm bg-bg-card"
          >
            {HEB_DAYS.map((name, i) => (
              <option key={i} value={i}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs text-muted block mb-1">סוג אימון</label>
          <select
            value={form.workoutType}
            onChange={(e) => set('workoutType', e.target.value)}
            className="w-full border border-line rounded-lg px-2 py-1.5 text-sm bg-bg-card"
          >
            {types.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* distance / duration toggle */}
      {form.sport !== 'strength' && (
        <div>
          <div className="flex gap-2 mb-1.5">
            <button
              type="button"
              onClick={() => set('durationBased', false)}
              className={`text-xs px-3 py-1 rounded-full font-semibold transition-colors ${
                !form.durationBased ? 'bg-accent text-white' : 'bg-line text-muted'
              }`}
            >
              מרחק
            </button>
            <button
              type="button"
              onClick={() => set('durationBased', true)}
              className={`text-xs px-3 py-1 rounded-full font-semibold transition-colors ${
                form.durationBased ? 'bg-accent text-white' : 'bg-line text-muted'
              }`}
            >
              זמן
            </button>
          </div>
          {!form.durationBased ? (
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                step="0.1"
                placeholder={`מרחק (${unit})`}
                value={form.distance}
                onChange={(e) => set('distance', e.target.value)}
                className="flex-1 border border-line rounded-lg px-2 py-1.5 text-sm bg-bg-card"
              />
              <span className="text-xs text-muted shrink-0">{unit}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                step="1"
                placeholder="דקות"
                value={form.durationMin}
                onChange={(e) => set('durationMin', e.target.value)}
                className="flex-1 border border-line rounded-lg px-2 py-1.5 text-sm bg-bg-card"
              />
              <span className="text-xs text-muted shrink-0">דק׳</span>
            </div>
          )}
        </div>
      )}

      {form.sport === 'strength' && (
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            step="1"
            placeholder="משך (דקות)"
            value={form.durationMin}
            onChange={(e) => set('durationMin', e.target.value)}
            className="flex-1 border border-line rounded-lg px-2 py-1.5 text-sm bg-bg-card"
          />
          <span className="text-xs text-muted shrink-0">דק׳</span>
        </div>
      )}

      {/* note */}
      <input
        type="text"
        placeholder="הערה (אופציונלי)"
        value={form.note}
        onChange={(e) => set('note', e.target.value)}
        className="w-full border border-line rounded-lg px-2 py-1.5 text-sm bg-bg-card"
      />

      {/* actions */}
      <div className="flex gap-2 justify-end">
        <button
          type="button"
          onClick={onDone}
          className="px-3 py-1.5 text-sm text-muted hover:text-fg rounded-lg"
        >
          ביטול
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          className="px-4 py-1.5 text-sm font-semibold bg-accent text-white rounded-lg hover:opacity-90"
        >
          {sessionId ? 'שמור' : 'הוסף'}
        </button>
      </div>
    </div>
  )
}

/* ---- WeekCard ---- */
function WeekCard({
  week,
  allWeeks,
  isCurrent,
}: {
  week: PlanWeek
  allWeeks: PlanWeek[]
  isCurrent: boolean
}) {
  const log = useStore((s) => s.log)
  const removePlanWeek = useStore((s) => s.removePlanWeek)
  const removePlanSession = useStore((s) => s.removePlanSession)
  const updatePlanWeek = useStore((s) => s.updatePlanWeek)

  const completion = weekCompletion(week, log)
  const weekSessions = week.sessions ?? []
  const start = fromISO(week.weekStart)
  const [collapsed, setCollapsed] = useState(!isCurrent)
  const [addingSession, setAddingSession] = useState(false)
  const [editingSessionId, setEditingSessionId] = useState<ID | null>(null)
  const [editingLabel, setEditingLabel] = useState(false)
  const [labelInput, setLabelInput] = useState(week.label ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const currentWeekStart = toISODate(startOfWeek(new Date()))
  const isPast = week.weekStart < currentWeekStart
  const doneCount = weekSessions.filter((s) => completion[s.id]?.done).length

  const columns = SPORT_ORDER.map((sport) => ({
    sport,
    sessions: weekSessions.filter((s) => s.sport === sport).sort((a, b) => a.day - b.day),
  })).filter((c) => c.sessions.length > 0)

  function handleSaveLabel() {
    updatePlanWeek(week.weekStart, { label: labelInput.trim() || undefined })
    setEditingLabel(false)
  }

  return (
    <div className={`card p-4 ${isCurrent ? 'ring-2 ring-accent/40' : ''}`}>
      {/* header */}
      <div className="flex items-baseline justify-between gap-2">
        <button
          onClick={() => setCollapsed((v) => !v)}
          className="flex-1 flex items-baseline gap-2 text-right min-w-0"
          title={collapsed ? 'הרחב שבוע' : 'קפל שבוע'}
        >
          <span className="text-muted text-sm shrink-0">{collapsed ? '◂' : '▾'}</span>
          {editingLabel ? null : (
            <h3 className="font-display text-lg font-bold truncate">
              {week.label || 'שבוע'}
              {isCurrent && (
                <span className="text-accent text-sm font-semibold"> · השבוע</span>
              )}
            </h3>
          )}
        </button>
        {!editingLabel && (
          <div className="flex items-center gap-2 shrink-0">
            {weekSessions.length > 0 && (
              <span
                className={`text-sm font-semibold ${
                  doneCount === weekSessions.length ? 'text-bike' : 'text-muted'
                }`}
              >
                {doneCount}/{weekSessions.length} ✓
              </span>
            )}
            <span className="text-sm text-muted">
              {formatDayMonth(start)} – {formatDayMonth(addDays(start, 6))}
            </span>
            <button
              onClick={() => {
                setEditingLabel(true)
                setLabelInput(week.label ?? '')
                setCollapsed(false)
              }}
              className="text-xs text-muted hover:text-fg px-1.5 py-0.5 rounded"
              title="ערוך כותרת שבוע"
            >
              ✎
            </button>
            {confirmDelete ? (
              <span className="flex items-center gap-1">
                <button
                  onClick={() => removePlanWeek(week.weekStart)}
                  className="text-xs font-semibold text-red-500 hover:text-red-600 px-2 py-0.5 rounded border border-red-300"
                >
                  מחק
                </button>
                <button
                  onClick={() => setConfirmDelete(false)}
                  className="text-xs text-muted px-1"
                >
                  ✕
                </button>
              </span>
            ) : (
              <button
                onClick={() => setConfirmDelete(true)}
                className="text-xs text-muted hover:text-red-500 px-1.5 py-0.5 rounded"
                title="מחק שבוע"
              >
                🗑
              </button>
            )}
          </div>
        )}
      </div>

      {/* inline label editor */}
      {editingLabel && (
        <div className="flex items-center gap-2 mt-1 mb-2">
          <input
            autoFocus
            value={labelInput}
            onChange={(e) => setLabelInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveLabel()
              if (e.key === 'Escape') setEditingLabel(false)
            }}
            placeholder="כותרת השבוע"
            className="flex-1 border border-line rounded-lg px-2 py-1 text-sm bg-bg-card"
          />
          <button
            onClick={handleSaveLabel}
            className="px-3 py-1 text-sm font-semibold bg-accent text-white rounded-lg"
          >
            שמור
          </button>
          <button
            onClick={() => setEditingLabel(false)}
            className="text-sm text-muted px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* a finished week is the only one there is anything to say about yet */}
      {isPast && <WeekReview week={week} />}

      {/* body */}
      {!collapsed && (
        <div className="mt-3 space-y-3">
          {week.focus && <p className="text-sm text-muted">{week.focus}</p>}
          {isTaperWeek(week) && <TaperGuidance week={week} allWeeks={allWeeks} />}

          {/* sessions grid */}
          {columns.length > 0 && (
            <div
              className="grid gap-2"
              style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}
            >
              {columns.map(({ sport, sessions }) => {
                const meta = planSportMeta[sport]
                const unit = unitFor(sport)
                return (
                  <div
                    key={sport}
                    className="rounded-xl border border-line overflow-hidden flex flex-col"
                  >
                    <div className={`flex items-center gap-1.5 px-2.5 py-1.5 ${sportTint[sport]}`}>
                      <Icon name={meta.iconName} className="w-4 h-4 shrink-0" />
                      <span className="font-bold text-sm">{meta.label}</span>
                      <span className="text-xs font-semibold opacity-70 mr-auto">
                        {sessions.length}
                      </span>
                    </div>
                    <div className="p-1.5 grid gap-1.5">
                      {sessions.map((s) => {
                        const m = completion[s.id]
                        const isEditing = editingSessionId === s.id
                        if (isEditing) {
                          const formInit: SessionFormState = {
                            sport: s.sport,
                            day: s.day,
                            workoutType: s.workoutType ?? WORKOUT_TYPES[s.sport]?.[0]?.value ?? '',
                            durationBased: s.durationBased ?? false,
                            distance: s.distance != null ? String(s.distance) : '',
                            durationMin: s.durationMin != null ? String(s.durationMin) : '',
                            note: s.note ?? '',
                          }
                          return (
                            <div key={s.id} className="col-span-full">
                              <SessionForm
                                initial={formInit}
                                weekStart={week.weekStart}
                                sessionId={s.id}
                                onDone={() => setEditingSessionId(null)}
                              />
                            </div>
                          )
                        }
                        return (
                          <div
                            key={s.id}
                            className={`rounded-lg border px-2 py-1.5 group ${
                              m?.done ? 'border-bike/40 bg-bike/5' : 'border-line'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold text-muted">
                                {HEB_DAYS_SHORT[s.day]}
                              </span>
                              <div className="flex items-center gap-1">
                                {m?.done && (
                                  <span className="w-4 h-4 rounded-full bg-bike text-white grid place-items-center text-[10px] leading-none">
                                    ✓
                                  </span>
                                )}
                                <button
                                  onClick={() =>
                                    setEditingSessionId(editingSessionId === s.id ? null : s.id)
                                  }
                                  className="text-muted hover:text-fg opacity-0 group-hover:opacity-100 text-xs px-1 transition-opacity"
                                  title="ערוך אימון"
                                >
                                  ✎
                                </button>
                                <button
                                  onClick={() => removePlanSession(week.weekStart, s.id)}
                                  className="text-muted hover:text-red-500 opacity-0 group-hover:opacity-100 text-xs px-1 transition-opacity"
                                  title="מחק אימון"
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                            <div className="text-sm font-semibold leading-tight mt-0.5">
                              {sessionDisplayLabel(s)}
                            </div>
                            <div className="text-xs text-muted leading-tight mt-0.5">
                              {s.durationBased && s.durationMin
                                ? formatDuration(s.durationMin)
                                : s.distance
                                  ? `${s.distance} ${unit}`
                                  : ''}
                              {s.note && (
                                <span className="block text-xs opacity-70 mt-0.5">{s.note}</span>
                              )}
                            </div>
                            {m?.done && m.entry?.distance != null && (
                              <div className="text-xs text-bike font-semibold leading-tight mt-0.5">
                                בוצע {m.entry.distance} {unit}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* add session form */}
          {addingSession ? (
            <SessionForm
              weekStart={week.weekStart}
              onDone={() => setAddingSession(false)}
            />
          ) : (
            <button
              onClick={() => {
                setAddingSession(true)
                setEditingSessionId(null)
              }}
              className="w-full flex items-center justify-center gap-1.5 py-2 text-sm text-muted hover:text-fg border border-dashed border-line rounded-xl hover:border-accent/50 transition-colors"
            >
              <span className="text-lg leading-none">+</span>
              הוסף אימון
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/* ---- Add week dialog ---- */
function AddWeekDialog({ onDone }: { onDone: () => void }) {
  const addPlanWeek = useStore((s) => s.addPlanWeek)
  const existingWeeks = useStore((s) => s.trainingPlan?.weeks ?? [])

  // default: next Sunday from today
  const nextSunday = toISODate(startOfWeek(addDays(new Date(), 7)))
  const [dateInput, setDateInput] = useState(nextSunday)
  const [label, setLabel] = useState('')

  const snapped = toISODate(startOfWeek(fromISO(dateInput || nextSunday)))
  const conflict = existingWeeks.some((w) => w.weekStart === snapped)

  function handleAdd() {
    if (conflict) return
    addPlanWeek(snapped, label.trim() || undefined)
    onDone()
  }

  return (
    <div className="card p-4 space-y-3">
      <h3 className="font-display text-base font-bold">הוסף שבוע</h3>
      <div>
        <label className="text-xs text-muted block mb-1">
          תאריך התחלה (ינוסב לראשון של השבוע)
        </label>
        <input
          type="date"
          value={dateInput}
          onChange={(e) => setDateInput(e.target.value)}
          className="w-full border border-line rounded-lg px-2 py-1.5 text-sm bg-bg-card"
        />
        {dateInput && (
          <p className="text-xs text-muted mt-1">
            שבוע מתחיל: {formatDayMonth(fromISO(snapped))}
            {conflict && (
              <span className="text-red-500 mr-2">· שבוע זה כבר קיים בתוכנית</span>
            )}
          </p>
        )}
      </div>
      <div>
        <label className="text-xs text-muted block mb-1">כותרת (אופציונלי)</label>
        <input
          type="text"
          placeholder='למשל "שבוע בנייה 1"'
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleAdd()
            if (e.key === 'Escape') onDone()
          }}
          className="w-full border border-line rounded-lg px-2 py-1.5 text-sm bg-bg-card"
        />
      </div>
      <div className="flex gap-2 justify-end">
        <button onClick={onDone} className="px-3 py-1.5 text-sm text-muted hover:text-fg rounded-lg">
          ביטול
        </button>
        <button
          onClick={handleAdd}
          disabled={conflict}
          className="px-4 py-1.5 text-sm font-semibold bg-accent text-white rounded-lg hover:opacity-90 disabled:opacity-40"
        >
          הוסף שבוע
        </button>
      </div>
    </div>
  )
}

/* ---- Main page ---- */
export default function AerobicProgram() {
  const plan = useStore((s) => s.trainingPlan)
  const currentWeekStart = toISODate(weekDays(new Date())[0])
  const [addingWeek, setAddingWeek] = useState(false)

  const weeks = [...(plan?.weeks ?? [])].sort((a, b) =>
    (a.weekStart ?? '').localeCompare(b.weekStart ?? ''),
  )

  return (
    <div>
      <div className="flex items-baseline justify-between mb-4">
        <h2 className="font-display text-2xl font-bold">
          התוכנית שלי
          {plan?.raceName && (
            <span className="text-muted text-base font-normal"> · {plan.raceName}</span>
          )}
        </h2>
        {plan?.raceDate && (
          <span className="text-sm text-muted">תחרות: {plan.raceDate}</span>
        )}
      </div>

      <PlanProposals />
      <PlanHistory />

      {addingWeek ? (
        <div className="mb-4">
          <AddWeekDialog onDone={() => setAddingWeek(false)} />
        </div>
      ) : (
        <button
          onClick={() => setAddingWeek(true)}
          className="mb-4 flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-accent text-white rounded-xl hover:opacity-90"
        >
          <span className="text-lg leading-none">+</span>
          הוסף שבוע
        </button>
      )}

      {weeks.length === 0 && !addingWeek && (
        <div className="card p-10 text-center">
          <div className="flex justify-center gap-3 mb-3 text-muted">
            <Icon name="swim" className="w-8 h-8 text-swim" />
            <Icon name="bike" className="w-8 h-8 text-bike" />
            <Icon name="run" className="w-8 h-8 text-run" />
          </div>
          <h3 className="font-display text-xl font-bold mb-2">אין עדיין תוכנית</h3>
          <p className="text-muted text-sm max-w-md mx-auto">
            לחץ על "הוסף שבוע" כדי להתחיל לבנות את תוכנית האימונים שלך.
          </p>
        </div>
      )}

      <div className="grid gap-3">
        {weeks.map((w) => (
          <WeekCard
            key={w.id}
            week={w}
            allWeeks={weeks}
            isCurrent={w.weekStart === currentWeekStart}
          />
        ))}
      </div>
    </div>
  )
}
