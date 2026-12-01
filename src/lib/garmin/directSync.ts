// Direct sync: browser → connectapi.garmin.com (no GitHub Actions).
// Fetches activities + wellness for recent days and imports them into the store.

import { useStore } from '../../store/useStore'
import {
  GarminApiError,
  fetchActivities,
  fetchAndCacheDisplayName,
  fetchWellnessRange,
} from './garminApiClient'
import { planImport, isContainerActivity } from './importer'
import { toDailyHealth } from './normalize'
import type { GarminActivitySummary } from './types'

const LAST_DIRECT_SYNC_KEY = 'garmin-last-direct-sync'
const BACKFILL_DAYS = 90
const INCREMENTAL_DAYS = 14 // always re-fetch the last 2 weeks to catch edits

/** yyyy-mm-dd for `daysAgo` days before today. */
function daysBack(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString().slice(0, 10)
}

/** yyyy-mm-dd for today. */
function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

/** True when the token hasn't been used yet (no previous direct sync). */
export function isFirstDirectSync(): boolean {
  return !localStorage.getItem(LAST_DIRECT_SYNC_KEY)
}

function recordSyncTime(): void {
  localStorage.setItem(LAST_DIRECT_SYNC_KEY, new Date().toISOString())
}

export function getLastDirectSync(): string | null {
  return localStorage.getItem(LAST_DIRECT_SYNC_KEY)
}

/** Expand multisport parent activities into their child legs via the parentId field. */
function expandMultisport(activities: GarminActivitySummary[]): GarminActivitySummary[] {
  // The direct API returns individual legs already, each with a parentId pointing
  // to the container. We filter out the container itself (handled by isContainerActivity).
  return activities.filter((a) => !isContainerActivity(a))
}

export type DirectSyncProgress = {
  phase: 'activities' | 'wellness' | 'done'
  wellnessDone?: number
  wellnessTotal?: number
}

/**
 * Run a direct sync against the Garmin API.
 * First run: 90 days of activities + 30 days of wellness.
 * Subsequent runs: last 14 days of activities + last 7 days of wellness.
 */
export async function runDirectSync(
  onProgress?: (p: DirectSyncProgress) => void,
): Promise<void> {
  const store = useStore.getState()
  const isFirst = isFirstDirectSync()

  store.setGarminSyncStatus({
    state: 'running',
    error: undefined,
    errorCode: undefined,
  })

  try {
    // Ensure displayName is cached (needed for wellness endpoints)
    await fetchAndCacheDisplayName()

    // --- Activities ---
    onProgress?.({ phase: 'activities' })
    const actStart = daysBack(isFirst ? BACKFILL_DAYS : INCREMENTAL_DAYS)
    const actEnd = todayISO()
    const rawActivities = await fetchActivities(actStart, actEnd)
    const activities = expandMultisport(rawActivities)

    if (activities.length > 0) {
      // Convert to WorkoutEntry omitting id, then import
      const { creates, updates, removes } = planImport(activities, store.log)
      if (creates.length || updates.length || removes.length) {
        useStore.getState().upsertGarminEntries(creates, updates, removes)
      }
    }

    // --- Wellness ---
    const wellnessDays = isFirst ? 30 : 7
    const dates: string[] = []
    for (let i = wellnessDays - 1; i >= 0; i--) {
      dates.push(daysBack(i))
    }

    onProgress?.({ phase: 'wellness', wellnessDone: 0, wellnessTotal: dates.length })

    const bundles = await fetchWellnessRange(dates, (done, total) => {
      onProgress?.({ phase: 'wellness', wellnessDone: done, wellnessTotal: total })
    })

    const dailyHealthRows = Object.entries(bundles).map(([date, bundle]) =>
      toDailyHealth(date, bundle),
    )
    if (dailyHealthRows.length) {
      useStore.getState().setGarminDaily(dailyHealthRows)
    }

    recordSyncTime()

    useStore.getState().setGarminSyncStatus({
      state: 'idle',
      lastFetchAt: new Date().toISOString(),
      lastGarminSyncAt: new Date().toISOString(),
      error: undefined,
      errorCode: undefined,
    })

    onProgress?.({ phase: 'done' })
  } catch (e) {
    const isAuth = e instanceof GarminApiError && e.isAuth
    const isCors = e instanceof GarminApiError && e.isCors

    let error: string
    if (isCors) {
      error =
        'הגרסה הנוכחית של Garmin לא תומכת בגישה ישירה מהדפדפן — אם זה נמשך, עבור לשיטת GitHub Actions'
    } else if (isAuth) {
      error = 'הטוקן פג תוקף — הזן טוקן חדש'
    } else {
      error = e instanceof Error ? e.message : 'שגיאה לא צפויה'
    }

    useStore.getState().setGarminSyncStatus({
      state: 'error',
      error,
      errorCode: isAuth ? 'token_expired' : isCors ? 'cors_blocked' : undefined,
    })
  }
}
