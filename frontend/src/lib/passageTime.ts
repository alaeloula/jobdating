import { moroccoFormat } from './moroccoTime'

/**
 * Heure de début d'un passage (T-43). Une heure inconnue est enregistrée à minuit avec `start_time_known: false` :
 * elle ne doit JAMAIS être montrée. Tous les écrans passent par ces deux fonctions.
 */
export interface StartTime {
  /** ISO 8601 ; seule la DATE a un sens si `start_time_known` est faux. */
  started_at: string
  /** Absent : réponse gardée en mémoire avant la mise à jour, heure connue. */
  start_time_known?: boolean
}

export const UNKNOWN_TIME = 'Heure non renseignée'

const DATE = moroccoFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })

export function timeKnown(p: StartTime): boolean {
  return p.start_time_known !== false
}

/** Heure seule : « 10:42 » (selon `format`) ou « Heure non renseignée ». */
export function startTime(p: StartTime, format: (iso: string) => string): string {
  return timeKnown(p) ? format(p.started_at) : UNKNOWN_TIME
}

/** Date et heure : « 15/12/2026 10:42 » (selon `format`) ou « 15/12/2026 · heure non renseignée ». */
export function startDateTime(p: StartTime, format: (iso: string) => string): string {
  return timeKnown(p) ? format(p.started_at) : `${DATE.format(new Date(p.started_at))} · heure non renseignée`
}
