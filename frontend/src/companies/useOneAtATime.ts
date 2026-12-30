import { useCallback, useRef, useState } from 'react'

export type RunOne = (operation: () => Promise<void>, label?: string) => Promise<void>

/**
 * Une seule opération à la fois sur la page Entreprises (contre-revue 2 T-49, constats 1, 2 et 5) : ses réponses ne
 * peuvent ni se croiser, ni arriver après la fermeture du formulaire envoyé. `busy` désactive les commandes ;
 * `label` est affiché pendant l'attente. La référence bloque un double clic avant même le nouvel affichage.
 */
export function useOneAtATime(): { busy: boolean; label: string | null; run: RunOne } {
  const running = useRef(false)
  const [current, setCurrent] = useState<{ label: string | null } | null>(null)
  const run = useCallback<RunOne>(async (operation, label) => {
    if (running.current) return
    running.current = true
    setCurrent({ label: label ?? null })
    try {
      await operation()
    } finally {
      running.current = false
      setCurrent(null)
    }
  }, [])
  return { busy: current !== null, label: current?.label ?? null, run }
}
