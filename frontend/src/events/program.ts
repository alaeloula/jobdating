import { useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest } from '../lib/api'
import type { EventStatus } from './api'

/** Créneau du programme (ADM-08, T-15). Heures « HH:MM » sans date : celle de l'événement. */
export interface ProgramItem {
  id: number
  starts_at: string
  ends_at: string
  label: string
  description: string | null
  room: string | null
  speakers: string | null
}

export interface ProgramView {
  event: { id: number; name: string; date: string; location: string; status: EventStatus; is_current: boolean; archived: boolean }
  items: ProgramItem[]
}

export interface ProgramInput {
  starts_at: string
  ends_at: string
  label: string
  description: string | null
  room: string | null
  speakers: string | null
}

const programKey = ['program'] as const

/** Programme d'un événement (administrateur). Clé propre à l'événement : jamais les créneaux de A affichés pour B. */
export function useEventProgram(eventId: number | null) {
  return useQuery({
    queryKey: [...programKey, 'event', eventId],
    queryFn: async () => (await apiRequest<{ data: ProgramView }>(`/events/${eventId}/program`)).data,
    enabled: eventId !== null,
  })
}

/** Programme de l'événement courant (page « Programme » de la CME et de la Direction), ou null. */
export function useCurrentProgram() {
  return useQuery({
    queryKey: [...programKey, 'current'],
    queryFn: async () => (await apiRequest<{ data: ProgramView | null }>('/events/current/program')).data,
  })
}

/**
 * Après une écriture : toutes les lectures du programme (administration, courant) et les vues des
 * participants. Les échecs de relecture restent dans l'état des requêtes : ils ne rendent pas l'écriture fausse.
 */
export function useRefreshProgram() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: programKey }),
      // L'événement aussi (archivé entre-temps ?) : la liste de l'administrateur passe en lecture seule (revue du code, constat 1).
      queryClient.invalidateQueries({ queryKey: ['events'] }),
      queryClient.invalidateQueries({ queryKey: ['me', 'learner-event'] }),
      queryClient.invalidateQueries({ queryKey: ['me', 'company-event'] }),
    ])
}

export async function createProgramItem(eventId: number, body: ProgramInput) {
  return (await apiRequest<{ data: ProgramItem }>(`/events/${eventId}/program`, { method: 'POST', body })).data
}

export async function updateProgramItem(eventId: number, itemId: number, body: ProgramInput) {
  return (await apiRequest<{ data: ProgramItem }>(`/events/${eventId}/program/${itemId}`, { method: 'PATCH', body })).data
}

export async function deleteProgramItem(eventId: number, itemId: number) {
  await apiRequest(`/events/${eventId}/program/${itemId}`, { method: 'DELETE' })
}
