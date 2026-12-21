import { useEffect, useRef } from 'react'
import { ApiError } from './api'
import { isEditing, onEditingChange } from './editing'

/** Période de l'actualisation automatique (DECISIONS 16/12). */
export const AUTO_REFRESH_MS = 60_000

/**
 * Issue d'une relecture : `stop` après un 401 ou un 403 (session ou droit perdus : plus aucune échéance) ;
 * `pending` pour un cycle en plusieurs étapes interrompu (onglet caché, saisie) : il reprend UNE fois au retour.
 */
export type RefreshOutcome = 'ok' | 'stop' | 'pending'

/** Résultats de `refetch` (qui résout sans lever d'exception) : un 401 / 403 arrête la minuterie. */
export function outcomeOf(results: { error: unknown }[]): RefreshOutcome {
  return results.some((r) => r.error instanceof ApiError && (r.error.status === 401 || r.error.status === 403)) ? 'stop' : 'ok'
}

/**
 * Actualisation automatique d'un écran (plan T-62 v1.3, § 3.2) : UN contrôle pour l'échéance et le retour
 * sur l'onglet.
 * - échéance : 60 s après la dernière relecture (ou l'ouverture de l'écran) ; relecture si l'onglet est
 *   visible, aucune saisie en cours et aucune relecture déjà en vol ;
 * - onglet caché : rien ; au retour, relecture immédiate si la dernière date de plus de 60 s, sinon
 *   reprise de la minuterie pour le temps restant ;
 * - saisie en cours à l'échéance : relecture reportée, faite dès la fin de la saisie ;
 * - `stop` (401 / 403), `enabled` faux ou écran démonté : plus aucune relecture.
 * `refresh` relit les seules lectures principales de l'écran ; les requêtes concernées n'ont ni nouvelle
 * tentative interne, ni relecture au retour de la fenêtre ou du réseau (aucun chemin hors de ce contrôle).
 */
export function useAutoRefresh({ refresh, enabled }: { refresh: () => Promise<RefreshOutcome>; enabled: boolean }): void {
  const refreshRef = useRef(refresh)
  useEffect(() => {
    refreshRef.current = refresh
  })

  useEffect(() => {
    if (!enabled) return
    let alive = true
    let stopped = false
    let inFlight = false
    let pending = false
    let last = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined

    const schedule = (delay: number) => {
      if (timer !== undefined) clearTimeout(timer)
      timer = setTimeout(attempt, Math.max(0, delay))
    }
    const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

    function attempt(): void {
      timer = undefined
      if (!alive || stopped || inFlight) return
      if (hidden() || isEditing()) {
        pending = true
        return
      }
      pending = false
      inFlight = true
      last = Date.now()
      void refreshRef.current().then(
        (outcome) => done(outcome),
        () => done('ok'),
      )
    }
    function done(outcome: RefreshOutcome): void {
      inFlight = false
      if (!alive) return
      if (outcome === 'stop') {
        stopped = true
        return
      }
      if (outcome === 'pending') {
        pending = true
        if (!hidden() && !isEditing()) attempt()
        return
      }
      schedule(AUTO_REFRESH_MS)
    }

    const onVisibility = () => {
      if (!alive || stopped || inFlight) return
      if (hidden()) {
        if (timer !== undefined) clearTimeout(timer)
        timer = undefined
        return
      }
      const elapsed = Date.now() - last
      if (elapsed >= AUTO_REFRESH_MS || pending) attempt()
      else schedule(AUTO_REFRESH_MS - elapsed)
    }
    const offEditing = onEditingChange(() => {
      if (alive && pending && !inFlight && !stopped && !isEditing() && !hidden()) attempt()
    })

    document.addEventListener('visibilitychange', onVisibility)
    schedule(AUTO_REFRESH_MS)
    return () => {
      alive = false
      if (timer !== undefined) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      offEditing()
    }
  }, [enabled])
}
