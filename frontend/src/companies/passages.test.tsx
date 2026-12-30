import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser } from '../auth/types'
import type { LearnerRow, PassageList, PassageRow, PassageSummary } from './myPassagesApi'
import { hhmm, type Passage } from './passagesApi'

/**
 * « Mes passages », tableau de bord et menu (T-33, plan v1.2, § 3.5). Données fictives uniquement.
 */
const COMPANY: CurrentUser = {
  id: 9, first_name: 'Entreprise', last_name: 'Fictive', email: null, username: 'entreprise-fictive',
  role: 'entreprise', role_label: 'Entreprise', permissions: ['learners.view', 'cv.view', 'passages.create', 'passages.cancel', 'evaluations.update'], home: '/entreprise',
}
const ref = (id: number, label: string) => ({ id, label })
const EVENT = { id: 1, name: 'JobDating 2026/2027', date: '2026-12-15', location: 'Campus Fictif' }
const T1 = '2026-12-15T10:42:00+00:00'
const T2 = '2026-12-15T10:20:00+00:00'

function learner(id: number) {
  return { id, first_name: `Prénom${id}`, last_name: `Nom${id}`, filiere: ref(1, 'JAVA'), campus: ref(1, 'Campus Nord') }
}
function row(id: number, extra: Partial<PassageRow> = {}): PassageRow {
  return { id, status: 'a_evaluer', started_at: T1, ended_at: null, number: 1, learner: learner(id), outcome: null, opportunities: [], ...extra }
}
const context = (extra: Partial<PassageSummary> = {}) => ({
  state: 'open' as const, event: EVENT, placement: { floor: 'Étage 1', table_label: 'B12' }, phase: 'day' as const, can_write: true,
  counts: { passages: 2, learners: 2, to_evaluate: 1 }, ...extra,
})
function list(data: PassageRow[] | LearnerRow[], extra: Partial<PassageList> = {}): PassageList {
  return { ...context(), tabs: { all: 2, a_evaluer: 1, evalue: 1 }, view: 'passages', data, ...extra } as PassageList
}
function summary(extra: Partial<PassageSummary> = {}): PassageSummary {
  return { ...context(), recent: [row(5), row(6, { status: 'evalue', started_at: T2, outcome: { value: 'retenu', label: 'Adéquat' } })], ...extra }
}
const ROWS = [row(5), row(6, { status: 'evalue', started_at: T2, number: 2, outcome: { value: 'retenu', label: 'Adéquat' }, opportunities: ['Stage fictif'] })]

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
interface Call {
  method: string
  url: string
}

/** Faux serveur : « METHODE /chemin » → réponse (requête dans `url`). Tout appel inattendu échoue. */
function mockApi(routes: Record<string, Handler>) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      calls.push({ method, url })
      if (url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (url === '/api/v1/me') return json(200, { data: COMPANY })
      if (url.startsWith('/api/v1/referentials/')) return json(200, { data: [ref(1, 'JAVA'), ref(2, 'PHP')].map((r) => ({ ...r, active: true })) })
      const path = url.replace(/^\/api\/v1/, '').split('?')[0]
      const key = `${method} ${path}`
      const n = calls.filter((c) => `${c.method} ${c.url.replace(/^\/api\/v1/, '').split('?')[0]}` === key).length
      const handler = routes[key]
      if (!handler) throw new Error(`Appel inattendu : ${key}`)
      return handler(url, n)
    }),
  )
  return {
    calls,
    count: (path: string) => calls.filter((c) => c.url.replace(/^\/api\/v1/, '').split('?')[0] === path).length,
    writes: () => calls.filter((c) => c.method !== 'GET'),
  }
}

function setDesktop(desktop: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: desktop, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }))
}

/** `fresh` : données jamais périmées d'elles-mêmes (seule une invalidation provoque une relecture). */
function renderAt(entry: string | { pathname: string; search?: string; state?: unknown }, fresh = false) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, ...(fresh ? { staleTime: Infinity } : {}) } } })
  const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: [entry] })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { router, queryClient }
}

const companyEvent = (id = 1) => json(200, { data: { id, name: EVENT.name, date: EVENT.date, location: EVENT.location, floor: 'Étage 1', table_label: 'B12', program: [] } })

beforeEach(() => setDesktop(true))
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('« Mes passages »', () => {
  it('liste : compteurs, onglets, lignes, boutons d’ouverture sans création', async () => {
    const api = mockApi({ 'GET /me/passages': () => json(200, list(ROWS)), 'GET /me/passages/summary': () => json(200, summary()) })
    renderAt('/entreprise/passages')
    const rows = await screen.findByRole('list', { name: 'Passages' })
    expect(within(rows).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: 'Mes passages' })).toBeInTheDocument()
    expect(screen.getByText(/Uniquement les passages de votre entreprise · JobDating 2026\/2027/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tous (2)' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'À évaluer (1)' })).toBeInTheDocument()
    expect(screen.getByText('apprenants distincts')).toBeInTheDocument()
    const second = within(rows).getAllByRole('listitem')[1]
    expect(within(second).getByText('Stage fictif')).toBeInTheDocument()
    expect(within(second).getByText(/Campus Nord · 2e entretien/)).toBeInTheDocument()
    expect(within(second).getAllByText(hhmm(T2)).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Compléter : Prénom5 Nom5' })).toHaveAttribute('href', '/entreprise/entretien/5')
    expect(screen.getByRole('link', { name: 'Modifier : Prénom6 Nom6' })).toHaveAttribute('href', '/entreprise/entretien/6')
    expect(screen.queryByRole('button', { name: /Exporter/ })).not.toBeInTheDocument()
    expect(api.writes()).toHaveLength(0)
  })

  it('après le jour J : « Voir le passage » / « Voir l’évaluation »', async () => {
    mockApi({ 'GET /me/passages': () => json(200, list(ROWS, { can_write: false, phase: 'after' })), 'GET /me/passages/summary': () => json(200, summary({ can_write: false, phase: 'after' })) })
    renderAt('/entreprise/passages')
    expect(await screen.findByRole('link', { name: 'Voir le passage : Prénom5 Nom5' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voir l’évaluation : Prénom6 Nom6' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Compléter|Modifier/ })).not.toBeInTheDocument()
  })

  it('onglet et filtres : dans l’adresse et la requête ; retour d’un passage avec les mêmes filtres', async () => {
    const api = mockApi({
      'GET /me/passages': () => json(200, list(ROWS)),
      'GET /me/passages/summary': () => json(200, summary()),
      'GET /me/passages/5': () => json(200, { data: { id: 5, status: 'a_evaluer', started_at: T1, ended_at: null, number: 1, can_write: true, learner: { ...learner(5), email: null, school_class: ref(1, 'Classe'), promotion: ref(1, 'Promo'), meetings: 1, competences: [], cv: null }, evaluation: null } satisfies Passage }),
      'GET /me/evaluation-options': () => json(200, { data: { opportunities: [], strengths: [], improvements: [], recruiters: [], last_recruiter_id: null } }),
    })
    const { router } = renderAt('/entreprise/passages')
    await screen.findByRole('list', { name: 'Passages' })
    fireEvent.click(screen.getByRole('button', { name: 'À évaluer (1)' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Suite envisagée' }), { target: { value: 'none' } })
    await waitFor(() => expect(router.state.location.search).toBe('?status=a_evaluer&outcome=none'))
    await waitFor(() => expect(api.calls.some((c) => c.url === '/api/v1/me/passages?status=a_evaluer&outcome=none')).toBe(true))

    fireEvent.click(screen.getByRole('link', { name: 'Compléter : Prénom5 Nom5' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Mes passages' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/entreprise/passages'))
    expect(router.state.location.search).toBe('?status=a_evaluer&outcome=none')
  })

  it('vue par apprenant : nombre de passages, dernier passage et son bouton', async () => {
    const rows: LearnerRow[] = [{ learner: learner(7), meetings: 3, last: { id: 70, started_at: T1, status: 'a_evaluer', number: 3 } }]
    const api = mockApi({ 'GET /me/passages': (url) => json(200, url.includes('view=learners') ? list(rows, { view: 'learners' }) : list(ROWS)), 'GET /me/passages/summary': () => json(200, summary()) })
    renderAt('/entreprise/passages')
    await screen.findByRole('list', { name: 'Passages' })
    fireEvent.click(screen.getByRole('button', { name: 'Vue par apprenant' }))
    const groups = await screen.findByRole('list', { name: 'Apprenants rencontrés' })
    expect(within(groups).getByText('3 passages')).toBeInTheDocument()
    expect(within(groups).getByRole('link', { name: 'Compléter : Prénom7 Nom7' })).toHaveAttribute('href', '/entreprise/entretien/70')
    expect(api.writes()).toHaveLength(0)
  })

  it('réponse retardée d’un ancien filtre : jamais affichée à la place du nouveau', async () => {
    const old = deferred()
    mockApi({
      'GET /me/passages': (url) => (url.includes('status=a_evaluer') ? old.promise : url.includes('status=evalue') ? json(200, list([ROWS[1]])) : json(200, list(ROWS))),
      'GET /me/passages/summary': () => json(200, summary()),
    })
    renderAt('/entreprise/passages')
    await screen.findByRole('list', { name: 'Passages' })
    fireEvent.click(screen.getByRole('button', { name: 'À évaluer (1)' }))
    // Pendant le chargement, les onglets ne montrent plus d'anciens nombres (revue du code T-33, constat 1).
    fireEvent.click(screen.getByRole('button', { name: /^Évalués/ }))
    expect(await screen.findByRole('link', { name: 'Modifier : Prénom6 Nom6' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Compléter : Prénom5 Nom5' })).not.toBeInTheDocument()
    // La réponse de l'ancien onglet arrive ensuite : elle ne remplace pas la liste affichée.
    await act(async () => old.resolve(json(200, list([ROWS[0]]))))
    expect(screen.queryByRole('link', { name: 'Compléter : Prénom5 Nom5' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Évalués/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('états : erreur puis Réessayer, non inscrite, vide, filtres sans résultat', async () => {
    let answer: () => Response = () => json(503, { message: 'Service indisponible.' })
    mockApi({ 'GET /me/passages': () => answer(), 'GET /me/passages/summary': () => json(200, summary()) })
    renderAt('/entreprise/passages')
    expect(await screen.findByText('Vos passages n’ont pas pu être chargés.')).toBeInTheDocument()
    answer = () => json(200, list([], { counts: { passages: 0, learners: 0, to_evaluate: 0 }, tabs: { all: 0, a_evaluer: 0, evalue: 0 } }))
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('Aucun passage pour l’instant.')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Suite envisagée' }), { target: { value: 'retenu' } })
    expect(await screen.findByText('Aucun passage ne correspond à ces critères.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }))
    expect(await screen.findByText('Aucun passage pour l’instant.')).toBeInTheDocument()

    answer = () => json(200, { state: 'not_participating', event: null, placement: null, phase: null, can_write: false, counts: { passages: 0, learners: 0, to_evaluate: 0 }, tabs: { all: 0, a_evaluer: 0, evalue: 0 }, view: 'passages', data: [] })
    fireEvent.change(screen.getByRole('combobox', { name: 'Suite envisagée' }), { target: { value: 'non_retenu' } })
    expect(await screen.findByText(/ne participe pas à l’événement de cette année/)).toBeInTheDocument()
  })

  it('changement de filtre : anciennes lignes et anciens chiffres jamais montrés pendant le chargement', async () => {
    const next = deferred()
    mockApi({
      'GET /me/passages': (url) => (url.includes('outcome=non_retenu') ? next.promise : json(200, list(ROWS))),
      'GET /me/passages/summary': () => json(200, summary()),
    })
    const { router } = renderAt('/entreprise/passages')
    expect(await screen.findByRole('link', { name: 'Modifier : Prénom6 Nom6' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Suite envisagée' }), { target: { value: 'non_retenu' } })
    await waitFor(() => expect(router.state.location.search).toBe('?outcome=non_retenu'))
    expect(screen.queryByRole('link', { name: 'Modifier : Prénom6 Nom6' })).not.toBeInTheDocument()
    expect(screen.queryByText('apprenants distincts')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tous' })).toBeInTheDocument()
    expect(screen.getByRole('status', { name: 'Chargement…' })).toBeInTheDocument()
    await act(async () => next.resolve(json(200, list([], { counts: { passages: 0, learners: 0, to_evaluate: 0 }, tabs: { all: 0, a_evaluer: 0, evalue: 0 } }))))
    expect(await screen.findByText('Aucun passage ne correspond à ces critères.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tous (0)' })).toBeInTheDocument()
  })

  it('message de retour d’un passage affiché une fois', async () => {
    mockApi({ 'GET /me/passages': () => json(200, list(ROWS)), 'GET /me/passages/summary': () => json(200, summary()) })
    renderAt({ pathname: '/entreprise/passages', state: { passageNotice: 'Évaluation de Prénom6 Nom6 enregistrée.' } })
    expect(await screen.findByText('Évaluation de Prénom6 Nom6 enregistrée.')).toBeInTheDocument()
  })
})

describe('Tableau de bord', () => {
  it('jour J : recherche, bandeau, compteurs, derniers passages', async () => {
    mockApi({ 'GET /me/company-event': () => companyEvent(), 'GET /me/passages/summary': () => json(200, summary()) })
    renderAt('/entreprise')
    expect(await screen.findByRole('link', { name: /1 entretien à évaluer avant la fin de la journée/ })).toHaveAttribute('href', '/entreprise/passages?status=a_evaluer')
    expect(screen.getByRole('link', { name: /Rechercher un apprenant/ })).toHaveAttribute('href', '/entreprise/apprenants')
    const day = screen.getByRole('region', { name: 'Votre journée' })
    expect(within(day).getByText('apprenants rencontrés')).toBeInTheDocument()
    const recent = screen.getByRole('region', { name: 'Derniers passages' })
    expect(within(recent).getByRole('link', { name: /Prénom5 Nom5/ })).toHaveAttribute('href', '/entreprise/entretien/5')
    expect(screen.queryByText('L’événement est terminé')).not.toBeInTheDocument()
  })

  it('après l’événement : carte de fin ; avant : ni bandeau ni carte', async () => {
    let phase: 'after' | 'before' = 'after'
    mockApi({ 'GET /me/company-event': () => companyEvent(), 'GET /me/passages/summary': () => json(200, summary({ phase, can_write: false, counts: { passages: 4, learners: 4, to_evaluate: 2 } })) })
    const { queryClient } = renderAt('/entreprise')
    expect(await screen.findByRole('heading', { name: 'L’événement est terminé' })).toBeInTheDocument()
    expect(screen.getByText('2 passages sont restés « À évaluer ».')).toBeInTheDocument()
    expect(screen.queryByText(/avant la fin de la journée/)).not.toBeInTheDocument()

    phase = 'before'
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['my-passages-summary'] })
    })
    await waitFor(() => expect(screen.queryByText('L’événement est terminé')).not.toBeInTheDocument())
    expect(screen.queryByText(/avant la fin de la journée/)).not.toBeInTheDocument()
  })

  it('résumé en échec : message et Réessayer, jamais de zéro ; programme intact', async () => {
    let answer: () => Response = () => json(503, { message: 'Indisponible.' })
    mockApi({ 'GET /me/company-event': () => companyEvent(), 'GET /me/passages/summary': () => answer() })
    renderAt('/entreprise')
    expect(await screen.findByText('Vos passages n’ont pas pu être chargés.')).toBeInTheDocument()
    expect(screen.getByText(/Votre emplacement/)).toBeInTheDocument()
    expect(screen.queryByText('à évaluer')).not.toBeInTheDocument()
    expect(screen.queryByText(/0 entretien/)).not.toBeInTheDocument()
    answer = () => json(200, summary())
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('region', { name: 'Votre journée' })).toBeInTheDocument()
  })

  it('événement courant changé : résumé d’un autre événement masqué, puis relu', async () => {
    // Première réponse : ancien événement (99), retenue ; la relecture donne l'événement de l'accueil.
    const late = deferred()
    const api = mockApi({ 'GET /me/company-event': () => companyEvent(1), 'GET /me/passages/summary': (_url, n) => (n === 1 ? late.promise : json(200, summary())) })
    renderAt('/entreprise')
    await screen.findByText(/Votre emplacement/)
    await act(async () => late.resolve(json(200, summary({ event: { ...EVENT, id: 99 } }))))
    // Jamais les chiffres de l'ancien événement sous le nom du nouveau.
    expect(screen.queryByText(/à évaluer avant la fin/)).not.toBeInTheDocument()
    await waitFor(() => expect(api.count('/me/passages/summary')).toBe(2))
    expect(await screen.findByRole('region', { name: 'Votre journée' })).toBeInTheDocument()
  })

  it('entreprise non inscrite au nouvel événement : aucun chiffre affiché', async () => {
    mockApi({
      'GET /me/company-event': () => companyEvent(1),
      'GET /me/passages/summary': () => json(200, { state: 'not_participating', event: null, placement: null, phase: null, can_write: false, counts: { passages: 0, learners: 0, to_evaluate: 0 }, recent: [] }),
    })
    renderAt('/entreprise')
    expect(await screen.findByText('Mise à jour de vos passages…')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Votre journée' })).not.toBeInTheDocument()
  })
})

describe('Menu et écran « Apprenants »', () => {
  it('pastille « à évaluer » ; masquée à zéro et en cas d’échec', async () => {
    let answer: () => Response = () => json(200, summary({ counts: { passages: 3, learners: 3, to_evaluate: 2 } }))
    mockApi({ 'GET /me/passages': () => json(200, list(ROWS)), 'GET /me/passages/summary': () => answer() })
    const { queryClient } = renderAt('/entreprise/passages')
    const nav = await screen.findByRole('navigation', { name: 'Navigation principale' })
    expect(await within(nav).findByRole('link', { name: /Mes passages, 2 à évaluer/ })).toBeInTheDocument()

    answer = () => json(200, summary({ counts: { passages: 3, learners: 3, to_evaluate: 0 } }))
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['my-passages-summary'] })
    })
    await waitFor(() => expect(within(nav).getByRole('link', { name: 'Mes passages' })).toBeInTheDocument())

    // Succès puis relecture en échec : l'ancien nombre n'est plus montré ; reprise : il revient.
    answer = () => json(200, summary({ counts: { passages: 3, learners: 3, to_evaluate: 1 } }))
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['my-passages-summary'] })
    })
    expect(await within(nav).findByRole('link', { name: /Mes passages, 1 à évaluer/ })).toBeInTheDocument()
    answer = () => json(503, { message: 'Indisponible.' })
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['my-passages-summary'] }).catch(() => undefined)
    })
    await waitFor(() => expect(within(nav).getByRole('link', { name: 'Mes passages' })).toBeInTheDocument())
    answer = () => json(200, summary({ counts: { passages: 3, learners: 3, to_evaluate: 1 } }))
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['my-passages-summary'] })
    })
    expect(await within(nav).findByRole('link', { name: /Mes passages, 1 à évaluer/ })).toBeInTheDocument()
  })

  it('rappel sur « Apprenants » : masqué après une relecture en échec, puis de retour', async () => {
    let answer: () => Response = () => json(200, summary({ counts: { passages: 3, learners: 3, to_evaluate: 1 } }))
    mockApi({
      'GET /me/event-learners': () => json(200, { state: 'open', event: EVENT, placement: { floor: null, table_label: null }, data: [], meta: { current_page: 1, last_page: 1, total: 0 } }),
      'GET /me/passages/summary': () => answer(),
    })
    const { queryClient } = renderAt('/entreprise/apprenants')
    expect(await screen.findByRole('link', { name: /1 passage à évaluer/ })).toBeInTheDocument()
    answer = () => json(503, { message: 'Indisponible.' })
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['my-passages-summary'] }).catch(() => undefined)
    })
    await waitFor(() => expect(screen.queryByRole('link', { name: /passage à évaluer/ })).not.toBeInTheDocument())
    answer = () => json(200, summary({ counts: { passages: 3, learners: 3, to_evaluate: 1 } }))
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['my-passages-summary'] })
    })
    expect(await screen.findByRole('link', { name: /1 passage à évaluer/ })).toBeInTheDocument()
  })

  it('téléphone : « Mon compte » mène au profil', async () => {
    setDesktop(false)
    mockApi({ 'GET /me/passages': () => json(200, list(ROWS)), 'GET /me/passages/summary': () => json(200, summary()) })
    const { router } = renderAt('/entreprise/passages')
    const account = await screen.findByRole('link', { name: 'Mon compte' })
    account.focus()
    expect(account).toHaveFocus()
    fireEvent.click(account)
    await waitFor(() => expect(router.state.location.pathname).toBe('/profil'))
    expect(await screen.findByRole('heading', { name: 'Mon profil' })).toBeInTheDocument()
  })

  it('« Apprenants » rappelle les passages à évaluer', async () => {
    mockApi({
      'GET /me/event-learners': () => json(200, { state: 'open', event: EVENT, placement: { floor: null, table_label: null }, data: [], meta: { current_page: 1, last_page: 1, total: 0 } }),
      'GET /me/passages/summary': () => json(200, summary({ counts: { passages: 3, learners: 3, to_evaluate: 2 } })),
    })
    renderAt('/entreprise/apprenants')
    expect(await screen.findByRole('link', { name: /2 passages à évaluer/ })).toHaveAttribute('href', '/entreprise/passages?status=a_evaluer')
  })

  it('après une sauvegarde acceptée de la grille : résumé relu', async () => {
    const api = mockApi({
      'GET /me/passages/summary': () => json(200, summary()),
      'GET /me/passages/5': () => json(200, { data: { id: 5, status: 'a_evaluer', started_at: T1, ended_at: null, number: 1, can_write: true, learner: { ...learner(5), email: null, school_class: ref(1, 'Classe'), promotion: ref(1, 'Promo'), meetings: 1, competences: [], cv: null }, evaluation: null } }),
      'PATCH /me/passages/5/evaluation': () => json(200, { data: { outcome: 'retenu', level_technical: null, level_communication: null, level_motivation: null, level_fit: null, comment: null, opportunity: null, opportunity_other: null, strengths: [], improvements: [], followup_requested: false, recruiter: null, updated_at: T1 }, saved_at: T1, replayed: false }),
      'GET /me/evaluation-options': () => json(200, { data: { opportunities: [], strengths: [], improvements: [], recruiters: [], last_recruiter_id: null } }),
    })
    renderAt({ pathname: '/entreprise/entretien/5', state: { listUrl: '/entreprise/passages' } })
    await waitFor(() => expect(api.count('/me/passages/summary')).toBe(1))
    fireEvent.click(await screen.findByRole('button', { name: /^Adéquat/ }))
    await waitFor(() => expect(api.count('/me/passages/summary')).toBeGreaterThanOrEqual(2))
  })

  // Liste chargée et jamais périmée d'elle-même : seule l'invalidation après l'écriture la fait relire.
  const sheetPassage = (status: 'a_evaluer' | 'evalue' | 'annule') => ({ id: 5, status, started_at: T1, ended_at: status === 'evalue' ? T1 : null, number: status === 'annule' ? null : 1, can_write: true, learner: { ...learner(5), email: null, school_class: ref(1, 'Classe'), promotion: ref(1, 'Promo'), meetings: 1, competences: [], cv: null }, evaluation: null })

  it.each([
    ['Terminer', 'POST /me/passages/5/finish', 'evalue'],
    ['Annuler', 'POST /me/passages/5/cancel', 'annule'],
  ] as const)('après %s : « Mes passages » et résumé relus', async (action, route, status) => {
    let written = false
    const api = mockApi({
      'GET /me/passages': () => json(200, list(written ? [ROWS[1]] : ROWS)),
      'GET /me/passages/summary': () => json(200, summary()),
      'GET /me/passages/5': () => json(200, { data: sheetPassage('a_evaluer') }),
      [route]: () => {
        written = true
        return json(200, { data: sheetPassage(status) })
      },
      'GET /me/evaluation-options': () => json(200, { data: { opportunities: [], strengths: [], improvements: [], recruiters: [], last_recruiter_id: null } }),
    })
    renderAt('/entreprise/passages', true)
    fireEvent.click(await screen.findByRole('link', { name: 'Compléter : Prénom5 Nom5' }))
    if (action === 'Terminer') fireEvent.click(await screen.findByRole('button', { name: 'Terminer l’entretien' }))
    else {
      fireEvent.click(await screen.findByRole('button', { name: 'Autres actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Annuler ce passage' }))
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }))
    }
    // Retour sur « Mes passages » : la liste est relue et l'ancienne ligne a disparu.
    await waitFor(() => expect(api.count('/me/passages')).toBe(2))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Compléter : Prénom5 Nom5' })).not.toBeInTheDocument())
    expect(api.count('/me/passages/summary')).toBeGreaterThanOrEqual(2)
  })

  it('après un démarrage depuis la fiche : « Mes passages » relu', async () => {
    let started = false
    const api = mockApi({
      'GET /me/passages': () => json(200, list(started ? ROWS : [ROWS[1]])),
      'GET /me/passages/summary': () => json(200, summary()),
      'GET /me/event-learners/5': () => json(200, { data: { ...learner(5), email: 'apprenant5@example.test', school_class: ref(1, 'Classe'), promotion: ref(1, 'Promo'), meetings: 0, competences: [], cv: null, last_meeting: null, can_start: true } }),
      'POST /me/passages': () => {
        started = true
        return json(201, { data: sheetPassage('a_evaluer') })
      },
      'GET /me/passages/5': () => json(200, { data: sheetPassage('a_evaluer') }),
      'GET /me/evaluation-options': () => json(200, { data: { opportunities: [], strengths: [], improvements: [], recruiters: [], last_recruiter_id: null } }),
    })
    const { router } = renderAt('/entreprise/passages', true)
    await screen.findByRole('link', { name: 'Modifier : Prénom6 Nom6' })
    await act(async () => router.navigate('/entreprise/apprenants/5'))
    const start = await screen.findByRole('button', { name: 'Démarrer l’entretien' })
    await waitFor(() => expect(start).toBeEnabled())
    fireEvent.click(start)
    await screen.findByRole('heading', { name: 'Entretien en cours' })
    await act(async () => router.navigate('/entreprise/passages'))
    expect(await screen.findByRole('link', { name: 'Compléter : Prénom5 Nom5' })).toBeInTheDocument()
    expect(api.count('/me/passages')).toBeGreaterThanOrEqual(2)
  })

  it('retour vers l’accueil après Terminer : message affiché une fois', async () => {
    mockApi({
      'GET /me/company-event': () => companyEvent(),
      'GET /me/passages/summary': () => json(200, summary()),
      'GET /me/passages/5': () => json(200, { data: sheetPassage('a_evaluer') }),
      'POST /me/passages/5/finish': () => json(200, { data: sheetPassage('evalue') }),
      'GET /me/evaluation-options': () => json(200, { data: { opportunities: [], strengths: [], improvements: [], recruiters: [], last_recruiter_id: null } }),
    })
    const { router } = renderAt('/entreprise')
    const recent = await screen.findByRole('region', { name: 'Derniers passages' })
    fireEvent.click(within(recent).getByRole('link', { name: /Prénom5 Nom5/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Terminer l’entretien' }))
    expect(await screen.findByText('Entretien avec Prénom5 Nom5 terminé.')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entreprise')
    await waitFor(() => expect(router.state.location.state).toBeNull())
  })
})

describe('export de « Mes passages » (T-61)', () => {
  let saved: string[]
  beforeEach(() => {
    saved = []
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:fictif'), revokeObjectURL: vi.fn() })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download)
    })
  })
  afterEach(() => {
    COMPANY.permissions = COMPANY.permissions.filter((p) => p !== 'exports.create')
  })

  it('nouveau filtre en cours de chargement : export indisponible, puis disponible (revue T-61, constat 2)', async () => {
    COMPANY.permissions = [...COMPANY.permissions, 'exports.create']
    const later = deferred()
    mockApi({ 'GET /me/passages': (url) => (url.includes('view=learners') ? later.promise : json(200, list(ROWS))) })
    renderAt('/entreprise/passages')
    await screen.findByText('Prénom5 Nom5')
    expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled')

    fireEvent.click(screen.getByRole('button', { name: 'Vue par apprenant' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).toHaveAttribute('aria-disabled', 'true'))
    act(() => later.resolve(json(200, list([], { view: 'learners' }))))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))
  })

  it('relecture du MÊME filtre en cours : export indisponible jusqu’à la réponse (2e contre-revue T-61, suggestion 5)', async () => {
    COMPANY.permissions = [...COMPANY.permissions, 'exports.create']
    const later = deferred()
    const api = mockApi({ 'GET /me/passages': (_url, n) => (n === 2 ? later.promise : json(200, list(ROWS))) })
    const { queryClient } = renderAt('/entreprise/passages')
    await screen.findByText('Prénom5 Nom5')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))

    act(() => {
      void queryClient.invalidateQueries()
    })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).toHaveAttribute('aria-disabled', 'true'))
    // Mêmes filtres : la liste reste affichée, mais l'export attend la relecture.
    expect(screen.getByText('Prénom5 Nom5')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(api.count('/me/passages/export')).toBe(0)
    act(() => later.resolve(json(200, list(ROWS))))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))
  })

  it('refus 409 (événement courant changé) : rien d’enregistré, liste relue, l’essai suivant transmet le nouvel événement (3e contre-revue T-61, suggestion 3)', async () => {
    COMPANY.permissions = [...COMPANY.permissions, 'exports.create']
    const e2 = { ...EVENT, id: 2, name: 'JobDating 2027/2028' }
    const csv = '\uFEFFExport : Mes passages\n'
    const api = mockApi({
      'GET /me/passages': (_url, n) => json(200, n === 1 ? list(ROWS) : list(ROWS, { event: e2 })),
      'GET /me/passages/export': (_url, n) => n === 1
        ? json(409, { message: 'L’événement courant a changé depuis l’affichage : actualisez la page avant d’exporter.', code: 'current_event_changed' })
        : new Response(csv, { status: 200, headers: { 'Content-Type': 'text/csv; charset=UTF-8', 'X-Export-Size': String(new TextEncoder().encode(csv).byteLength), 'Content-Disposition': 'attachment; filename="jobdating-mes-passages-20261214-1000.csv"' } }),
    })
    renderAt('/entreprise/passages')
    await screen.findByText('Prénom5 Nom5')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))

    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV/ }))
    expect(await screen.findByText(/L’événement courant a changé depuis l’affichage/)).toBeInTheDocument()
    expect(saved).toEqual([])
    // Liste relue : elle affiche maintenant le nouvel événement courant.
    await waitFor(() => expect(api.count('/me/passages')).toBe(2))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))

    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV/ }))
    expect(await screen.findByRole('status')).toHaveTextContent('jobdating-mes-passages-20261214-1000.csv')
    expect(api.calls.filter((c) => c.url.startsWith('/api/v1/me/passages/export')).map((c) => c.url)).toEqual([
      '/api/v1/me/passages/export?format=csv&current_event_id=1',
      '/api/v1/me/passages/export?format=csv&current_event_id=2',
    ])
    expect(saved).toEqual(['jobdating-mes-passages-20261214-1000.csv'])
  })

  it('sans exports.create : aucun bouton', async () => {
    mockApi({ 'GET /me/passages': () => json(200, list(ROWS)) })
    renderAt('/entreprise/passages')
    await screen.findByText('Prénom5 Nom5')
    expect(screen.queryByRole('button', { name: /Exporter/ })).not.toBeInTheDocument()
  })

  it('CSV et Excel : filtres et vue actifs envoyés ; erreur 500 affichée ; fichier enregistré', async () => {
    COMPANY.permissions = [...COMPANY.permissions, 'exports.create']
    const csv = '﻿Export : Mes passages\n'
    const api = mockApi({
      'GET /me/passages': (url) => json(200, url.includes('view=learners') ? list([], { view: 'learners' }) : list(ROWS)),
      'GET /me/passages/export': (_url, n) => n === 1
        ? json(500, { message: 'L’export n’a pas pu être préparé. Réessayez dans quelques instants.' })
        : new Response(csv, { status: 200, headers: { 'Content-Type': 'text/csv; charset=UTF-8', 'X-Export-Size': String(new TextEncoder().encode(csv).byteLength), 'Content-Disposition': 'attachment; filename="jobdating-mes-passages-par-apprenant-20261215-1100.csv"' } }),
    })
    renderAt('/entreprise/passages?status=evalue&campus_id=1&outcome=retenu&view=learners')
    await waitFor(() => expect(api.count('/me/passages')).toBeGreaterThan(0))

    fireEvent.click(await screen.findByRole('button', { name: 'Exporter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Excel/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('L’export n’a pas pu être préparé.')
    expect(saved).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV/ }))
    expect(await screen.findByRole('status')).toHaveTextContent('jobdating-mes-passages-par-apprenant-20261215-1100.csv')
    expect(saved).toEqual(['jobdating-mes-passages-par-apprenant-20261215-1100.csv'])
    expect(api.calls.filter((c) => c.url.startsWith('/api/v1/me/passages/export')).map((c) => c.url)).toEqual([
      '/api/v1/me/passages/export?status=evalue&campus_id=1&outcome=retenu&view=learners&format=xlsx&current_event_id=1',
      '/api/v1/me/passages/export?status=evalue&campus_id=1&outcome=retenu&view=learners&format=csv&current_event_id=1',
    ])
  })
})

describe('Passages régularisés par l’administration (T-43)', () => {
  it('mention et « Heure non renseignée » dans la liste et la vue par apprenant', async () => {
    setDesktop(true)
    const unknown = { started_at: '2026-12-15T00:00:00+00:00', start_time_known: false }
    mockApi({
      'GET /me/passages': (url) =>
        json(200, url.includes('view=learners') ? list([{ learner: learner(5), meetings: 1, last: { id: 5, status: 'a_evaluer', number: 1, ...unknown } }], { view: 'learners' } as Partial<PassageList>) : list([row(5, { ...unknown, admin_mention: 'created' }), row(6)])),
    })
    renderAt('/entreprise/passages')
    expect(await screen.findByText('Créé par l’administration')).toBeInTheDocument()
    expect(screen.getAllByText(/Heure non renseignée/).length).toBeGreaterThan(0)
    expect(document.body.textContent).not.toMatch(/00:00|01:00/)
    cleanup()
    renderAt({ pathname: '/entreprise/passages', search: '?view=learners' })
    expect(await screen.findByText(/dernier : heure non renseignée/)).toBeInTheDocument()
  })
})
