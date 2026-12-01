// GCDC (Garmin Connect Developer Center) OAuth2 token storage.
// Format: GCDC_<uuid>.<uuid>.<base64>.<userId>
// Stored in localStorage — never sent to any server except connectapi.garmin.com.

const GCDC_KEY = 'garmin-gcdc-token'
const DISPLAY_NAME_KEY = 'garmin-display-name'

export const getGcdcToken = (): string => localStorage.getItem(GCDC_KEY) ?? ''
export const setGcdcToken = (v: string): void => localStorage.setItem(GCDC_KEY, v.trim())
export const clearGcdcToken = (): void => {
  localStorage.removeItem(GCDC_KEY)
  localStorage.removeItem(DISPLAY_NAME_KEY)
}
export const hasGcdcToken = (): boolean => getGcdcToken().length > 0

/** Garmin displayName (username) cached from the profile call. */
export const getDisplayName = (): string => localStorage.getItem(DISPLAY_NAME_KEY) ?? ''
export const setDisplayName = (v: string): void =>
  localStorage.setItem(DISPLAY_NAME_KEY, v.trim())

/** Extract the numeric user ID from the GCDC token (last dotted segment). */
export function userIdFromToken(token: string): string | null {
  const stripped = token.startsWith('GCDC_') ? token.slice(5) : token
  const parts = stripped.split('.')
  const last = parts[parts.length - 1]
  return last && /^\d+$/.test(last) ? last : null
}

/** Validate that a string looks like a GCDC token. */
export function isValidGcdcToken(token: string): boolean {
  const t = token.trim()
  if (!t.startsWith('GCDC_')) return false
  const stripped = t.slice(5)
  const parts = stripped.split('.')
  if (parts.length < 4) return false
  const last = parts[parts.length - 1]
  return /^\d+$/.test(last)
}
