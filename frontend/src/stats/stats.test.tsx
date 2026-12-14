import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser } from '../auth/types'
import { addressFrom, stateFrom, type CompanyDetail, type CompanyStats, type Counters, type LearnerDetail, type LearnerStats, type Overview, type StatsOptions } from './statsApi'

/**
 * Écran « Statistiques » (T-60, plan v1.3, § 3). Données fictives uniquement. Le serveur calcule tout :
 * l'écran affiche ses nombres tels quels (aucune somme recalculée).
 */
const STAFF = ['dashboard.global', 'stats.companies', 'stats.learners', 'evaluations.view']
const user = (role: CurrentUser['role'], permissions = STAFF): CurrentUser => ({
  id: 1, first_name: 'Compte', last_name: 'Fictif', email: 'compte@example.test', username: null,
  role, role_label: role, permissions, home: '/pilotage',
})

const EVENT_PART = { key: 'events', label: 'Événement', values: ['JobDating 2026/2027 (courant)'] }
const COMPANY_PART = { key: 'companies', label: 'Entreprise', values: ['Entreprise X fictive'] }

const OPTIONS: StatsOptions = {
  events: [
    { id: 1, label: 'JobDating 2026/2027', date: '2026-12-15', current: true, archived: false },
    { id: 2, label: 'JobDating 2025/2026', date: '2025-12-10', current: false, archived: false },
  ],
  companies: [{ id: 10, label: 'Entreprise X fictive' }, { id: 11, label: 'Entreprise Y fictive' }],
  filieres: [{ id: 1, label: 'JAV – Java fictif' }],
  campuses: [{ id: 1, label: 'Campus Nord' }],
  classes: [{ id: 1, label: 'CLASSE-JAV' }],
  opportunities: [{ id: 1, label: 'Stage fictif' }],
}

function counters(extra: Partial<Counters> = {}): Counters {
  return {
    passages: 5, evaluated: 4, to_evaluate: 1, retained: 4, considering: 1, rejected: 0, no_outcome: 0, learners: 2, companies: 2,
    retained_learners: 1, interested_learners: 2, evaluation_rate: 80, retained_passages: 4, interested_passages: 5,
    enrolled_learners: 5, participating_companies: 3, ...extra,
  }
}

function overview(extra: Partial<Overview> = {}): Overview {
  const level = (key: string, label: string, average: number | null, count: number) => ({
    key, label, average, count, distribution: [1, 2, 3, 4].map((n) => ({ level: n, label: `Niveau ${n}`, passages: n === 3 ? count : 0 })),
  })
  return {
    filters: [EVENT_PART], event_ids: [1], counters: counters(),
    outcomes: [
      { key: 'retenu', label: 'Retenu', passages: 4 }, { key: 'a_l_etude', label: 'À l’étude', passages: 1 },
      { key: 'non_retenu', label: 'Non retenu', passages: 0 }, { key: 'none', label: 'Non renseignée', passages: 0 },
    ],
    opportunities: [{ id: 1, label: 'Stage fictif', passages: 2 }],
    levels: [level('level_technical', 'Compétences techniques', 3, 3), level('level_motivation', 'Motivation pour l’entreprise', null, 0)],
    tags: { strengths: [{ id: 1, label: 'Rigueur fictive', passages: 2 }], improvements: [] },
    by_filiere: [{ id: 1, label: 'JAV – Java fictif', passages: 4, learners: 1 }],
    by_campus: [{ id: 1, label: 'Campus Nord', passages: 4, learners: 1 }],
    by_event: [{ id: 1, label: 'JobDating 2026/2027', date: '2026-12-15', passages: 5, learners: 2, companies: 2 }],
    top_companies: [{ id: 10, name: 'Entreprise X fictive', passages: 4, learners: 2 }],
    top_learners: [{ id: 5, first_name: 'Prénom A', last_name: 'Fictif-A', passages: 4, companies: 2 }],
    ...extra,
  }
}

const companyRow = (id: number, name: string, passages: number, learners: number) => ({
  id, name, passages, evaluated: passages, to_evaluate: 0, retained: passages, considering: 0, rejected: 0, no_outcome: 0, learners, retained_learners: 1, interested_learners: 1,
})
function companies(extra: Partial<CompanyStats> = {}): CompanyStats {
  return { filters: [EVENT_PART], event_ids: [1], rows: [companyRow(10, 'Entreprise X fictive', 4, 2), companyRow(11, 'Entreprise Y fictive', 1, 1)], total: counters(), sort: 'passages', direction: 'desc', ...extra }
}

const learnerRow = (id: number, letter: string, passages: number, account: 'actif' | 'desactive' | 'supprime' = 'actif') => ({
  id, first_name: `Prénom ${letter}`, last_name: `Fictif-${letter}`, campus: 'Campus Nord', class: 'CLASSE-JAV', filiere: 'JAV',
  passages, companies: passages ? 1 : 0, retained_by: passages ? 1 : 0, retained_passages: passages, has_cv: passages > 0, account,
})
function learners(extra: Partial<LearnerStats> = {}): LearnerStats {
  return {
    filters: [EVENT_PART], event_ids: [1], quick: null, quick_counts: { all: 3, sans_passage: 2, retenus: 1 }, sort: 'name', direction: 'asc',
    data: [learnerRow(5, 'A', 4), learnerRow(6, 'C', 0), learnerRow(7, 'D', 0, 'desactive')], page: 1, per_page: 50, total: 3, last_page: 1, ...extra,
  }
}
function detail(id: number, company: string): LearnerDetail {
  return {
    learner: learnerRow(id, 'A', 1),
    companies: [{ id: 10, name: company, passages: 1 }],
    passages: [{
      id: 100 + id, company: { id: 10, name: company }, event: { id: 1, name: 'JobDating 2026/2027' }, started_at: '2026-12-15T09:00:00+00:00',
      status: 'evalue', outcome: 'retenu', outcome_label: 'Retenu', opportunities: ['Stage fictif'],
      levels: [{ key: 'level_technical', label: 'Compétences techniques', value: 4, value_label: 'Autonome' }],
      strengths: ['Rigueur fictive'], improvements: [], comment: 'Commentaire fictif', followup_requested: true,
    }],
    events_without_passage: [],
  }
}

const COMPANY_DETAIL: CompanyDetail = {
  company: { id: 10, name: 'Entreprise X fictive' },
  passages: 3,
  learners: [
    { id: 5, first_name: 'Prénom A', last_name: 'Fictif-A', campus: 'Campus Nord', filiere: 'JAV', account: 'actif', retained: true, passages: [
      { id: 101, event: 'JobDating 2026/2027', started_at: '2026-12-15T09:00:00+00:00', status: 'evalue', outcome: 'retenu', outcome_label: 'Retenu' },
      { id: 102, event: 'JobDating 2026/2027', started_at: '2026-12-15T10:00:00+00:00', status: 'a_evaluer', outcome: null, outcome_label: 'Non renseignée' },
    ] },
    { id: 6, first_name: 'Prénom B', last_name: 'Fictif-B', campus: 'Campus Sud', filiere: 'PHP', account: 'desactive', retained: false, passages: [
      { id: 103, event: 'JobDating 2026/2027', started_at: '2026-12-15T14:00:00+00:00', status: 'evalue', outcome: 'a_l_etude', outcome_label: 'À l’étude' },
    ] },
  ],
}

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
function deferred() {
  let resolve: (r: Response) => void = () => undefined
  const promise = new Promise<Response>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

type Handler = (url: string, n: number) => Response | Promise<Response>

/** Faux serveur : « GET /chemin » → réponse ; tout appel inattendu échoue. */
function mockApi(routes: Record<string, Handler>, me: CurrentUser = user('administrateur')) {
  const urls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = decodeURIComponent(String(input))
    urls.push(url)
    if (url === '/api/v1/me') return json(200, { data: me })
    const path = url.replace(/^\/api\/v1/, '').split('?')[0]
    const n = urls.filter((u) => u.replace(/^\/api\/v1/, '').split('?')[0] === path).length
    const handler = routes[`GET ${path}`] ?? (path === '/stats/options' ? () => json(200, OPTIONS) : undefined)
    if (!handler) throw new Error(`Appel inattendu : ${path}`)
    return handler(url, n)
  }))
  return { urls, last: (path: string) => [...urls].reverse().find((u) => u.includes(`/api/v1${path}`)) ?? '' }
}

function renderAt(entry: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: [entry] })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { router }
}
const address = (router: ReturnType<typeof renderAt>['router']) => `${router.state.location.pathname}${router.state.location.search}`

/** Élément rendu inactif par un parent `inert` (propriété ; jsdom ne la reflète pas en attribut). */
function inert(el: HTMLElement): boolean {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) if (n.inert) return true
  return false
}

async function pick(filter: RegExp, option: string) {
  fireEvent.click(screen.getByRole('button', { name: filter }))
  fireEvent.click(await within(screen.getByRole('group', { name: filter })).findByRole('checkbox', { name: option }))
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('adresse des statistiques', () => {
  it('identifiant long gardé tel quel, jamais retiré ni arrondi (revue T-60, constat 3)', () => {
    const state = stateFrom(new URLSearchParams('company_ids=10000000000,123456789012345678901&event_ids=99999999999999999999'))
    expect(state.company_ids).toEqual(['10000000000', '123456789012345678901'])
    expect(addressFrom(state)).toBe('?event_ids=99999999999999999999&company_ids=10000000000,123456789012345678901')
  })

  it('lecture et écriture stables ; valeurs invalides ignorées', () => {
    const state = stateFrom(new URLSearchParams('tab=learners&company_ids=10,x,10,0&outcomes=retenu,bidon&quick=retenus&sort=passages&direction=desc&page=2&learner=5'))
    expect(state.company_ids).toEqual(['10'])
    expect(state.outcomes).toEqual(['retenu'])
    expect(addressFrom(state)).toBe('?tab=learners&company_ids=10&outcomes=retenu&quick=retenus&sort=passages&direction=desc&page=2&learner=5')
    // Hors de l'onglet « Par apprenant », raccourci, page et volet n'existent pas.
    expect(addressFrom(stateFrom(new URLSearchParams('quick=retenus&page=3&learner=5&sort=cv&company=10')))).toBe('')
    expect(addressFrom(stateFrom(new URLSearchParams('tab=companies&company=10&learner=5')))).toBe('?tab=companies&company=10')
    expect(addressFrom(stateFrom(new URLSearchParams('affichage=graphiques')))).toBe('?affichage=graphiques')
    expect(addressFrom(stateFrom(new URLSearchParams('tab=learners&affichage=graphiques')))).toBe('?tab=learners')
  })
})

describe('écran « Statistiques »', () => {
  it('menu : administrateur et CME, jamais la Direction', async () => {
    mockApi({ 'GET /stats/overview': () => json(200, overview()) })
    renderAt('/statistiques')
    expect(await screen.findByRole('link', { name: 'Statistiques' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Statistiques' })).toBeInTheDocument()
  })

  it('menu absent pour la Direction (écran : T-62)', async () => {
    mockApi({}, user('direction'))
    renderAt('/profil')
    await screen.findByRole('link', { name: 'Tableau de bord' })
    expect(screen.queryByRole('link', { name: 'Statistiques' })).toBeNull()
  })

  it('vue globale : nombres tels que renvoyés, « — » sans moyenne, résumé des filtres', async () => {
    mockApi({ 'GET /stats/overview': () => json(200, overview()) })
    renderAt('/statistiques')

    expect(await screen.findByText('80 %')).toBeInTheDocument()
    expect(screen.getByText('sur 5 inscrits')).toBeInTheDocument()
    expect(screen.getByText('4 passages correspondants')).toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getByLabelText('Filtres appliqués')).toHaveTextContent('Événement = JobDating 2026/2027 (courant)')
  })

  it('un filtre s’écrit dans l’adresse et la requête ; rechargement depuis l’adresse ; réinitialisation', async () => {
    const api = mockApi({ 'GET /stats/overview': (url) => json(200, overview(url.includes('company_ids') ? { filters: [EVENT_PART, COMPANY_PART] } : {})) })
    const { router } = renderAt('/statistiques')
    await screen.findByText('80 %')

    await pick(/^Entreprise/, 'Entreprise X fictive')
    await waitFor(() => expect(address(router)).toBe('/statistiques?company_ids=10'))
    await waitFor(() => expect(api.last('/stats/overview')).toContain('company_ids[]=10'))
    expect(await screen.findByLabelText('Filtres appliqués')).toHaveTextContent('Entreprise = Entreprise X fictive')

    fireEvent.click(screen.getByRole('button', { name: 'Réinitialiser' }))
    await waitFor(() => expect(address(router)).toBe('/statistiques'))
    await waitFor(() => expect(api.last('/stats/overview')).not.toContain('company_ids'))
  })

  it('adresse au chargement : filtres envoyés tels quels', async () => {
    const api = mockApi({ 'GET /stats/overview': () => json(200, overview()) })
    renderAt('/statistiques?event_ids=1,2&outcomes=none&statuses=a_evaluer')
    await screen.findByText('80 %')
    expect(api.last('/stats/overview')).toBe('/api/v1/stats/overview?event_ids[]=1&event_ids[]=2&outcomes[]=none&statuses[]=a_evaluer')
  })

  it('graphiques : même réponse, aucune nouvelle requête ; choix gardé dans l’adresse', async () => {
    const api = mockApi({ 'GET /stats/overview': () => json(200, overview()) })
    const { router } = renderAt('/statistiques')
    await screen.findByText('80 %')
    const requests = api.urls.filter((u) => u.includes('/stats/overview')).length

    fireEvent.click(screen.getByRole('button', { name: 'Graphiques' }))
    await waitFor(() => expect(address(router)).toBe('/statistiques?affichage=graphiques'))
    expect(screen.getByRole('button', { name: 'Graphiques' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('img', { name: /Suite envisagée : Retenu 4, À l’étude 1, Non retenu 0, Non renseignée 0, sur 5 passages/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Taux d’évaluation 80 %/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Compétences techniques : niveau 1 0, niveau 2 0, niveau 3 3, niveau 4 0 ; moyenne 3,0/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Motivation pour l’entreprise : .* moyenne —/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /JAV – Java fictif : 4 passages, 1 apprenant ; Campus Nord : 4 passages, 1 apprenant/ })).toBeInTheDocument()
    // Les compteurs restent affichés ; aucun nouvel appel au serveur.
    expect(screen.getByText('sur 5 inscrits')).toBeInTheDocument()
    expect(api.urls.filter((u) => u.includes('/stats/overview')).length).toBe(requests)

    fireEvent.click(screen.getByRole('button', { name: 'Schéma' }))
    await waitFor(() => expect(address(router)).toBe('/statistiques'))
    expect(screen.queryByRole('img', { name: /Suite envisagée :/ })).toBeNull()
  })

  it('graphiques : proportions dessinées (anneau 80/20, jauge 80 %, colonnes 4/1, barre pleine) — contre-revue T-60, constat 2', async () => {
    mockApi({ 'GET /stats/overview': () => json(200, overview()) })
    renderAt('/statistiques?affichage=graphiques')
    const donut = await screen.findByRole('img', { name: /Suite envisagée :/ })
    const circumference = 2 * Math.PI * 56
    const dash = (el: Element) => Number((el.getAttribute('stroke-dasharray') ?? '0').split(' ')[0])

    // Longueurs après l'animation d'entrée (première image).
    await waitFor(() => expect(dash(donut.querySelectorAll('circle')[1])).toBeGreaterThan(0))
    const [retenu, etude] = [...donut.querySelectorAll('circle')].slice(1)
    expect(dash(retenu)).toBeCloseTo(circumference * 0.8, 2)
    expect(dash(etude)).toBeCloseTo(circumference * 0.2, 2)
    expect(Number(etude.getAttribute('stroke-dashoffset'))).toBeCloseTo(-circumference * 0.8, 2)

    const gauge = screen.getByRole('img', { name: /Taux d’évaluation 80 %/ })
    expect(dash(gauge.querySelectorAll('path')[1])).toBeCloseTo(Math.PI * 60 * 0.8, 2)

    // Colonnes JAV : 4 passages et 1 apprenant → 112 px et 28 px (maximum 4).
    const columns = screen.getByRole('img', { name: /JAV – Java fictif : 4 passages/ })
    const heights = [...columns.querySelectorAll<HTMLElement>('span.rounded-t-md')].map((el) => el.style.height)
    expect(heights.slice(0, 2)).toEqual(['112px', '28px'])

    // Une seule catégorie renseignée (niveau 3) : barre pleine ; critère sans valeur : rien de dessiné.
    const technical = screen.getByRole('img', { name: /Compétences techniques :/ })
    expect([...technical.querySelectorAll<HTMLElement>('span')].map((el) => el.style.width)).toEqual(['100%'])
    expect(screen.getByRole('img', { name: /Motivation pour l’entreprise :/ }).querySelectorAll('span')).toHaveLength(0)
  })

  it('graphiques depuis l’adresse ; aucun passage : anneau vide, taux « — »', async () => {
    mockApi({ 'GET /stats/overview': () => json(200, overview({ counters: counters({ passages: 0, evaluated: 0, to_evaluate: 0, evaluation_rate: null, retained: 0, considering: 0 }), outcomes: overview().outcomes.map((o) => ({ ...o, passages: 0 })) })) })
    renderAt('/statistiques?affichage=graphiques&company_ids=10')
    const donut = await screen.findByRole('img', { name: /Suite envisagée : .* sur 0 passage$/ })
    expect(donut.querySelectorAll('circle title')).toHaveLength(0)
    expect(screen.getByRole('img', { name: /Taux d’évaluation — / }).querySelectorAll('path')).toHaveLength(1)
  })

  it('par entreprise : ligne Total renvoyée (pas une somme) et tri', async () => {
    const api = mockApi({ 'GET /stats/companies': () => json(200, companies()) })
    const { router } = renderAt('/statistiques?tab=companies')

    const total = (await screen.findByRole('rowheader', { name: 'Total' })).closest('tr') as HTMLElement
    // 2 + 1 apprenants par ligne, mais 2 apprenants distincts au total (RG-STAT-10).
    expect(within(total).getAllByRole('cell')[6]).toHaveTextContent('2')

    fireEvent.click(screen.getByRole('button', { name: /^Apprenants/ }))
    await waitFor(() => expect(address(router)).toBe('/statistiques?tab=companies&sort=learners&direction=desc'))
    await waitFor(() => expect(api.last('/stats/companies')).toContain('sort=learners&direction=desc'))
  })

  it('par entreprise : clic sur une entreprise → apprenants rencontrés → fiche d’un apprenant', async () => {
    const api = mockApi({
      'GET /stats/companies': () => json(200, companies()),
      'GET /stats/companies/10': () => json(200, COMPANY_DETAIL),
      'GET /stats/learners': () => json(200, learners()),
      'GET /stats/learners/5': () => json(200, detail(5, 'Entreprise X fictive')),
    })
    const { router } = renderAt('/statistiques?tab=companies&filiere_ids=1')

    fireEvent.click(await screen.findByRole('button', { name: 'Entreprise X fictive' }))
    await waitFor(() => expect(address(router)).toBe('/statistiques?tab=companies&filiere_ids=1&company=10'))
    const panel = await screen.findByRole('dialog', { name: 'Détail de l’entreprise' })
    // Mêmes filtres que la vue (décision 9).
    expect(api.last('/stats/companies/10')).toContain('filiere_ids[]=1')
    const list = await within(panel).findByRole('list', { name: 'Apprenants rencontrés' })
    expect(within(list).getByText('× 2')).toBeInTheDocument()
    expect(within(list).getByText('À l’étude')).toBeInTheDocument()
    expect(within(list).getByText('Compte désactivé')).toBeInTheDocument()

    fireEvent.click(within(panel).getByRole('button', { name: /Prénom A Fictif-A/ }))
    await waitFor(() => expect(address(router)).toBe('/statistiques?tab=learners&filiere_ids=1&learner=5'))
    expect(await screen.findByRole('dialog', { name: 'Détail de l’apprenant' })).toBeInTheDocument()
  })

  it('volet entreprise hors sélection : message, sans Réessayer', async () => {
    mockApi({ 'GET /stats/companies': () => json(200, companies()), 'GET /stats/companies/99': () => json(404, { message: 'Introuvable.' }) })
    renderAt('/statistiques?tab=companies&company=99')
    expect(await screen.findByText('Cette entreprise ne fait pas partie de la sélection actuelle.')).toBeInTheDocument()
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Réessayer' })).toBeNull()
  })

  it('recherche d’apprenants : réduite par événement, filière, campus et classe choisis', async () => {
    const api = mockApi({
      'GET /stats/overview': () => json(200, overview()),
      'GET /stats/learner-options': () => json(200, { data: [{ id: 6, label: 'Fictif-B Prénom B' }], selected: [] }),
    })
    renderAt('/statistiques?event_ids=1&filiere_ids=2&campus_ids=1&class_ids=3')
    await screen.findByText('80 %')

    fireEvent.mouseDown(screen.getByRole('button', { name: /^Apprenant/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Apprenant/ }))
    expect(await within(screen.getByRole('group', { name: 'Apprenant' })).findByRole('checkbox', { name: 'Fictif-B Prénom B' })).toBeInTheDocument()
    expect(api.last('/stats/learner-options')).toContain('event_ids[]=1&filiere_ids[]=2&campus_ids[]=1&class_ids[]=3')
  })

  it('par apprenant : raccourci (page 1), état du compte, volet de détail', async () => {
    const api = mockApi({
      'GET /stats/learners': () => json(200, learners()),
      'GET /stats/learners/5': () => json(200, detail(5, 'Entreprise X fictive')),
    })
    const { router } = renderAt('/statistiques?tab=learners&page=2')
    await screen.findByText('Prénom A Fictif-A')
    expect(screen.getByText('Compte désactivé')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Sans passage correspondant/ }))
    await waitFor(() => expect(address(router)).toBe('/statistiques?tab=learners&quick=sans_passage'))
    await waitFor(() => expect(api.last('/stats/learners')).toContain('quick=sans_passage'))

    fireEvent.click(await screen.findByRole('button', { name: /Prénom A Fictif-A/ }))
    const panel = await screen.findByRole('dialog', { name: 'Détail de l’apprenant' })
    expect(await within(panel).findByText('Commentaire fictif', { exact: false })).toBeInTheDocument()
    expect(within(panel).getByText('Entretien complémentaire souhaité')).toBeInTheDocument()
    expect(address(router)).toContain('learner=5')

    fireEvent.click(within(panel).getByRole('button', { name: 'Fermer' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(address(router)).not.toContain('learner=')
  })

  it('enchaînement d’erreurs : A réussi → B échoue deux fois → B réussit ; jamais A présenté comme B', async () => {
    let failures = 2
    mockApi({
      'GET /stats/overview': (url) => {
        if (!url.includes('company_ids')) return json(200, overview())
        if (failures-- > 0) return json(500, { message: 'Erreur fictive du serveur.' })
        return json(200, overview({ filters: [EVENT_PART, COMPANY_PART], counters: counters({ passages: 4, evaluation_rate: 50 }) }))
      },
    })
    const { router } = renderAt('/statistiques')
    await screen.findByText('80 %')

    await pick(/^Entreprise/, 'Entreprise X fictive')
    expect(await screen.findByText('Erreur fictive du serveur.', { exact: false })).toBeInTheDocument()
    expect(screen.queryByText('80 %')).toBeNull()
    expect(address(router)).toBe('/statistiques?company_ids=10')

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument())
    expect(screen.queryByText('80 %')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('50 %')).toBeInTheDocument()
    expect(screen.getByLabelText('Filtres appliqués')).toHaveTextContent('Entreprise = Entreprise X fictive')
    expect(address(router)).toBe('/statistiques?company_ids=10')
  })

  it('pendant le chargement de B, les chiffres de A ne sont plus affichés', async () => {
    const slowB = deferred()
    mockApi({ 'GET /stats/overview': (url) => (url.includes('company_ids') ? slowB.promise : json(200, overview())) })
    renderAt('/statistiques')
    await screen.findByText('80 %')

    await pick(/^Entreprise/, 'Entreprise X fictive')
    expect(await screen.findByRole('status', { name: 'Chargement…' })).toBeInTheDocument()
    expect(screen.queryByText('80 %')).toBeNull()
    expect(screen.queryByLabelText('Filtres appliqués')).toBeNull()
    await act(async () => slowB.resolve(json(200, overview({ filters: [EVENT_PART, COMPANY_PART], counters: counters({ evaluation_rate: 50 }) }))))
    expect(await screen.findByText('50 %')).toBeInTheDocument()
  })

  it('réponse A tardive après B : seul B est affiché', async () => {
    const slowA = deferred()
    mockApi({
      'GET /stats/overview': (url, n) => {
        if (url.includes('company_ids')) return json(200, overview({ filters: [EVENT_PART, COMPANY_PART], counters: counters({ evaluation_rate: 50 }) }))
        return n === 1 ? slowA.promise : json(200, overview())
      },
    })
    renderAt('/statistiques')
    await screen.findByRole('button', { name: /^Entreprise/ })

    await pick(/^Entreprise/, 'Entreprise X fictive')
    expect(await screen.findByText('50 %')).toBeInTheDocument()
    await act(async () => slowA.resolve(json(200, overview())))
    expect(screen.getByText('50 %')).toBeInTheDocument()
    expect(screen.queryByText('80 %')).toBeNull()
  })

  it('listes des filtres en échec : la sélection de l’adresse est gardée et envoyée', async () => {
    const api = mockApi({
      'GET /stats/options': () => json(500, { message: 'Indisponible.' }),
      'GET /stats/overview': () => json(200, overview({ filters: [EVENT_PART, COMPANY_PART] })),
      'GET /stats/learner-options': () => json(500, { message: 'Indisponible.' }),
    })
    renderAt('/statistiques?company_ids=10&learner_ids=5')
    await screen.findByText('80 %')
    expect(api.last('/stats/overview')).toContain('company_ids[]=10&learner_ids[]=5')

    fireEvent.click(screen.getByRole('button', { name: /^Entreprise/ }))
    const group = screen.getByRole('group', { name: 'Entreprise' })
    expect(await within(group).findByText('Liste indisponible. Votre sélection est conservée.')).toBeInTheDocument()
    expect(within(group).getByRole('checkbox', { name: 'n° 10' })).toBeChecked()
    expect(screen.getByRole('button', { name: /^Apprenant/ })).toHaveTextContent('n° 5')
  })

  it('identifiant long envoyé tel quel au serveur', async () => {
    const api = mockApi({ 'GET /stats/overview': () => json(200, overview()) })
    renderAt('/statistiques?company_ids=10000000000')
    await screen.findByText('80 %')
    expect(api.last('/stats/overview')).toContain('company_ids[]=10000000000')
  })

  it('volet rouvert : relecture en 500 → ancien détail signalé + Réessayer → reprise (revue T-60, constat 1)', async () => {
    let fail = false
    mockApi({
      'GET /stats/learners': () => json(200, learners()),
      'GET /stats/learners/5': () => (fail ? json(500, { message: 'Erreur fictive.' }) : json(200, detail(5, 'Entreprise X fictive'))),
    })
    const { router } = renderAt('/statistiques?tab=learners&learner=5')
    expect(await within(await screen.findByRole('dialog')).findByText('Commentaire fictif', { exact: false })).toBeInTheDocument()

    await act(async () => router.navigate('/statistiques?tab=learners'))
    fail = true
    await act(async () => router.navigate('/statistiques?tab=learners&learner=5'))
    const panel = await screen.findByRole('dialog')
    expect(await within(panel).findByText(/Actualisation impossible : vous voyez le dernier détail chargé/)).toBeInTheDocument()

    fail = false
    fireEvent.click(within(panel).getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(within(screen.getByRole('dialog')).queryByText(/Actualisation impossible/)).toBeNull())
    expect(within(screen.getByRole('dialog')).getByText('Commentaire fictif', { exact: false })).toBeInTheDocument()
  })

  it('volet rouvert : relecture en 404 → ancien détail retiré, « hors sélection »', async () => {
    let gone = false
    mockApi({
      'GET /stats/companies': () => json(200, companies()),
      'GET /stats/companies/10': () => (gone ? json(404, { message: 'Introuvable.' }) : json(200, COMPANY_DETAIL)),
    })
    const { router } = renderAt('/statistiques?tab=companies&company=10')
    expect(await within(await screen.findByRole('dialog')).findByText('× 2')).toBeInTheDocument()

    await act(async () => router.navigate('/statistiques?tab=companies'))
    gone = true
    await act(async () => router.navigate('/statistiques?tab=companies&company=10'))
    const panel = await screen.findByRole('dialog')
    expect(await within(panel).findByText('Cette entreprise ne fait pas partie de la sélection actuelle.')).toBeInTheDocument()
    expect(within(panel).queryByText('× 2')).toBeNull()
    expect(within(panel).queryByText('Entreprise X fictive')).toBeNull()
  })

  it('volet : focus retenu dans le volet, arrière-plan inactif, rendu au bouton à la fermeture (revue T-60, constat 2)', async () => {
    mockApi({ 'GET /stats/companies': () => json(200, companies()), 'GET /stats/companies/10': () => json(200, COMPANY_DETAIL) })
    renderAt('/statistiques?tab=companies')
    const trigger = await screen.findByRole('button', { name: 'Entreprise X fictive' })
    trigger.focus()
    fireEvent.click(trigger)
    const panel = await screen.findByRole('dialog')
    const learnerB = await within(panel).findByRole('button', { name: /Prénom B Fictif-B/ })
    const close = within(panel).getByRole('button', { name: 'Fermer' })
    expect(document.activeElement).toBe(close)
    expect(inert(trigger)).toBe(true)

    // Maj+Tab depuis le premier élément : dernier élément DU VOLET ; Tab depuis le dernier : retour au premier.
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(learnerB)
    fireEvent.keyDown(learnerB, { key: 'Tab' })
    expect(document.activeElement).toBe(close)

    fireEvent.click(close)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(inert(trigger)).toBe(false)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Entreprise X fictive' }))
  })

  it('volet entreprise → fiche d’un apprenant → fermeture : focus sur le titre de la page', async () => {
    mockApi({
      'GET /stats/companies': () => json(200, companies()),
      'GET /stats/companies/10': () => json(200, COMPANY_DETAIL),
      'GET /stats/learners': () => json(200, learners()),
      'GET /stats/learners/5': () => json(200, detail(5, 'Entreprise X fictive')),
    })
    renderAt('/statistiques?tab=companies&company=10')
    fireEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: /Prénom A Fictif-A/ }))
    const panel = await screen.findByRole('dialog', { name: 'Détail de l’apprenant' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Fermer' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Statistiques' }))
  })

  it('volet : A ouvert puis B en échec → erreur, jamais le détail de A', async () => {
    mockApi({
      'GET /stats/learners': () => json(200, learners()),
      'GET /stats/learners/5': () => json(200, detail(5, 'Entreprise X fictive')),
      'GET /stats/learners/6': () => json(500, { message: 'Détail indisponible.' }),
    })
    const { router } = renderAt('/statistiques?tab=learners&learner=5')
    const panel = await screen.findByRole('dialog')
    expect(await within(panel).findByText('Commentaire fictif', { exact: false })).toBeInTheDocument()

    await act(async () => router.navigate('/statistiques?tab=learners&learner=6'))
    expect(await within(screen.getByRole('dialog')).findByText('Détail indisponible.')).toBeInTheDocument()
    expect(screen.queryByText('Commentaire fictif', { exact: false })).toBeNull()
  })

  it('erreur distincte d’un résultat vide ; apprenant hors sélection', async () => {
    mockApi({
      'GET /stats/companies': () => json(200, companies({ rows: [] })),
      'GET /stats/learners': () => json(200, learners()),
      'GET /stats/learners/9': () => json(404, { message: 'Apprenant introuvable dans la sélection.' }),
    })
    const { router } = renderAt('/statistiques?tab=companies')
    expect(await screen.findByText('Aucune entreprise ne correspond à ces filtres.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()

    await act(async () => router.navigate('/statistiques?tab=learners&learner=9'))
    expect(await screen.findByText('Cet apprenant ne fait pas partie de la sélection actuelle.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull()
  })
})

describe('export des statistiques (T-61)', () => {
  const EXPORTER = [...STAFF, 'exports.create']
  const file = (name: string) =>
    new Response('PK fictif', { status: 200, headers: { 'Content-Type': 'application/octet-stream', 'X-Export-Size': '9', 'Content-Disposition': `attachment; filename="${name}"` } })
  let saved: string[]
  beforeEach(() => {
    saved = []
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:fictif'), revokeObjectURL: vi.fn() })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download)
    })
  })

  it('Excel complet : mêmes filtres que l’écran, raccourci et tri, jamais la page ; bouton occupé puis fichier enregistré', async () => {
    let release: (r: Response) => void = () => undefined
    const api = mockApi({
      'GET /stats/learners': () => json(200, learners()),
      'GET /stats/export': () => new Promise<Response>((r) => {
        release = r
      }),
    }, user('administrateur', EXPORTER))
    renderAt('/statistiques?tab=learners&campus_ids=1&outcomes=none&quick=retenus&sort=passages&direction=desc&page=2')
    await screen.findByText('Prénom A Fictif-A')

    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    const menu = screen.getByRole('menu', { name: 'Formats d’export' })
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
      'xlsxExcel complet (.xlsx)Tous les onglets, filtres appliqués',
      'csvCSV de cette vue (.csv)Par apprenant',
    ])
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Excel complet/ }))

    expect(await screen.findByRole('button', { name: 'Préparation…' })).toHaveAttribute('aria-busy', 'true')
    expect(api.last('/stats/export')).toBe('/api/v1/stats/export?campus_ids[]=1&outcomes[]=none&format=xlsx&current_event_id=1&tab=learners&quick=retenus&sort=passages&direction=desc')
    act(() => release(file('jobdating-statistiques-20261216-1200.xlsx')))
    expect(await screen.findByRole('status')).toHaveTextContent('Fichier enregistré : jobdating-statistiques-20261216-1200.xlsx')
    expect(saved).toEqual(['jobdating-statistiques-20261216-1200.xlsx'])
    // Filtres de l'écran inchangés.
    expect(api.last('/stats/learners')).toContain('page=2')
  })

  it('CSV de la vue globale = détail des passages ; erreur 429 affichée sous le bouton, rien enregistré', async () => {
    const api = mockApi({
      'GET /stats/overview': () => json(200, overview()),
      'GET /stats/export': () => json(429, { message: 'Too Many Attempts.' }),
    }, user('cme', EXPORTER))
    renderAt('/statistiques?event_ids=1,2')
    await screen.findByText('80 %')

    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV de cette vue/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Trop d’exports à la suite. Réessayez dans une minute.')
    expect(api.last('/stats/export')).toBe('/api/v1/stats/export?event_ids[]=1&event_ids[]=2&format=csv&view=passages')
    expect(saved).toEqual([])
    expect(screen.getByRole('button', { name: 'Exporter' })).toHaveFocus()
  })

  it('vue en échec d’actualisation : export indisponible avec sa raison, puis disponible après « Réessayer » (contre-revue T-61, constat 1)', async () => {
    const api = mockApi({
      'GET /stats/companies': (_url, n) => (n === 2 ? json(500, { message: 'Erreur fictive.' }) : json(200, companies())),
      'GET /stats/learners': () => json(200, learners()),
      'GET /stats/export': () => file('jobdating-statistiques-companies-20261211-1000.csv'),
    }, user('administrateur', EXPORTER))
    renderAt('/statistiques?tab=companies')
    await screen.findByText('Entreprise Y fictive')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))

    // Aller-retour : la relecture de « Par entreprise » échoue, l'ancien résultat reste affiché avec un avertissement.
    fireEvent.click(screen.getByRole('tab', { name: 'Par apprenant' }))
    await screen.findByText('Prénom A Fictif-A')
    fireEvent.click(screen.getByRole('tab', { name: 'Par entreprise' }))
    expect(await screen.findByText(/Actualisation impossible/)).toBeInTheDocument()
    const button = screen.getByRole('button', { name: 'Exporter' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveAccessibleDescription('Chiffres non actualisés : réessayez.')
    fireEvent.click(button)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(api.last('/stats/export')).toBe('')

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(screen.queryByText(/Actualisation impossible/)).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))
    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV de cette vue/ }))
    expect(await screen.findByRole('status')).toHaveTextContent('jobdating-statistiques-companies-20261211-1000.csv')
    expect(api.last('/stats/export')).toContain('view=companies')
  })

  it('événement courant changé depuis l’affichage : refus 409 affiché, rien d’enregistré, chiffres relus (2e contre-revue T-61, constat 2)', async () => {
    const api = mockApi({
      'GET /stats/overview': () => json(200, overview()),
      'GET /stats/export': () => json(409, { message: 'L’événement courant a changé depuis l’affichage : actualisez la page avant d’exporter.', code: 'current_event_changed' }),
    }, user('administrateur', EXPORTER))
    renderAt('/statistiques')
    await screen.findByText('80 %')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))

    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Excel complet/ }))
    expect(await screen.findByText(/L’événement courant a changé depuis l’affichage/)).toBeInTheDocument()
    // L'écran affichait l'événement courant 1 : il est transmis pour être comparé dans l'instantané.
    expect(api.last('/stats/export')).toBe('/api/v1/stats/export?format=xlsx&current_event_id=1')
    expect(saved).toEqual([])
    await waitFor(() => expect(api.urls.filter((u) => u.includes('/stats/overview'))).toHaveLength(2))
  })

  it('options selon les droits : sans exports.create aucun bouton ; seul stats.learners → CSV de la vue « Par apprenant »', async () => {
    mockApi({ 'GET /stats/overview': () => json(200, overview()), 'GET /stats/learners': () => json(200, learners()) }, user('administrateur', STAFF))
    renderAt('/statistiques')
    await screen.findByText('80 %')
    expect(screen.queryByRole('button', { name: /Exporter/ })).not.toBeInTheDocument()
    cleanup()

    mockApi({ 'GET /stats/learners': () => json(200, learners()) }, user('cme', ['exports.create', 'stats.learners']))
    renderAt('/statistiques?tab=learners')
    await screen.findByText('Prénom A Fictif-A')
    expect(screen.getByRole('button', { name: 'Exporter (CSV)' })).not.toHaveAttribute('aria-haspopup')
  })
})
