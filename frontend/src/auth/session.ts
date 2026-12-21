import type { QueryClient } from '@tanstack/react-query'
import { ApiError, apiRequest, nextSessionEpoch } from '../lib/api'
import { loggedOutQueryKey, meQueryKey, sessionExpiredQueryKey } from './queries'
import type { CurrentUser } from './types'

/**
 * Changements de session À LA FILE (contre-revue 2 du code T-62, constat 1) : connexion, activation,
 * réinitialisation et déconnexion attendent la fin COMPLÈTE de la précédente (réponse et identité installée)
 * avant de partir. La dernière l'emporte ainsi à la fois pour le cookie et pour le compte affiché : une
 * réponse tardive ne peut plus poser le cookie d'un autre compte que celui de l'écran.
 */
let transition: Promise<unknown> = Promise.resolve()

export function sessionTransition<T>(run: () => Promise<T>): Promise<T> {
  const next = transition.then(run, run)
  transition = next.catch(() => undefined)
  return next
}

/**
 * Efface toutes les données du compte précédent côté client : requêtes (sauf les entrées
 * « auth », mises à jour pour que les écrans abonnés le voient) et envois terminés.
 * Utilisé après une déconnexion, et quand l'identité change (activation, décision B du 17/11/2026).
 */
export function clearClientSession(queryClient: QueryClient, nextUser: CurrentUser | null, loggedOut: boolean): void {
  // Nouvelle session : toute réponse encore en route de l'ancienne est ignorée (plan T-62 v1.3, § 3.1).
  nextSessionEpoch()
  const previous = { predicate: (query: { queryKey: readonly unknown[] }) => query.queryKey[0] !== 'auth' }
  void queryClient.cancelQueries(previous)
  queryClient.removeQueries(previous)
  const mutations = queryClient.getMutationCache()
  mutations
    .getAll()
    .filter((mutation) => mutation.state.status !== 'pending')
    .forEach((mutation) => mutations.remove(mutation))
  queryClient.setQueryData(sessionExpiredQueryKey, false)
  queryClient.setQueryData(loggedOutQueryKey, loggedOut)
  queryClient.setQueryData(meQueryKey, nextUser)
}

/**
 * Déconnexion du compte présent sur ce navigateur avant d'utiliser un lien destiné à un autre
 * compte (décision B). Une session déjà fermée (401) compte comme une déconnexion réussie.
 */
export async function logoutOtherAccount(queryClient: QueryClient): Promise<void> {
  try {
    await apiRequest<void>('/logout', { method: 'POST', silent: true })
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error
  }
  clearClientSession(queryClient, null, false)
}
