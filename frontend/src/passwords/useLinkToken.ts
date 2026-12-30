import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { ApiError, apiRequest, isStaleSession } from '../lib/api'

export type LinkStatus = 'checking' | 'valid' | 'invalid' | 'missing' | 'error'

interface LinkState {
  /** Numéro du lien reçu : change à chaque nouveau fragment, même identique au précédent. */
  id: number
  token: string | null
  status: LinkStatus
  firstName: string | null
}

export interface LinkToken extends LinkState {
  /** Refus du serveur (410) pour le jeton ENVOYÉ : sans effet si un nouveau lien l'a remplacé entre-temps. */
  invalidate: (used: string) => void
  clear: () => void
  /** Faux dès qu'un nouveau lien a remplacé celui-ci, ou que la page est quittée. */
  isCurrent: (id: number) => boolean
}

/**
 * Jeton d'un lien reçu par e-mail (plan T-05 v3, section 3).
 *
 * - Le jeton arrive après « # » : il n'est jamais envoyé au serveur dans une adresse.
 * - Il est gardé UNIQUEMENT dans l'état de ce composant, puis retiré de la barre d'adresse (navigation interne du
 *   routeur, l'historique reste cohérent).
 * - Un nouveau lien ouvert dans le même onglet ne recharge pas la page : chaque nouveau fragment remplace le
 *   précédent et sa vérification en cours (T-49, E-03). La page repart de zéro grâce à `id`.
 * - Conservé après une erreur récupérable (422, 429, réseau) ; effacé au succès, après un lien
 *   invalide (410) et au départ de la page. Aucun stockage navigateur, aucun cache TanStack :
 *   un rechargement le perd (message « Ouvrez à nouveau le lien reçu par e-mail. »).
 */
export function useLinkToken(checkPath: '/activation/check' | '/password/reset/check'): LinkToken {
  const location = useLocation()
  const navigate = useNavigate()
  const fragment = location.hash.length > 1 ? location.hash.slice(1) : null
  const [link, setLink] = useState<LinkState>({ id: 0, token: fragment, status: fragment ? 'checking' : 'missing', firstName: null })
  // Dernier fragment vu dans l'adresse (vide une fois retiré).
  const [seen, setSeen] = useState(fragment)
  if (seen !== fragment) {
    setSeen(fragment)
    if (fragment) setLink((l) => ({ id: l.id + 1, token: fragment, status: 'checking', firstName: null }))
  }

  // Retire le jeton de l'adresse dès l'ouverture.
  useEffect(() => {
    if (location.hash) {
      navigate({ pathname: location.pathname, search: location.search }, { replace: true })
    }
  }, [location.hash, location.pathname, location.search, navigate])

  /** Vérifications reprises parce que la session a changé pendant l'attente. */
  const [restarts, setRestarts] = useState(0)
  const { id, token, status } = link
  const toCheck = status === 'checking' ? token : null
  useEffect(() => {
    if (!toCheck) return
    let active = true
    // Un nouveau lien annule cette vérification : sa réponse tardive est ignorée.
    const settle = (next: Partial<LinkState>) => {
      if (active) setLink((l) => ({ ...l, ...next }))
    }
    apiRequest<{ data: { first_name?: string } }>(checkPath, { method: 'POST', body: { token: toCheck }, silent: true })
      .then((response) => settle({ firstName: response.data.first_name ?? null, status: 'valid' }))
      .catch((error: unknown) => {
        // Envoi de l'ancien lien réussi entre-temps : session changée, ce lien-ci est vérifié de nouveau (revue, constat 2).
        if (isStaleSession(error)) {
          if (active) setRestarts((n) => n + 1)
          return
        }
        settle(error instanceof ApiError && error.status === 410 ? { token: null, status: 'invalid' } : { status: 'error' })
      })
    return () => {
      active = false
    }
  }, [checkPath, id, restarts, toCheck])

  const shown = useRef<number | null>(null)
  useEffect(() => {
    shown.current = id
    return () => {
      shown.current = null
    }
  }, [id])
  const isCurrent = useCallback((of: number) => shown.current === of, [])

  // Au départ de la page, l'état du composant (donc le jeton) disparaît avec lui.

  return {
    ...link,
    invalidate: (used) => setLink((l) => (l.token === used ? { ...l, token: null, status: 'invalid' } : l)),
    clear: () => setLink((l) => ({ ...l, token: null })),
    isCurrent,
  }
}
