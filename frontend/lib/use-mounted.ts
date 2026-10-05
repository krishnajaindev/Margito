'use client'

import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

/**
 * Returns false during SSR and the hydration render, true afterwards.
 * React 19 forbids setState directly inside an effect, so the mount flag is
 * derived with useSyncExternalStore instead of the classic useState/useEffect pair.
 */
export function useMounted() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
}