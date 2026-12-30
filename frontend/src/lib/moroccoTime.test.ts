import { afterEach, describe, expect, it, vi } from 'vitest'

const sources = import.meta.glob<string>('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })

const RealFormat = Intl.DateTimeFormat

/** Navigateur ancien : sa liste des fuseaux garde le Maroc à UTC+1. */
function outdatedBrowser() {
  vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (locale?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
    return new RealFormat(locale, options?.timeZone === 'Africa/Casablanca' ? { ...options, timeZone: 'Etc/GMT-1' } : options)
  } as never)
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetModules()
})

const full = { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' } as const

describe('heure du Maroc (T-49, E-30)', () => {
  it('navigateur ancien : janvier 2027 juste, juillet 2026 inchangé, changement à l’instant exact', async () => {
    outdatedBrowser()
    const { moroccoFormat } = await import('./moroccoTime')
    const f = moroccoFormat('fr-FR', full)
    expect(f.format(new Date('2027-01-15T10:42:00Z'))).toBe('15/01/2027 10:42')
    expect(f.format(new Date('2027-01-15T23:30:00Z'))).toBe('15/01/2027 23:30')
    expect(f.format(new Date('2026-07-15T10:42:00Z'))).toBe('15/07/2026 11:42')
    expect(f.format(new Date('2026-09-20T00:59:00Z'))).toBe('20/09/2026 01:59')
    expect(f.format(Date.parse('2026-09-20T01:00:00Z'))).toBe('20/09/2026 01:00')
    expect(f.formatToParts(new Date('2027-01-15T10:42:00Z')).find((p) => p.type === 'hour')?.value).toBe('10')
  })

  it('navigateur ancien : heures des écrans entreprise, apprenant, suivi et messages', async () => {
    outdatedBrowser()
    const at = '2027-01-15T10:42:00Z'
    const [{ hhmm }, { meetingTime }, { dateTime, shortDateTime }, { formatMoment }, { formatDate }] = await Promise.all([
      import('../companies/passagesApi'),
      import('../learner/passagesApi'),
      import('../followups/api'),
      import('../agreements/api'),
      import('../cv/api'),
    ])
    expect(hhmm(at)).toBe('10:42')
    expect(meetingTime(at)).toBe('15/01/2027 à 10:42')
    expect(dateTime(at)).toBe('15/01/2027 10:42')
    expect(shortDateTime(at)).toBe('15/01 10:42')
    expect(formatMoment(at, '2027-01-15')).toBe('à 10:42')
    expect(formatDate('2027-01-15T23:30:00Z')).toBe('15/01/2027')
  })

  // Échoue si le Maroc change encore d'heure et que Node le sait : adapter `moroccoTime.ts`.
  it('accord avec la liste des fuseaux de Node, de l’année 2026 aux 12 prochains mois', async () => {
    const { moroccoFormat } = await import('./moroccoTime')
    const mine = moroccoFormat('fr-FR', full)
    const node = new RealFormat('fr-FR', { ...full, timeZone: 'Africa/Casablanca' })
    const end = Date.now() + 366 * 86_400_000
    const wrong: string[] = []
    for (let at = Date.UTC(2026, 0, 1, 12); at < end; at += 86_400_000) if (mine.format(at) !== node.format(at)) wrong.push(new Date(at).toISOString())
    expect(wrong).toEqual([])
  })

  it('aucun autre fichier de l’application ne nomme le fuseau', () => {
    const others = Object.entries(sources).filter(([path, text]) => !/moroccoTime|\.test\.tsx?$/.test(path) && text.includes('Africa/Casablanca'))
    expect(Object.keys(sources).length).toBeGreaterThan(100)
    expect(others.map(([path]) => path)).toEqual([])
  })
})
