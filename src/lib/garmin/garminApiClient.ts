// Direct Garmin Connect API client.
// Uses the user's GCDC OAuth2 token (Bearer) to call connectapi.garmin.com.
// All requests go from the browser directly to Garmin — no server proxy.

import { getGcdcToken, getDisplayName, setDisplayName, userIdFromToken } from './gcdcToken'
import type {
  GarminActivitySummary,
  GarminDailyBundle,
  GarminDailySummary,
  GarminSleep,
  GarminHrv,
  GarminSeries,
  GarminBodyBattery,
  GarminHeartRate,
} from './types'

const BASE = 'https://connectapi.garmin.com'

export class GarminApiError extends Error {
  status?: number
  isAuth: boolean
  isCors: boolean
  constructor(
    message: string,
    status?: number,
    isAuth = false,
    isCors = false,
  ) {
    super(message)
    this.name = 'GarminApiError'
    this.status = status
    this.isAuth = isAuth
    this.isCors = isCors
  }
}

async function garminFetch<T>(
  path: string,
  params?: Record<string, string | number>,
): Promise<T> {
  const token = getGcdcToken()
  if (!token) throw new GarminApiError('לא הוגדר טוקן גרמין')

  const url = new URL(`${BASE}${path}`)
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, String(v))
    }
  }

  let res: Response
  try {
    res = await fetch(url.toString(), {
      headers: {
        Authorization: `Bearer ${token}`,
        'di-backend': 'connectapi.garmin.com',
        NK: 'NT',
      },
    })
  } catch (err) {
    // Network/CORS failure — the browser blocked the request
    const msg = err instanceof Error ? err.message : String(err)
    if (
      msg.includes('CORS') ||
      msg.includes('NetworkError') ||
      msg.includes('Failed to fetch') ||
      msg.includes('Load failed') || // Safari on iOS
      msg.includes('cross-origin') ||
      msg.includes('Network request failed')
    ) {
      throw new GarminApiError(
        'הדפדפן חסם את הגישה ל-Garmin (CORS) — ייתכן שהגרסה הנוכחית של Garmin לא תומכת בגישה ישירה מהדפדפן',
        undefined,
        false,
        true,
      )
    }
    throw new GarminApiError(msg)
  }

  if (res.status === 401 || res.status === 403) {
    throw new GarminApiError(
      'הטוקן פג תוקף או שגוי — הזן טוקן חדש',
      res.status,
      true,
    )
  }
  if (res.status === 429) {
    throw new GarminApiError('יותר מדי בקשות — נסה שוב בעוד מספר דקות', res.status)
  }
  if (!res.ok) {
    throw new GarminApiError(`שגיאת Garmin API (${res.status})`, res.status)
  }

  return res.json() as Promise<T>
}

/** Fetch the user's display name and cache it. Must succeed for wellness calls. */
export async function fetchAndCacheDisplayName(): Promise<string> {
  if (getDisplayName()) return getDisplayName()

  const profile = await garminFetch<{
    displayName?: string
    userName?: string
    userId?: number
  }>('/userprofile-service/userprofile/personal-information')

  const dn =
    profile.displayName ??
    profile.userName ??
    userIdFromToken(getGcdcToken()) ??
    'unknown'
  setDisplayName(dn)
  return dn
}

/** All activities between startDate and endDate (ISO yyyy-mm-dd). Max 100 per page. */
export async function fetchActivities(
  startDate: string,
  endDate: string,
): Promise<GarminActivitySummary[]> {
  const all: GarminActivitySummary[] = []
  let start = 0
  const limit = 100

  for (;;) {
    const page = await garminFetch<GarminActivitySummary[]>(
      '/activitylist-service/activities/search/activities',
      { start, limit, startDate, endDate },
    )
    all.push(...page)
    if (page.length < limit) break
    start += limit
  }

  return all
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Fetch one day of wellness data, returning a GarminDailyBundle. */
async function fetchOneDayWellness(
  displayName: string,
  date: string,
): Promise<GarminDailyBundle> {
  const safe = async <T>(fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn()
    } catch {
      return null
    }
  }

  const [rawSummary, rawSleep, rawHrv, rawStress, rawBb, rawHr, rawVo2] =
    await Promise.allSettled([
      safe(() =>
        garminFetch<GarminDailySummary>(
          `/usersummary-service/usersummary/daily/${displayName}`,
          { calendarDate: date },
        ),
      ),
      safe(() =>
        garminFetch<{ dailySleepDTO?: GarminSleep }>(
          `/wellness-service/wellness/dailySleepData/${displayName}`,
          { date },
        ),
      ),
      safe(() =>
        garminFetch<{ hrvSummary?: GarminHrv }>(`/hrv-service/hrv/${date}`),
      ),
      safe(() =>
        garminFetch<{ stressValuesArray?: [number, number][] }>(
          `/wellness-service/wellness/stress/${date}`,
        ),
      ),
      safe(() =>
        garminFetch<{ bodyBatteryValuesArray?: [number, number][] }>(
          `/wellness-service/wellness/bodyBattery/filtered/${date}/${date}`,
        ),
      ),
      safe(() =>
        garminFetch<{ heartRateValues?: [number, number][]; restingHeartRate?: number }>(
          `/wellness-service/wellness/dailyHeartRate/${displayName}`,
          { date },
        ),
      ),
      safe(() =>
        garminFetch<{ vo2MaxPreciseValue?: number }>(
          `/metrics-service/metrics/maxmet/daily/${date}`,
        ),
      ),
    ])

  const summary =
    rawSummary.status === 'fulfilled' ? (rawSummary.value as GarminDailySummary | null) : null
  const sleepRaw =
    rawSleep.status === 'fulfilled' ? (rawSleep.value as { dailySleepDTO?: GarminSleep } | null) : null
  const hrvRaw =
    rawHrv.status === 'fulfilled' ? (rawHrv.value as { hrvSummary?: GarminHrv } | null) : null
  const stressRaw =
    rawStress.status === 'fulfilled'
      ? (rawStress.value as { stressValuesArray?: [number, number][] } | null)
      : null
  const bbRaw =
    rawBb.status === 'fulfilled'
      ? (rawBb.value as { bodyBatteryValuesArray?: [number, number][] } | null)
      : null
  const hrRaw =
    rawHr.status === 'fulfilled'
      ? (rawHr.value as { heartRateValues?: [number, number][]; restingHeartRate?: number } | null)
      : null
  const vo2Raw =
    rawVo2.status === 'fulfilled'
      ? (rawVo2.value as { vo2MaxPreciseValue?: number } | null)
      : null

  const stressValues = stressRaw?.stressValuesArray
  const bbValues = bbRaw?.bodyBatteryValuesArray

  const stressObj: GarminSeries | null = stressValues
    ? {
        avg:
          stressValues.length > 0
            ? Math.round(
                stressValues.reduce((s, [, v]) => s + v, 0) / stressValues.length,
              )
            : undefined,
        max:
          stressValues.length > 0
            ? Math.max(...stressValues.map(([, v]) => v))
            : undefined,
        values: stressValues,
      }
    : null

  const bbHigh =
    bbValues && bbValues.length > 0 ? Math.max(...bbValues.map(([, v]) => v)) : undefined
  const bbLow =
    bbValues && bbValues.length > 0 ? Math.min(...bbValues.map(([, v]) => v)) : undefined
  const bbObj: GarminBodyBattery | null = bbValues
    ? { high: bbHigh, low: bbLow, values: bbValues }
    : null

  const hrObj: GarminHeartRate | null = hrRaw
    ? {
        resting: hrRaw.restingHeartRate,
        values: hrRaw.heartRateValues,
      }
    : null

  return {
    summary: summary ?? undefined,
    sleep: sleepRaw?.dailySleepDTO ?? null,
    hrv: hrvRaw?.hrvSummary ?? null,
    stress: stressObj,
    bodyBattery: bbObj,
    heartRate: hrObj,
    vo2max: vo2Raw?.vo2MaxPreciseValue ?? null,
  }
}

/**
 * Fetch wellness data for a range of dates.
 * Makes parallel requests in small batches to avoid flooding Garmin.
 */
export async function fetchWellnessRange(
  dates: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<Record<string, GarminDailyBundle>> {
  const displayName = await fetchAndCacheDisplayName()
  const result: Record<string, GarminDailyBundle> = {}

  const BATCH = 5
  for (let i = 0; i < dates.length; i += BATCH) {
    const batch = dates.slice(i, i + BATCH)
    const bundles = await Promise.all(
      batch.map((d) => fetchOneDayWellness(displayName, d)),
    )
    for (let j = 0; j < batch.length; j++) {
      result[batch[j]] = bundles[j]
    }
    onProgress?.(Math.min(i + BATCH, dates.length), dates.length)
    if (i + BATCH < dates.length) await sleep(200) // gentle rate limiting
  }

  return result
}
