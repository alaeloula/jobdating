import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

/**
 * Message laissé par l'écran d'entretien au retour (Terminer, Enregistrer, Annuler) : lu UNE fois à l'arrivée,
 * puis retiré de l'historique (pas de nouvel affichage au rechargement). Commun à l'accueil, « Apprenants » et
 * « Mes passages » (revue du code T-33, constat 3).
 */
export function usePassageNotice(): [string | null, (value: string | null) => void] {
  const location = useLocation()
  const navigate = useNavigate()
  const [notice, setNotice] = useState<string | null>(() => {
    const text = (location.state as { passageNotice?: unknown } | null)?.passageNotice
    return typeof text === 'string' ? text : null
  })
  useEffect(() => {
    if ((location.state as { passageNotice?: unknown } | null)?.passageNotice !== undefined) {
      navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
    }
  }, [location, navigate])
  return [notice, setNotice]
}
