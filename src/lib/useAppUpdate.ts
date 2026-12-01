import { useCallback, useEffect, useRef, useState } from 'react'

declare const __BUILD_AT__: number

/** The build timestamp embedded into this bundle at compile time. */
export const CURRENT_BUILD_AT: number =
  typeof __BUILD_AT__ !== 'undefined' ? __BUILD_AT__ : 0

const CHECK_INTERVAL_MS = 5 * 60 * 1000 // check every 5 min in background

/** Fetch /training/version.json to see if a newer build is deployed. */
async function fetchRemoteBuildAt(): Promise<number | null> {
  try {
    const res = await fetch('/training/version.json', {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    })
    if (!res.ok) return null
    const json = (await res.json()) as { buildAt?: number }
    return typeof json.buildAt === 'number' ? json.buildAt : null
  } catch {
    return null
  }
}

/** Clear all service worker caches and reload the page. */
export async function forceReload(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration()
      if (reg) {
        await reg.update()
        if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' })
      }
    }
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map((k) => caches.delete(k)))
    }
  } catch {
    // best-effort — reload regardless
  }
  window.location.reload()
}

/** Polls for a newer deployed build; returns whether an update is available. */
export function useAppUpdate(): {
  hasUpdate: boolean
  checking: boolean
  checkAndReload: () => Promise<void>
} {
  const [hasUpdate, setHasUpdate] = useState(false)
  const [checking, setChecking] = useState(false)
  const mounted = useRef(true)

  const check = useCallback(async (): Promise<boolean> => {
    if (CURRENT_BUILD_AT === 0) return false // dev build, skip
    const remote = await fetchRemoteBuildAt()
    if (!mounted.current) return false
    if (remote !== null && remote > CURRENT_BUILD_AT) {
      setHasUpdate(true)
      return true
    }
    return false
  }, [])

  // background poll
  useEffect(() => {
    mounted.current = true
    void check()
    const id = setInterval(() => void check(), CHECK_INTERVAL_MS)
    return () => {
      mounted.current = false
      clearInterval(id)
    }
  }, [check])

  const checkAndReload = useCallback(async () => {
    setChecking(true)
    await check()
    await forceReload()
  }, [check])

  return { hasUpdate, checking, checkAndReload }
}
