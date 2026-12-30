import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import { useEffect } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import { meQueryKey } from '../auth/queries'
import { clearClientSession } from '../auth/session'
import type { CurrentUser, RoleName } from '../auth/types'
import type { LearnerDay } from '../events/api'
import { applyFilters, readMetFilter } from './companyFilters'
import { civilDate, meetingTime, type LearnerPassageGroup } from './passagesApi'

/**
 * « Mes passages » et « Rencontrée » de l'apprenant (T-40b, plan v1.2, § 3.3). Données fictives ; API simulée.
 * La page n'affiche que les champs de la liste blanche, même si la réponse en contenait d'autres par erreur.
 */

function learner(id: number, firstName: string): CurrentUser {
  return {
    id, first_name: firstName, last_name: 'Fictive', email: `${firstName.toLowerCase()}@example.test`, username: null,
    role: 'apprenant', role_label: 'Apprenant', permissions: ['cv.view', 'program.view', 'companies.view'], home: '/ma-journee',
  }
}
const A = learner(7, 'Yasmine')
const B = learner(8, 'Salma')

type Company = LearnerDay['companies'][number]
function company(id: number, name: string, extra: Partial<Company> = {}): Company {
  return { id, name, sector: null, floor: null, table_label: null, suggested: false, reasons: { filiere: null, competences: [] }, met: false, ...extra }
}
function day(companies: Company[]): LearnerDay {
  return { event: { id: 1, name: 'JobDating 2026/2027', date: '2026-12-15', location: 'Campus Fictif', description: null, status: 'a_venir' }, companies, program: [] }
}

/** Historique fictif : deux événements, le plus récent d'abord, comme le serveur les envoie. */
const HISTORY: LearnerPassageGroup[] = [
  {
    event: { id: 2, name: 'JobDating 2026/2027', date: '2026-12-15' },
    passages: [
      { id: 12, started_at: '2026-12-15T10:20:00+00:00', rank: 2, company: { id: 1, name: 'Acme Fictive', has_logo: false } },
      { id: 11, started_at: '2026-12-15T09:05:00+00:00', rank: 1, company: { id: 2, name: 'Nova Solutions Démo', has_logo: false } },
    ],
  },
  {
    event: { id: 1, name: 'JobDating 2025/2026', date: '2025-12-10' },
    passages: [{ id: 3, started_at: '2025-12-10T13:15:00+00:00', rank: 1, company: { id: 1, name: 'Acme Fictive', has_logo: false } }],
  },
]

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
function held() {
  let resolve: (r: Response) => void = () => undefined
  const promise = new Promise<Response>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

type Answer = () => Response | Promise<Response>

/** Faux réseau : `me` d'après le compte courant ; les autres réponses viennent de `answers` (dans l'ordre des appels). */
function mockApi(answers: Partial<Record<'passages' | 'event', Answer[]>>, me: () => CurrentUser = () => A) {
  const calls: string[] = []
  const queues = { passages: [...(answers.passages ?? [])], event: [...(answers.event ?? [])] }
  const next = (key: 'passages' | 'event') => {
    const answer = queues[key].length > 1 ? queues[key].shift() : queues[key][0]
    if (!answer) throw new Error(`Aucune réponse prévue : ${key}`)
    return answer()
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (url === '/api/v1/me') return json(200, { data: me() })
      if (url === '/api/v1/me/learner-passages') return next('passages')
      if (url === '/api/v1/me/learner-event') return next('event')
      if (url === '/api/v1/me/cv') return json(200, { data: null })
      throw new Error(`Appel inattendu : ${url}`)
    }),
  )
  return calls
}

let location = ''
function LocationProbe() {
  const current = useLocation()
  useEffect(() => {
    location = `${current.pathname}${current.search}`
  }, [current])
  return null
}

function renderAt(path: string, user: CurrentUser = A, retry: number | false = false) {
  // `retry` : nouveaux essais automatiques comme dans l'application (sans attente, pour le test).
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry, retryDelay: 0 } } })
  queryClient.setQueryData(meQueryKey, user)
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return queryClient
}

function rows(): string[] {
  return screen.getAllByRole('region').flatMap((region) =>
    within(region)
      .queryAllByRole('listitem')
      .map((li) => li.textContent ?? ''),
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('Formats (fonctions)', () => {
  it('heure du Maroc quel que soit le fuseau du navigateur ; date civile de l’événement sans conversion', async () => {
    // Décalage du Maroc d'après la base des fuseaux (identique côté PHP) : UTC+1 le 10/12/2025, UTC+0 le 15/12/2026.
    // 23:30 UTC le 09/12/2025 = 00:30 le 10 au Maroc, mais 18:30 le 09 à New York et 13:30 le 10 à Kiritimati.
    for (const tz of ['America/New_York', 'Pacific/Kiritimati']) {
      vi.stubEnv('TZ', tz)
      expect(new Date('2025-12-09T23:30:00Z').getDate()).toBe(tz === 'America/New_York' ? 9 : 10)
      // Module rechargé APRÈS le changement de fuseau : un formateur créé sans fuseau prendrait celui-ci.
      vi.resetModules()
      const fresh = await import('./passagesApi')
      expect(fresh.meetingTime('2025-12-09T23:30:00+00:00')).toBe('10/12/2025 à 00:30')
      expect(fresh.meetingTime('2026-12-15T00:30:00+00:00')).toBe('15/12/2026 à 00:30')
      expect(fresh.civilDate('2026-12-14')).toBe('14/12/2026')
    }
    expect(meetingTime('2026-12-15T00:30:00+00:00')).toBe('15/12/2026 à 00:30')
    expect(civilDate('2026-12-14')).toBe('14/12/2026')
  })

  it('filtre « Rencontre » : oui, non, valeur inconnue = toutes ; cumul avec les autres filtres', () => {
    const list = [company(1, 'Acme Fictive', { met: true, sector: 'Banque' }), company(2, 'Nova Démo', { sector: 'Banque' }), company(3, 'Atlas Démo', { met: true })]
    expect(readMetFilter('oui')).toBe('oui')
    expect(readMetFilter('non')).toBe('non')
    expect(readMetFilter('OUI')).toBe('')
    expect(readMetFilter(null)).toBe('')
    const names = (met: '' | 'oui' | 'non', sector = '') => applyFilters(list, { q: '', sector, floor: '', met }).map((c) => c.id)
    expect(names('oui')).toEqual([1, 3])
    expect(names('non')).toEqual([2])
    expect(names('')).toEqual([1, 2, 3])
    expect(names('oui', 's:banque')).toEqual([1])
  })
})

describe('« Mes passages » (T-40b)', () => {
  it('liste groupée par événement, ordre du serveur, rang, heure ; aucun texte d’évaluation même si la réponse en contenait', async () => {
    const polluted = structuredClone(HISTORY) as unknown as Record<string, unknown>[]
    // Champs interdits ajoutés par erreur : la page ne doit jamais les afficher.
    Object.assign((polluted[0].passages as Record<string, unknown>[])[0], { status: 'evalue', status_label: 'Évalué', outcome: 'Adéquat', comment: 'Commentaire fictif', ended_at: '2026-12-15T10:40:00+00:00' })
    mockApi({ passages: [() => json(200, { data: polluted })] })
    renderAt('/ma-journee/passages')

    expect(await screen.findByRole('heading', { name: 'Mes passages' })).toBeInTheDocument()
    const groups = await screen.findAllByRole('region')
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['JobDating 2026/2027, 15/12/2026', 'JobDating 2025/2026, 10/12/2025'])
    expect(rows()).toEqual(['AFAcme Fictive15/12/2026 à 10:202e passage', 'NSNova Solutions Démo15/12/2026 à 09:05', 'AFAcme Fictive10/12/2025 à 14:15'])
    const text = document.body.textContent ?? ''
    for (const forbidden of ['Évalué', 'évaluer', 'Adéquat', 'adéquat', 'Retenu', 'retenu', 'Commentaire', 'evalue', '10:40']) expect(text).not.toContain(forbidden)
  })

  it('aucun passage : message et lien vers « Entreprises »', async () => {
    mockApi({ passages: [() => json(200, { data: [] })], event: [() => json(200, { data: day([]) })] })
    renderAt('/ma-journee/passages')
    expect(await screen.findByText('Vous n’avez encore rencontré aucune entreprise.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: 'Voir les entreprises présentes' }))
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises'))
  })

  it('chargement puis erreur : message et « Réessayer », qui relit la liste', async () => {
    const first = held()
    mockApi({ passages: [() => first.promise, () => json(200, { data: HISTORY })] })
    renderAt('/ma-journee/passages')
    expect(await screen.findByRole('status', { name: 'Chargement…' })).toBeInTheDocument()
    first.resolve(json(500, { message: 'Erreur.' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Vos passages n’ont pas pu être chargés.')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('Nova Solutions Démo')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['vide', [] as LearnerPassageGroup[]],
    ['rempli', HISTORY],
  ])('revue du code, constat 1 : relecture en échec au retour sur l’historique (cache %s) → signalée, avec « Réessayer »', async (kind, cached) => {
    mockApi({
      passages: [() => json(200, { data: cached }), () => json(503, { message: 'Indisponible.' }), () => json(200, { data: HISTORY })],
      event: [() => json(200, { data: day([]) })],
    })
    renderAt('/ma-journee/passages')
    const nav = () => within(screen.getByRole('navigation', { name: 'Navigation principale' }))
    if (kind === 'vide') await screen.findByText('Vous n’avez encore rencontré aucune entreprise.')
    else await screen.findByText('Nova Solutions Démo')
    fireEvent.click(nav().getByRole('link', { name: 'Entreprises' }))
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises'))
    fireEvent.click(nav().getByRole('link', { name: 'Mes passages' }))

    const alert = await screen.findByRole('alert')
    if (kind === 'vide') {
      expect(alert).toHaveTextContent('Vos passages n’ont pas pu être chargés.')
      expect(screen.queryByText('Vous n’avez encore rencontré aucune entreprise.')).not.toBeInTheDocument()
    } else {
      expect(alert).toHaveTextContent('Actualisation impossible : vous voyez les dernières informations connues')
      expect(screen.getByText('Nova Solutions Démo')).toBeInTheDocument()
    }
    fireEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(screen.getByText('Nova Solutions Démo')).toBeInTheDocument()
  })

  it('contre-revue 1, constat 1 : liste vide connue, relecture puis essai automatique en cours → chargement, jamais « aucune entreprise »', async () => {
    const reread = held()
    const retried = held()
    mockApi({
      passages: [() => json(200, { data: [] }), () => reread.promise, () => retried.promise],
      event: [() => json(200, { data: day([]) })],
    })
    renderAt('/ma-journee/passages', A, 1)
    const nav = () => within(screen.getByRole('navigation', { name: 'Navigation principale' }))
    await screen.findByText('Vous n’avez encore rencontré aucune entreprise.')
    fireEvent.click(nav().getByRole('link', { name: 'Entreprises' }))
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises'))
    fireEvent.click(nav().getByRole('link', { name: 'Mes passages' }))

    // Relecture retenue : chargement, pas l'ancien résultat vide.
    expect(await screen.findByRole('status', { name: 'Chargement…' })).toBeInTheDocument()
    expect(screen.queryByText('Vous n’avez encore rencontré aucune entreprise.')).not.toBeInTheDocument()
    // Premier 503 : l'essai automatique part, toujours en chargement.
    await act(async () => {
      reread.resolve(json(503, { message: 'Indisponible.' }))
      await reread.promise
    })
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.filter(([u]) => String(u) === '/api/v1/me/learner-passages')).toHaveLength(3))
    expect(screen.getByRole('status', { name: 'Chargement…' })).toBeInTheDocument()
    expect(screen.queryByText('Vous n’avez encore rencontré aucune entreprise.')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    retried.resolve(json(200, { data: HISTORY }))
    expect(await screen.findByText('Nova Solutions Démo')).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: 'Chargement…' })).not.toBeInTheDocument()
  })

  it.each([
    ['vide', [] as LearnerPassageGroup[]],
    ['rempli', HISTORY],
  ])('contre-revue 1, constat 1 : « Réessayer » désactivé pendant le nouvel essai (cache %s) ; un seul envoi', async (kind, cached) => {
    const retry = held()
    mockApi({
      passages: [() => json(200, { data: cached }), () => json(503, { message: 'Indisponible.' }), () => retry.promise],
      event: [() => json(200, { data: day([]) })],
    })
    renderAt('/ma-journee/passages')
    const nav = () => within(screen.getByRole('navigation', { name: 'Navigation principale' }))
    await screen.findByRole('heading', { name: 'Mes passages' })
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Chargement…' })).not.toBeInTheDocument())
    fireEvent.click(nav().getByRole('link', { name: 'Entreprises' }))
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises'))
    fireEvent.click(nav().getByRole('link', { name: 'Mes passages' }))
    const alert = await screen.findByRole('alert')
    const calls = () => vi.mocked(fetch).mock.calls.filter(([u]) => String(u) === '/api/v1/me/learner-passages').length
    expect(calls()).toBe(2)

    fireEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }))
    const busy = await within(alert).findByRole('button', { name: 'Nouvel essai…' })
    expect(busy).toBeDisabled()
    fireEvent.click(busy)
    expect(calls()).toBe(3)
    if (kind === 'vide') expect(screen.queryByText('Vous n’avez encore rencontré aucune entreprise.')).not.toBeInTheDocument()
    else expect(screen.getByText('Nova Solutions Démo')).toBeInTheDocument()

    retry.resolve(json(200, { data: HISTORY }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(screen.getByText('Nova Solutions Démo')).toBeInTheDocument()
    expect(calls()).toBe(3)
  })

  it.each([
    ['vide', [] as LearnerPassageGroup[]],
    ['rempli', HISTORY],
  ])('contre-revue 2, constat 1 : retour hors connexion (cache %s) → lecture en pause signalée, jamais « aucune entreprise » ; reprise au retour du réseau', async (kind, cached) => {
    const later: LearnerPassageGroup[] = [{ event: HISTORY[0].event, passages: [{ id: 30, started_at: '2026-12-15T11:45:00+00:00', rank: 1, company: { id: 30, name: 'Nouvelle Rencontre Fictive', has_logo: false } }] }]
    const calls = mockApi({ passages: [() => json(200, { data: cached }), () => json(200, { data: later })], event: [() => json(200, { data: day([]) })] })
    const passagesCalls = () => calls.filter((u) => u === '/api/v1/me/learner-passages').length
    renderAt('/ma-journee/passages')
    const nav = () => within(screen.getByRole('navigation', { name: 'Navigation principale' }))
    if (kind === 'vide') await screen.findByText('Vous n’avez encore rencontré aucune entreprise.')
    else await screen.findByText('Nova Solutions Démo')
    fireEvent.click(nav().getByRole('link', { name: 'Entreprises' }))
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises'))
    try {
      act(() => onlineManager.setOnline(false))
      fireEvent.click(nav().getByRole('link', { name: 'Mes passages' }))
      await screen.findByRole('heading', { name: 'Mes passages' })
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50))
      })
      expect(passagesCalls()).toBe(1)
      expect(screen.queryByText('Vous n’avez encore rencontré aucune entreprise.')).not.toBeInTheDocument()
      if (kind === 'vide') {
        expect(screen.getByRole('status')).toHaveTextContent('En attente du réseau : vos passages seront chargés au retour de la connexion.')
      } else {
        expect(screen.getByRole('status')).toHaveTextContent('Hors connexion : vous voyez les dernières informations connues')
        expect(screen.getByText('Nova Solutions Démo')).toBeInTheDocument()
      }
      act(() => onlineManager.setOnline(true))
      expect(await screen.findByText('Nouvelle Rencontre Fictive')).toBeInTheDocument()
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(passagesCalls()).toBe(2)
    } finally {
      onlineManager.setOnline(true)
    }
  })

  it.each(['aucune donnée', 'liste vide connue'])('contre-revue 2, constat 1 : « Réessayer » demandé hors connexion (%s) → en attente, un seul envoi au retour du réseau', async (kind) => {
    const fail = () => json(503, { message: 'Indisponible.' })
    const calls = mockApi({
      passages: kind === 'aucune donnée' ? [fail, () => json(200, { data: HISTORY })] : [() => json(200, { data: [] }), fail, () => json(200, { data: HISTORY })],
      event: [() => json(200, { data: day([]) })],
    })
    const passagesCalls = () => calls.filter((u) => u === '/api/v1/me/learner-passages').length
    renderAt('/ma-journee/passages')
    const nav = () => within(screen.getByRole('navigation', { name: 'Navigation principale' }))
    if (kind === 'liste vide connue') {
      await screen.findByText('Vous n’avez encore rencontré aucune entreprise.')
      fireEvent.click(nav().getByRole('link', { name: 'Entreprises' }))
      await waitFor(() => expect(location).toBe('/ma-journee/entreprises'))
      fireEvent.click(nav().getByRole('link', { name: 'Mes passages' }))
    }
    const alert = await screen.findByRole('alert')
    const before = passagesCalls()
    try {
      act(() => onlineManager.setOnline(false))
      fireEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }))
      if (kind === 'aucune donnée') {
        // Sans donnée reçue, le nouvel essai repart du chargement initial : attente du réseau signalée, plus de bouton.
        expect(await screen.findByRole('status')).toHaveTextContent('En attente du réseau : vos passages seront chargés au retour de la connexion.')
        expect(screen.queryByRole('button', { name: /Réessayer|En attente/ })).not.toBeInTheDocument()
      } else {
        const waiting = await within(alert).findByRole('button', { name: 'En attente du réseau…' })
        expect(waiting).toBeDisabled()
        fireEvent.click(waiting)
      }
      expect(passagesCalls()).toBe(before)
      expect(screen.queryByText('Vous n’avez encore rencontré aucune entreprise.')).not.toBeInTheDocument()
      act(() => onlineManager.setOnline(true))
      expect(await screen.findByText('Nova Solutions Démo')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(passagesCalls()).toBe(before + 1)
    } finally {
      onlineManager.setOnline(true)
    }
  })

  it('revue du code, constat 2 : ouverte depuis un autre onglet après défilement → la page part du haut', async () => {
    mockApi({ passages: [() => json(200, { data: HISTORY })], event: [() => json(200, { data: day([company(1, 'Acme Fictive')]) })] })
    renderAt('/ma-journee/entreprises')
    await screen.findByRole('list', { name: 'Entreprises présentes' })
    document.documentElement.scrollTop = 660
    document.body.scrollTop = 660
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Navigation principale' })).getByRole('link', { name: 'Mes passages' }))
    await screen.findByRole('heading', { name: 'Mes passages' })
    expect([document.documentElement.scrollTop, document.body.scrollTop]).toEqual([0, 0])
  })

  it('onglet : 4 onglets dans l’ordre, un seul actif ; accès direct puis retour par la barre', async () => {
    mockApi({ passages: [() => json(200, { data: HISTORY })], event: [() => json(200, { data: day([]) })] })
    renderAt('/ma-journee/passages')
    const nav = await screen.findByRole('navigation', { name: 'Navigation principale' })
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Ma journée', 'Entreprises', 'Mes passages', 'Mon CV'])
    await screen.findByText('Nova Solutions Démo')
    expect(within(nav).getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page').map((l) => l.textContent)).toEqual(['Mes passages'])
    fireEvent.click(within(nav).getByRole('link', { name: 'Entreprises' }))
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises'))
    fireEvent.click(within(nav).getByRole('link', { name: 'Mes passages' }))
    await waitFor(() => expect(location).toBe('/ma-journee/passages'))
  })

  it.each(['administrateur', 'cme', 'direction', 'entreprise'] as RoleName[])('%s : ni l’onglet ni l’écran ; aucune lecture des passages', async (role) => {
    const user: CurrentUser = { ...A, role, role_label: role, permissions: [], home: role === 'entreprise' ? '/entreprise' : '/pilotage' }
    const calls = mockApi({ passages: [() => json(403, { message: 'Refus.' })] }, () => user)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    renderAt('/ma-journee/passages', user)
    await waitFor(() => expect(location).not.toBe('/ma-journee/passages'))
    expect(screen.queryByRole('heading', { name: 'Mes passages' })).not.toBeInTheDocument()
    expect(calls).not.toContain('/api/v1/me/learner-passages')
  })
})

describe('« Rencontrée » (T-40b)', () => {
  const COMPANIES = [company(1, 'Acme Fictive', { met: true, sector: 'Banque' }), company(2, 'Nova Solutions Démo', { sector: 'Banque' }), company(3, 'Atlas Démo')]

  function badgeOf(name: string): string {
    const item = screen.getAllByText(name)[0].closest('li')
    if (!item) throw new Error(`Carte introuvable : ${name}`)
    return within(item).getByText(/rencontrée$/i).textContent ?? ''
  }

  it('« Ma journée » : pastille dans les cartes (deux valeurs)', async () => {
    mockApi({ event: [() => json(200, { data: day(COMPANIES) })] })
    renderAt('/ma-journee')
    await screen.findByText('Acme Fictive')
    expect(badgeOf('Acme Fictive')).toBe('Rencontrée')
    expect(badgeOf('Nova Solutions Démo')).toBe('Pas encore rencontrée')
  })

  it('« Entreprises » : pastille en cartes et en lignes ; filtre par lien direct, cumul, valeur inconnue retirée, effacement', async () => {
    localStorage.setItem('jobdating.entreprises.vue', 'list')
    mockApi({ event: [() => json(200, { data: day(COMPANIES) })] })
    renderAt('/ma-journee/entreprises?rencontre=oui&secteur=s:banque')
    await screen.findByRole('list', { name: 'Entreprises présentes' })
    const cards = within(screen.getByRole('list', { name: 'Entreprises présentes' }))
    const lines = within(screen.getByRole('list', { name: 'Entreprises présentes, vue en liste' }))
    expect(cards.getAllByRole('listitem')).toHaveLength(1)
    expect(cards.getByText('Rencontrée')).toBeInTheDocument()
    expect(lines.getByText('Rencontrée')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Rencontre' })).toHaveValue('oui')
    expect(screen.getByRole('heading', { name: '1 résultat sur 3' })).toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Rencontre' }), { target: { value: 'non' } })
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises?rencontre=non&secteur=s%3Abanque'))
    expect(cards.getAllByRole('listitem').map((li) => li.querySelector('p')?.textContent)).toEqual(['Nova Solutions Démo'])
    expect(lines.getByText('Pas encore rencontrée')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }))
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises'))
    expect(screen.getByRole('combobox', { name: 'Rencontre' })).toHaveValue('')
    expect(cards.getAllByRole('listitem')).toHaveLength(3)
    localStorage.removeItem('jobdating.entreprises.vue')
  })

  it('filtre « Rencontre » seul : résultat compté, « Effacer les filtres » le remet à « Toutes »', async () => {
    mockApi({ event: [() => json(200, { data: day(COMPANIES) })] })
    renderAt('/ma-journee/entreprises?rencontre=non')
    expect(await screen.findByRole('heading', { name: '2 résultats sur 3' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }))
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises'))
    expect(screen.getByRole('heading', { name: '3 entreprises' })).toBeInTheDocument()
  })

  it('valeur inconnue dans l’adresse : « Toutes », retirée sans perdre la recherche', async () => {
    mockApi({ event: [() => json(200, { data: day(COMPANIES) })] })
    renderAt('/ma-journee/entreprises?rencontre=peut-etre&q=a')
    await screen.findByRole('list', { name: 'Entreprises présentes' })
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises?q=a'))
    expect(screen.getByRole('combobox', { name: 'Rencontre' })).toHaveValue('')
  })
})

describe('Changement de compte (règle de T-62)', () => {
  it('B se connecte : aucune donnée de A, ni à l’ouverture, ni après la réponse tardive de A ; puis les données de B', async () => {
    let current = A
    const lateA = held()
    const passagesB = held()
    const eventB = held()
    const HISTORY_A: LearnerPassageGroup[] = [{ event: HISTORY[0].event, passages: [{ id: 1, started_at: '2026-12-15T09:00:00+00:00', rank: 1, company: { id: 9, name: 'Sentinelle A Fictive', has_logo: false } }] }]
    const HISTORY_B: LearnerPassageGroup[] = [{ event: HISTORY[0].event, passages: [{ id: 2, started_at: '2026-12-15T09:30:00+00:00', rank: 1, company: { id: 10, name: 'Visible B Fictive', has_logo: false } }] }]
    mockApi(
      {
        passages: [() => json(200, { data: HISTORY_A }), () => lateA.promise, () => passagesB.promise],
        event: [() => eventB.promise],
      },
      () => current,
    )
    const queryClient = renderAt('/ma-journee/passages')
    expect(await screen.findByText('Sentinelle A Fictive')).toBeInTheDocument()
    // « Ma journée » de A aussi en mémoire.
    queryClient.setQueryData(['me', 'learner-event'], day([company(9, 'Sentinelle A Fictive', { met: true })]))

    const passagesCalls = () => vi.mocked(fetch).mock.calls.filter(([u]) => String(u) === '/api/v1/me/learner-passages').length
    const nav = () => within(screen.getByRole('navigation', { name: 'Navigation principale' }))

    // Relecture de A en route, puis B se connecte et arrive sur son accueil (« Ma journée »), ses réponses retenues.
    void queryClient.invalidateQueries({ queryKey: ['learner', 'passages'] })
    await waitFor(() => expect(passagesCalls()).toBe(2))
    current = B
    act(() => clearClientSession(queryClient, B, false))
    fireEvent.click(nav().getByRole('link', { name: 'Ma journée' }))
    await waitFor(() => expect(location).toBe('/ma-journee'))
    expect(screen.queryByText('Sentinelle A Fictive')).not.toBeInTheDocument()

    // B ouvre « Mes passages » : réponse retenue, rien de A dès l'ouverture.
    fireEvent.click(nav().getByRole('link', { name: 'Mes passages' }))
    await waitFor(() => expect(passagesCalls()).toBe(3))
    expect(screen.getByRole('status', { name: 'Chargement…' })).toBeInTheDocument()
    expect(screen.queryByText('Sentinelle A Fictive')).not.toBeInTheDocument()

    // Le faux réseau rend la réponse de A MÊME après l'annulation.
    await act(async () => {
      lateA.resolve(json(200, { data: HISTORY_A }))
      await lateA.promise
    })
    expect(screen.queryByText('Sentinelle A Fictive')).not.toBeInTheDocument()

    passagesB.resolve(json(200, { data: HISTORY_B }))
    expect(await screen.findByText('Visible B Fictive')).toBeInTheDocument()
    expect(screen.queryByText('Sentinelle A Fictive')).not.toBeInTheDocument()

    // « Entreprises » de B : rien de A ; puis ses pastilles.
    fireEvent.click(nav().getByRole('link', { name: 'Entreprises' }))
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises'))
    expect(screen.queryByText('Sentinelle A Fictive')).not.toBeInTheDocument()
    eventB.resolve(json(200, { data: day([company(10, 'Visible B Fictive', { met: true }), company(11, 'Autre B Fictive')]) }))
    expect(await screen.findAllByText('Visible B Fictive')).not.toHaveLength(0)
    expect(screen.getAllByText('Rencontrée')).toHaveLength(1)
    expect(screen.getByText('Pas encore rencontrée')).toBeInTheDocument()
    expect(screen.queryByText('Sentinelle A Fictive')).not.toBeInTheDocument()
  })

  it('revue du code, constat 4 : 401 tardif de A livré APRÈS l’affichage de B → B garde ses données, sa route et sa session', async () => {
    let current = A
    const lateA = held()
    const HISTORY_A: LearnerPassageGroup[] = [{ event: HISTORY[0].event, passages: [{ id: 1, started_at: '2026-12-15T09:00:00+00:00', rank: 1, company: { id: 9, name: 'Sentinelle A Fictive', has_logo: false } }] }]
    const HISTORY_B: LearnerPassageGroup[] = [{ event: HISTORY[0].event, passages: [{ id: 2, started_at: '2026-12-15T09:30:00+00:00', rank: 1, company: { id: 10, name: 'Visible B Fictive', has_logo: false } }] }]
    const calls = mockApi({ passages: [() => json(200, { data: HISTORY_A }), () => lateA.promise, () => json(200, { data: HISTORY_B })] }, () => current)
    const queryClient = renderAt('/ma-journee/passages')
    await screen.findByText('Sentinelle A Fictive')
    void queryClient.invalidateQueries({ queryKey: ['learner', 'passages'] })
    await waitFor(() => expect(calls.filter((u) => u === '/api/v1/me/learner-passages')).toHaveLength(2))

    current = B
    act(() => clearClientSession(queryClient, B, false))
    const nav = () => within(screen.getByRole('navigation', { name: 'Navigation principale' }))
    fireEvent.click(nav().getByRole('link', { name: 'Entreprises' }))
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises'))
    fireEvent.click(nav().getByRole('link', { name: 'Mes passages' }))
    expect(await screen.findByText('Visible B Fictive')).toBeInTheDocument()

    // Le faux réseau rend le 401 de l'ancienne session de A, après l'affichage de B.
    await act(async () => {
      lateA.resolve(json(401, { message: 'Non authentifié.' }))
      await lateA.promise
    })
    await new Promise((r) => setTimeout(r, 50))
    expect(location).toBe('/ma-journee/passages')
    expect(queryClient.getQueryData(meQueryKey)).toEqual(B)
    expect(screen.getByText('Visible B Fictive')).toBeInTheDocument()
    expect(screen.queryByText('Sentinelle A Fictive')).not.toBeInTheDocument()
  })
})

describe('Passage régularisé (T-43)', () => {
  it('heure inconnue annoncée, intervention de l’administration jamais montrée', async () => {
    const group = { ...HISTORY[0], passages: [{ ...HISTORY[0].passages[0], started_at: '2026-12-15T00:00:00+00:00', start_time_known: false, admin_mention: 'created' }] }
    mockApi({ passages: [() => json(200, { data: [group] })] })
    renderAt('/ma-journee/passages')
    expect(await screen.findByText(/heure non renseignée/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/administration|00:00|01:00/)
  })
})
