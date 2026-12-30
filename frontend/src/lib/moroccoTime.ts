/**
 * Dates et heures du Maroc (T-49, E-30). SEUL module qui connaît le fuseau : tous les écrans passent par lui.
 *
 * Le Maroc est à UTC+0 toute l'année depuis le 20/09/2026 à 01:00 UTC. Un navigateur dont la liste des fuseaux est
 * plus ancienne ajouterait une heure : à partir de cet instant, le calcul se fait en UTC, sans cette liste. Avant,
 * les anciennes règles (UTC+1, UTC+0 pendant le ramadan) sont connues de tous les navigateurs.
 *
 * Si le Maroc change encore d'heure, `moroccoTime.test.ts` échoue dès que Node le sait : adapter ce module.
 */
const ZONE = 'Africa/Casablanca'
export const UTC_SINCE = Date.UTC(2026, 8, 20, 1)

export interface MoroccoFormat {
  format: (at: Date | number) => string
  formatToParts: (at: Date | number) => Intl.DateTimeFormatPart[]
}

export function moroccoFormat(locale: string, options: Omit<Intl.DateTimeFormatOptions, 'timeZone'>): MoroccoFormat {
  const before = new Intl.DateTimeFormat(locale, { ...options, timeZone: ZONE })
  const since = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' })
  const of = (at: Date | number) => (Number(at) >= UTC_SINCE ? since : before)
  return { format: (at) => of(at).format(at), formatToParts: (at) => of(at).formatToParts(at) }
}
