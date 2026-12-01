import { useQuery } from '@tanstack/react-query'
import { apiRequest } from '../lib/api'

/** État du CV validé de l'apprenant connecté (`GET /me/cv`, T-21) : métadonnées seulement. */
export interface MyCv {
  version: string
  source: 'televerse' | 'plateforme_cme'
  added_at: string
}

/** Cache partagé par « Mon CV » et « Ma journée » (T-40, décision 5). `null` : aucun CV validé. */
export function useMyCv() {
  return useQuery({
    queryKey: ['me', 'cv'],
    queryFn: async () => (await apiRequest<{ data: MyCv | null }>('/me/cv')).data,
  })
}
