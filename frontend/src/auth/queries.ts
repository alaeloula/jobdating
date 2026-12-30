import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ApiError, apiRequest, isStaleSession, nextSessionEpoch } from '../lib/api'
import { clearClientSession, sessionTransition } from './session'
import type { CurrentUser } from './types'

export const meQueryKey = ['auth', 'me'] as const

/** Indique que la session a été perdue en cours d'utilisation (message à l'écran de connexion). */
export const sessionExpiredQueryKey = ['auth', 'session-expired'] as const

/**
 * Indique une déconnexion volontaire : la page quittée n'est pas mémorisée comme
 * « page demandée » (le compte suivant sur le même poste arrive sur son propre accueil).
 */
export const loggedOutQueryKey = ['auth', 'logged-out'] as const

export async function fetchMe(queryClient: QueryClient): Promise<CurrentUser | null> {
  try {
    const response = await apiRequest<{ data: CurrentUser }>('/me', { silent: true })
    return response.data
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null
    }
    // Réponse partie avant un changement de compte (T-49, E-01) : l'identité déjà installée reste, sans erreur
    // (« Le serveur ne répond pas » remplaçait l'écran du nouveau compte).
    const installed = queryClient.getQueryData<CurrentUser | null>(meQueryKey)
    if (isStaleSession(error) && installed !== undefined) return installed
    throw error
  }
}

export function useMe() {
  return useQuery({
    queryKey: meQueryKey,
    queryFn: ({ client }) => fetchMe(client),
    staleTime: Infinity,
    retry: false,
  })
}

export interface LoginInput {
  identifier: string
  password: string
}

export function useLogin() {
  const queryClient = useQueryClient()

  return useMutation({
    // L'envoi contient le mot de passe saisi : il n'est pas conservé dans le cache des
    // mutations une fois l'écran de connexion fermé (revue Codex T-04, contre-revue).
    gcTime: 0,
    // Changement de session à la file : envoi, puis identité installée, avant toute autre transition.
    mutationFn: (input: LoginInput) =>
      sessionTransition(async () => {
        // Nouveau numéro AVANT d'envoyer la connexion : le serveur installe le cookie de la nouvelle session dès
        // les en-têtes de sa réponse ; aucune opération de la session précédente ne peut plus partir avec lui
        // (contre-revue 1 du code T-62, constat 1).
        nextSessionEpoch()
        const response = await apiRequest<{ data: CurrentUser }>('/login', {
          method: 'POST',
          body: input,
          silent: true,
        })
        // Nouvelle identité : toutes les données du compte précédent sont purgées, et ses réponses encore en
        // route ignorées (plan T-62 v1.3, § 3.1). L'utilisateur devient connecté : GuestOnly le dirige alors
        // vers la page demandée ou son accueil (un seul chemin de navigation).
        clearClientSession(queryClient, response.data, false)
        return response.data
      }),
  })
}

export function useLogout() {
  const queryClient = useQueryClient()

  return useMutation({
    gcTime: 0,
    // Changement de session à la file (contre-revue 2 du code T-62, constat 1).
    mutationFn: () =>
      sessionTransition(async () => {
        try {
          await apiRequest<void>('/logout', { method: 'POST', silent: true })
        } catch (error) {
          // 401 : le serveur n'a déjà plus de session, la déconnexion est effective. Toute autre erreur
          // (réseau, serveur) : la session peut être encore ouverte.
          if (!(error instanceof ApiError && error.status === 401)) throw error
        }
        // Uniquement après une déconnexion confirmée par le serveur : aucune donnée de l'utilisateur précédent
        // ne reste en mémoire (requêtes et envois terminés : identifiant, mot de passe, identité renvoyée).
        clearClientSession(queryClient, null, true)
      }),
  })
}
