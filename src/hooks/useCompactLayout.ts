import { useSyncExternalStore } from 'react'

const layout = window.matchMedia('(max-width: 820px)')

function subscribe(listener: () => void) {
  layout.addEventListener('change', listener)
  return () => layout.removeEventListener('change', listener)
}

export function useCompactLayout() {
  return useSyncExternalStore(subscribe, () => layout.matches)
}
