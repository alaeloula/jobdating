import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser } from '../auth/types'
import { startDateTime, startTime } from '../lib/passageTime'
import { followUpsUrl, type CorrectionLearner, type CorrectionOptions, type CorrectionPassage } from './api'

/** Régularisation d'un passage par l'administrateur (ADM-10, T-43). Données fictives uniquement ; le serveur juge des règles. */
const ALL = ['follow_up.view', 'follow_up.manage', 'passages.create', 'evaluations.update', 'passages.change_learner', 'passages.cancel']
const user = (role: CurrentUser['role'], permissions: string[] = ALL): CurrentUser => ({
  id: 1, first_name: 'Compte', last_name: 'Fictif', email: 'compte@example.test', username: null, role, role_label: role, permissions, home: '/pilotage',
})
const learner = (id: number, extra: Partial<CorrectionLearner> = {}): CorrectionLearner => ({ id, first_name: `Prénom ${id}`, last_name: `Fictif-${id}`, filiere: 'JAV – Java', class: 'CLASSE-A', campus: 'Campus Nord', account: 'actif', ...extra })
const EVENTS = [
  { id: 1, name: 'JobDating 2026/2027', date: '2026-12-15', current: true },
  { id: 2, name: 'JobDating 2025/2026', date: '2025-12-10', current: false },
]
const ENROLLED: CorrectionOptions = {
  events: EVENTS,
  companies: [{ id: 10, name: 'Entreprise X fictive', account: 'actif' }, { id: 11, name: 'Entreprise Y fictive', account: 'actif' }],
  learners: [learner(101), learner(102, { account: 'desactive' }), learner(103)],
}

function passage(extra: Partial<CorrectionPassage> = {}): CorrectionPassage {
  return {
    id: 7, status: 'a_evaluer', started_at: '2026-12-15T10:15:00+00:00', start_time_known: true, ended_at: null, admin_mention: null, cancelled_by_admin: false, can_write: true,
    event: { id: 1, name: 'JobDating 2026/2027', date: '2026-12-15', archived: false },
    company: { id: 10, name: 'Entreprise X fictive' },
    learner: learner(101),
    learner_changed_at: null,
    evaluation: null,
    options: { opportunities: [{ id: 1, label: 'Stage fictif' }], strengths: [], improvements: [], recruiters: [{ id: 5, name: 'Recruteur Fictif', email: null, phone: null, job_title: null }], last_recruiter_id: null },
    ...extra,
  }
}
const EVALUATION = {
  outcome: 'retenu', level_technical: null, level_communication: null, level_motivation: null, level_fit: null, comment: null,
  opportunity: null, opportunity_other: null, strengths: [], improvements: [], followup_requested: false, recruiter: null,
} as unknown as NonNullable<CorrectionPassage['evaluation']>

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
const refuse = (code: string, extra: object = {}) => json(409, { message: `Refus ${code}`, code, ...extra })

type Call = { method: string; url: string; body: Record<string, unknown> }
type Handler = (call: Call, n: number) => Response | Promise<Response>

function mockApi(routes: Record<string, Handler>, me = user('administrateur')) {
  const calls: Call[] = []
  const keyOf = (c: Call) => `${c.method} ${c.url.replace(/^\/api\/v1/, '').split('?')[0]}`
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = { method: init?.method ?? 'GET', url: decodeURIComponent(String(input)), body: init?.body ? JSON.parse(String(init.body)) : {} }
    if (call.url.startsWith('/sanctum')) return json(204)
    if (call.url === '/api/v1/me') return json(200, { data: me })
    if (call.url.includes('/notifications') || call.url.includes('/alerts')) return json(200, { data: [], unread: 0, count: 0 })
    calls.push(call)
    const key = keyOf(call)
    const handler = routes[key] ?? (key === 'GET /passage-corrections/options' ? (c: Call) => json(200, { data: c.url.includes('event_id') ? ENROLLED : { events: EVENTS, companies: [], learners: [] } }) : undefined)
    if (!handler) throw new Error(`Appel inattendu : ${key}`)
    return handler(call, calls.filter((c) => keyOf(c) === key).length)
  }))
  return { sent: (key: string) => calls.filter((c) => keyOf(c) === key).map((c) => c.body), urls: () => calls.map((c) => c.url) }
}

function renderAt(entry: string | { pathname: string; state: unknown }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
  const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: [entry] })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }))
  document.cookie = 'JOBDATING-XSRF=fictif'
  sessionStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('heure de début', () => {
  it('une heure inconnue n’est jamais affichée comme minuit', () => {
    const p = { started_at: '2026-12-14T23:00:00+00:00', start_time_known: false }
    const format = () => '00:00'
    expect(startTime(p, format)).toBe('Heure non renseignée')
    expect(startDateTime(p, format)).toMatch(/2026 · heure non renseignée$/)
    expect(startTime({ started_at: p.started_at }, format)).toBe('00:00')
  })

  it('retour : seule une adresse du suivi est acceptée', () => {
    expect(followUpsUrl({ followUps: '/suivi-passages?statuts=en_cours&passage=7' })).toBe('/suivi-passages?statuts=en_cours&passage=7')
    for (const bad of [null, {}, { followUps: '/comptes' }, { followUps: 'https://ailleurs.test/suivi-passages' }, { followUps: '/suivi-passages/7/corriger' }]) expect(followUpsUrl(bad)).toBe('/suivi-passages')
  })
})

describe('accès', () => {
  it.each(['cme', 'direction', 'entreprise', 'apprenant'] as const)('%s : ni création ni correction', async (role) => {
    const elsewhere = () => json(404, { message: 'Hors du test' })
    for (const url of ['/suivi-passages/nouveau', '/suivi-passages/7/corriger']) {
      const api = mockApi(new Proxy({}, { get: () => elsewhere }) as Record<string, Handler>, user(role))
      const router = renderAt(url)
      // Attendre la redirection : avant la lecture du compte, l'absence de la page ne prouve rien.
      await waitFor(() => expect(router.state.location.pathname).toBe('/pilotage'))
      expect(screen.queryByRole('heading', { name: /Ajouter un passage|Corriger un passage/ })).not.toBeInTheDocument()
      expect(api.urls().filter((u) => u.includes('/passage-corrections'))).toEqual([])
      cleanup()
    }
  })

  it('administrateur sans « créer » : renvoyé au suivi, aucune lecture des inscrits', async () => {
    const api = mockApi(new Proxy({}, { get: () => () => json(404, { message: 'Hors du test' }) }) as Record<string, Handler>, user('administrateur', ALL.filter((p) => p !== 'passages.create')))
    const router = renderAt('/suivi-passages/nouveau')
    await waitFor(() => expect(router.state.location.pathname).toBe('/suivi-passages'))
    expect(api.urls().filter((u) => u.includes('/passage-corrections'))).toEqual([])
  })

  it.each([
    ['passages.change_learner', 'Changer l’apprenant', 'Autres actions'],
    ['passages.cancel', 'Autres actions', 'Changer l’apprenant'],
  ])('correction sans « %s » : seul ce bouton disparaît', async (permission, gone, kept) => {
    mockApi({ 'GET /passage-corrections/7': () => json(200, { data: passage() }) }, user('administrateur', ALL.filter((p) => p !== permission)))
    renderAt('/suivi-passages/7/corriger')
    expect(await screen.findByRole('button', { name: kept })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marquer comme évalué' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: gone })).not.toBeInTheDocument()
  })
})

async function fill({ time = '11:15' }: { time?: string | null } = {}) {
  fireEvent.click(await screen.findByRole('button', { name: /Entreprise X fictive/ }))
  fireEvent.click(await screen.findByRole('button', { name: /Prénom 101/ }))
  if (time === null) fireEvent.click(screen.getByRole('checkbox', { name: /Je ne connais pas l’heure/ }))
  else fireEvent.change(screen.getByLabelText(/Heure de la rencontre/), { target: { value: time } })
}
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Créer le passage' }))

describe('ajouter un passage', () => {
  it('événement courant proposé, création puis page de correction', async () => {
    const api = mockApi({ 'POST /passage-corrections': () => json(201, { data: passage({ admin_mention: 'created' }) }), 'GET /passage-corrections/7': () => json(200, { data: passage({ admin_mention: 'created' }) }) })
    const router = renderAt('/suivi-passages/nouveau')
    expect(await screen.findByLabelText('Événement')).toHaveValue('1')
    await fill()
    submit()
    expect(await screen.findByText(/Passage créé\./)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/suivi-passages/7/corriger')
    expect(screen.getByText('Créé par l’administration')).toBeInTheDocument()
    expect(api.sent('POST /passage-corrections')[0]).toMatchObject({ event_id: 1, company_id: 10, learner_id: 101, time: '11:15', confirmed_meetings: 0 })
  })

  it('champs manquants : rien n’est envoyé ; heure inconnue : null explicite', async () => {
    const api = mockApi({ 'POST /passage-corrections': () => json(201, { data: passage({ start_time_known: false }) }), 'GET /passage-corrections/7': () => json(200, { data: passage({ start_time_known: false }) }) })
    renderAt('/suivi-passages/nouveau')
    await screen.findByRole('button', { name: /Entreprise X fictive/ })
    submit()
    expect(screen.getByText('Choisissez une entreprise.')).toBeInTheDocument()
    expect(screen.getByText('Choisissez un apprenant.')).toBeInTheDocument()
    expect(screen.getByText(/Indiquez l’heure/)).toBeInTheDocument()
    expect(api.sent('POST /passage-corrections')).toHaveLength(0)
    await fill({ time: null })
    submit()
    expect(await screen.findByText(/Heure non renseignée/)).toBeInTheDocument()
    expect(api.sent('POST /passage-corrections')[0].time).toBeNull()
  })

  it('recherche sans accent, compte désactivé signalé', async () => {
    mockApi({})
    renderAt('/suivi-passages/nouveau')
    const search = await screen.findByRole('searchbox', { name: 'Apprenant' })
    fireEvent.change(search, { target: { value: 'prenom 102' } })
    const list = screen.getByRole('list', { name: 'Apprenant : choix' })
    expect(within(list).getAllByRole('button')).toHaveLength(1)
    expect(within(list).getByText('Compte désactivé')).toBeInTheDocument()
    fireEvent.change(search, { target: { value: 'zzz' } })
    expect(screen.getByText('Aucun résultat.')).toBeInTheDocument()
  })

  it('rencontre déjà enregistrée : confirmation avec le nombre, reposée s’il change', async () => {
    const api = mockApi({
      'POST /passage-corrections': (_c, n) => (n < 3 ? refuse('meeting_exists', { meetings: n }) : json(201, { data: passage() })),
      'GET /passage-corrections/7': () => json(200, { data: passage() }),
    })
    renderAt('/suivi-passages/nouveau')
    await fill()
    submit()
    expect(await screen.findByText(/a déjà 1 passage avec/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter quand même' }))
    expect(await screen.findByText(/a déjà 2 passages avec/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter quand même' }))
    await screen.findByText(/Passage créé\./)
    expect(api.sent('POST /passage-corrections').map((b) => b.confirmed_meetings)).toEqual([0, 1, 2])
  })

  it('réponse perdue : saisie gardée, même identifiant renvoyé ; contenu changé : nouvel identifiant', async () => {
    const api = mockApi({ 'POST /passage-corrections': () => Promise.reject(new TypeError('réseau')) })
    renderAt('/suivi-passages/nouveau')
    await fill()
    submit()
    expect(await screen.findByText(/aucun doublon ne sera créé/)).toBeInTheDocument()
    submit()
    await waitFor(() => expect(api.sent('POST /passage-corrections')).toHaveLength(2))
    await screen.findByRole('button', { name: 'Créer le passage' })
    fireEvent.change(screen.getByLabelText(/Heure de la rencontre/), { target: { value: '11:20' } })
    submit()
    await waitFor(() => expect(api.sent('POST /passage-corrections')).toHaveLength(3))
    const ids = api.sent('POST /passage-corrections').map((b) => b.attempt_id)
    expect(ids[1]).toBe(ids[0])
    expect(ids[2]).not.toBe(ids[0])
  })

  it('réponse perdue puis page rechargée : même identifiant, un seul passage ; effacé après la réponse', async () => {
    const created = new Map<unknown, CorrectionPassage>()
    const api = mockApi({
      'POST /passage-corrections': (c, n) => {
        const known = created.has(c.body.attempt_id)
        if (!known) created.set(c.body.attempt_id, passage({ admin_mention: 'created' }))
        return n === 1 ? Promise.reject(new TypeError('réseau')) : json(known ? 200 : 201, { data: created.get(c.body.attempt_id) })
      },
      'GET /passage-corrections/7': () => json(200, { data: passage({ admin_mention: 'created' }) }),
    })
    renderAt('/suivi-passages/nouveau')
    await fill()
    submit()
    await screen.findByText(/aucun doublon ne sera créé/)
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('Fictif')
    cleanup()
    renderAt('/suivi-passages/nouveau')
    await fill()
    submit()
    await screen.findByText(/Passage créé\./)
    const ids = api.sent('POST /passage-corrections').map((b) => b.attempt_id)
    expect([ids.length, new Set(ids).size, created.size]).toEqual([2, 1, 1])
    expect(sessionStorage).toHaveLength(0)
  })

  /** Serveur fictif : un passage par identifiant ; `reply(n)` remplace la réponse du n-ième envoi, APRÈS l'enregistrement. */
  function creations(reply: (n: number) => Response | Promise<Response> | null, me = user('administrateur')) {
    const created = new Set<unknown>()
    let n = 0
    const routes: Record<string, Handler> = {
      'POST /passage-corrections': (c) => {
        n += 1
        const known = created.has(c.body.attempt_id)
        const special = reply(n)
        if (special === null || n === 1) created.add(c.body.attempt_id)
        return special ?? json(known ? 200 : 201, { data: passage({ admin_mention: 'created' }) })
      },
      'GET /passage-corrections/7': () => json(200, { data: passage({ admin_mention: 'created' }) }),
    }
    const api = mockApi(routes, me)
    return { created, ids: () => api.sent('POST /passage-corrections').map((b) => b.attempt_id), as: (other: CurrentUser) => mockApi(routes, other) }
  }
  const lost = () => Promise.reject(new TypeError('réseau'))
  const again = async (time?: string) => {
    cleanup()
    renderAt('/suivi-passages/nouveau')
    await fill({ time })
    submit()
  }

  it('réponse perdue, une AUTRE création, puis retour à la première : son identifiant est toujours là', async () => {
    const { created, ids } = creations((n) => (n === 1 ? lost() : null))
    await again()
    await screen.findByText(/aucun doublon ne sera créé/)
    fireEvent.change(screen.getByLabelText(/Heure de la rencontre/), { target: { value: '14:30' } })
    submit()
    await screen.findByText(/Passage créé\./)
    await again()
    await screen.findByText(/Passage créé\./)
    expect([ids()[2], ids()[1] === ids()[0], created.size]).toEqual([ids()[0], false, 2])
    expect(sessionStorage).toHaveLength(0)
  })

  it.each([
    ['réponse incomplète', () => json(201, {}), null],
    ['réponse perdue puis session finie', lost, () => json(401, { message: 'Session expirée' })],
    ['réponse perdue puis trop de demandes', lost, () => json(429, { message: 'Trop de demandes' })],
  ])('%s : après un rechargement, même identifiant et un seul passage', async (_label, first, second) => {
    const { created, ids } = creations((n) => (n === 1 ? first() : n === 2 && second ? second() : null))
    await again()
    await screen.findByText(/aucun doublon ne sera créé/)
    if (second) {
      submit()
      await waitFor(() => expect(ids()).toHaveLength(2))
      await act(async () => undefined)
    }
    await again()
    await screen.findByText(/Passage créé\./)
    expect([new Set(ids()).size, created.size]).toEqual([1, 1])
  })

  it('deux administrateurs dans le même onglet : chacun garde sa propre tentative', async () => {
    const { ids, as } = creations((n) => (n === 1 ? lost() : null))
    await again()
    await screen.findByText(/aucun doublon ne sera créé/)
    const other = as({ ...user('administrateur'), id: 2 })
    await again()
    await screen.findByText(/Passage créé\./)
    expect(other.sent('POST /passage-corrections')[0].attempt_id).not.toBe(ids()[0])
    const back = as(user('administrateur'))
    await again()
    await screen.findByText(/Passage créé\./)
    expect(back.sent('POST /passage-corrections')[0].attempt_id).toBe(ids()[0])
  })

  it('formulaire quitté, réponse tardive : ni la page ni l’autre création en attente ne sont touchées', async () => {
    let release: (response: Response) => void = () => undefined
    const { created, ids } = creations((n) => (n === 1 ? new Promise<Response>((resolve) => (release = resolve)) : n === 2 ? lost() : null))
    const router = renderAt('/suivi-passages/nouveau')
    await fill()
    submit()
    await waitFor(() => expect(ids()).toHaveLength(1))
    await act(() => router.navigate('/suivi-passages'))
    await act(() => router.navigate('/suivi-passages/nouveau'))
    await fill({ time: '14:30' })
    submit()
    await screen.findByText(/aucun doublon ne sera créé/)
    created.add(ids()[1])

    await act(async () => release(json(201, { data: passage() })))
    expect(router.state.location.pathname).toBe('/suivi-passages/nouveau')
    expect(screen.getByLabelText(/Heure de la rencontre/)).toHaveValue('14:30')
    await again('14:30')
    await screen.findByText(/Passage créé\./)
    expect([ids()[2] === ids()[1], new Set(ids()).size, created.size]).toEqual([true, 2, 2])
    expect(sessionStorage).toHaveLength(0)
  })

  it('refus définitif : l’identifiant ne resert jamais, même après un rechargement', async () => {
    const api = mockApi({ 'POST /passage-corrections': () => refuse('passage_learner_changed') })
    renderAt('/suivi-passages/nouveau')
    await fill()
    submit()
    await screen.findByText('Refus passage_learner_changed')
    submit()
    await waitFor(() => expect(api.sent('POST /passage-corrections')).toHaveLength(2))
    const ids = api.sent('POST /passage-corrections').map((b) => b.attempt_id)
    expect(ids[1]).not.toBe(ids[0])
    await waitFor(() => expect(sessionStorage).toHaveLength(0))
  })

  it('erreurs du serveur, aucun événement, chargement en échec puis réessayé', async () => {
    mockApi({ 'POST /passage-corrections': () => json(422, { message: 'x', errors: { time: ['Cette heure n’est pas encore passée.'] } }) })
    renderAt('/suivi-passages/nouveau')
    await fill()
    submit()
    expect(await screen.findByText('Cette heure n’est pas encore passée.')).toBeInTheDocument()
    cleanup()

    mockApi({ 'GET /passage-corrections/options': () => json(200, { data: { events: [], companies: [], learners: [] } }) })
    renderAt('/suivi-passages/nouveau')
    expect(await screen.findByText('Aucun événement ne peut recevoir de passage.')).toBeInTheDocument()
    cleanup()

    mockApi({ 'GET /passage-corrections/options': (c, n) => (n === 1 ? json(500, { message: 'Panne' }) : json(200, { data: c.url.includes('event_id') ? { ...ENROLLED, learners: [] } : ENROLLED })) })
    renderAt('/suivi-passages/nouveau')
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('Aucun apprenant inscrit à cet événement.')).toBeInTheDocument()
  })
})

describe('corriger un passage', () => {
  const open = async (routes: Record<string, Handler>, first: Partial<CorrectionPassage> = {}) => {
    const api = mockApi({ 'GET /passage-corrections/7': () => json(200, { data: passage(first) }), ...routes })
    const router = renderAt('/suivi-passages/7/corriger')
    await screen.findByRole('heading', { name: /Prénom 101/ })
    return { api, router }
  }
  const adequate = () => fireEvent.click(screen.getByRole('button', { name: /^Adéquat/ }))

  it('grille sauvegardée par la route de l’administrateur, avec l’apprenant affiché ; ni CV ni ajout de recruteur', async () => {
    const { api } = await open({ 'PATCH /passage-corrections/7/evaluation': () => json(200, { data: EVALUATION, saved_at: '2026-12-16T12:00:00+00:00', replayed: false }) })
    adequate()
    await waitFor(() => expect(api.sent('PATCH /passage-corrections/7/evaluation')).toHaveLength(1))
    expect(api.sent('PATCH /passage-corrections/7/evaluation')[0]).toMatchObject({ outcome: 'retenu', shown_learner_id: 101 })
    expect(await screen.findByText('Modifié par l’administration')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('switch', { name: 'Je souhaite revoir cet apprenant' }))
    expect(screen.getByRole('radio', { name: /Recruteur Fictif/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ajouter un recruteur/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/CV/)).not.toBeInTheDocument()
    expect(api.urls().some((u) => u.includes('/me/passages') || u.includes('/cv'))).toBe(false)
  })

  it('marquer comme évalué, puis annuler avec confirmation', async () => {
    const { api } = await open({
      'POST /passage-corrections/7/finish': () => json(200, { data: passage({ status: 'evalue', admin_mention: 'updated' }) }),
      'POST /passage-corrections/7/cancel': () => json(200, { data: passage({ status: 'annule', cancelled_by_admin: true, can_write: false }) }),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Marquer comme évalué' }))
    expect(await screen.findByText('Passage marqué comme évalué.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marquer comme évalué' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Autres actions' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Annuler ce passage' }))
    expect(api.sent('POST /passage-corrections/7/cancel')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }))
    expect(await screen.findByText('Passage annulé par l’administration')).toBeInTheDocument()
    expect(api.sent('POST /passage-corrections/7/cancel')).toEqual([{ shown_learner_id: 101 }])
    expect(screen.queryByRole('button', { name: 'Changer l’apprenant' })).not.toBeInTheDocument()
  })

  it('changer l’apprenant : les deux noms, doublon confirmé, puis envois avec le nouvel apprenant', async () => {
    const { api } = await open({
      'PATCH /passage-corrections/7/learner': (_c, n) => (n === 1 ? refuse('meeting_exists', { meetings: 1 }) : json(200, { data: passage({ learner: learner(103), admin_mention: 'updated' }) })),
      'PATCH /passage-corrections/7/evaluation': () => json(200, { data: EVALUATION, saved_at: '2026-12-16T12:00:00+00:00', replayed: false }),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Changer l’apprenant' }))
    const dialog = await screen.findByRole('dialog', { name: 'Changer l’apprenant' })
    // L'apprenant actuel n'est pas proposé.
    await within(dialog).findByRole('button', { name: /Prénom 103/ })
    expect(within(dialog).queryByRole('button', { name: /Prénom 101/ })).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: /Prénom 103/ }))
    expect(within(dialog).getByText('Prénom 101 Fictif-101')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Changer l’apprenant' }))
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Changer quand même' }))
    expect(await screen.findByText(/le passage est maintenant celui de Prénom 103/)).toBeInTheDocument()
    expect(screen.queryByText(/changé entre-temps/)).not.toBeInTheDocument()
    expect(api.sent('PATCH /passage-corrections/7/learner')).toEqual([
      { shown_learner_id: 101, shown_learner_changed_at: null, new_learner_id: 103, confirmed_meetings: 0 },
      { shown_learner_id: 101, shown_learner_changed_at: null, new_learner_id: 103, confirmed_meetings: 1 },
    ])
    adequate()
    await waitFor(() => expect(api.sent('PATCH /passage-corrections/7/evaluation')[0]).toMatchObject({ shown_learner_id: 103 }))
  })

  it('apprenant changé par un autre administrateur : refus annoncé, saisie non enregistrée, grille rechargée', async () => {
    let current = passage()
    await open({
      'GET /passage-corrections/7': () => json(200, { data: current }),
      'PATCH /passage-corrections/7/evaluation': () => {
        current = passage({ learner: learner(103), admin_mention: 'updated' })
        return refuse('passage_learner_changed')
      },
    })
    adequate()
    expect(await screen.findByText(/a été changé entre-temps : c’est maintenant Prénom 103/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Adéquat/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('passage annulé entre-temps, événement archivé, passage introuvable', async () => {
    let current = passage()
    await open({
      'GET /passage-corrections/7': () => json(200, { data: current }),
      'POST /passage-corrections/7/finish': () => {
        current = passage({ status: 'annule', can_write: false })
        return refuse('passage_cancelled')
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Marquer comme évalué' }))
    expect(await screen.findByText('Passage annulé par l’entreprise')).toBeInTheDocument()
    cleanup()

    await open({}, { can_write: false, event: { id: 1, name: 'JobDating 2026/2027', date: '2026-12-15', archived: true } })
    expect(screen.getByText(/Cet événement est archivé/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marquer comme évalué' })).not.toBeInTheDocument()
    cleanup()

    mockApi({ 'GET /passage-corrections/7': () => json(404, { message: 'Passage introuvable.' }) })
    renderAt('/suivi-passages/7/corriger')
    expect(await screen.findByText('Passage introuvable')).toBeInTheDocument()
  })

  it('réseau coupé : choix gardé, aucune action envoyée, départ confirmé', async () => {
    const { api, router } = await open({ 'PATCH /passage-corrections/7/evaluation': () => Promise.reject(new TypeError('réseau')) })
    adequate()
    fireEvent.click(screen.getByRole('button', { name: 'Marquer comme évalué' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Marquer comme évalué' })).toBeEnabled(), { timeout: 20000 })
    expect(screen.getByRole('button', { name: /^Adéquat/ })).toHaveAttribute('aria-pressed', 'true')
    expect(api.sent('POST /passage-corrections/7/finish')).toHaveLength(0)
    fireEvent.click(screen.getByRole('link', { name: 'Suivi' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Rester' }))
    expect(router.state.location.pathname).toBe('/suivi-passages/7/corriger')
  }, 30000)

  it('changement incertain puis défait par un autre administrateur : la demande renvoyée garde l’état d’ouverture', async () => {
    let current = passage()
    const { api } = await open({
      'GET /passage-corrections/7': () => json(200, { data: current }),
      'PATCH /passage-corrections/7/learner': (_c, n) => (n === 1 ? Promise.reject(new TypeError('réseau')) : refuse('passage_learner_changed')),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Changer l’apprenant' }))
    const dialog = await screen.findByRole('dialog', { name: 'Changer l’apprenant' })
    fireEvent.click(await within(dialog).findByRole('button', { name: /Prénom 103/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Changer l’apprenant' }))
    await within(dialog).findByText(/il ne sera fait qu’une fois/)
    // 101 → 103 → 101 entre-temps, relu au retour du réseau pendant que la fenêtre est ouverte.
    current = passage({ learner_changed_at: '2026-12-16T09:00:00+00:00' })
    const reads = api.urls().filter((u) => u.endsWith('/passage-corrections/7')).length
    act(() => {
      onlineManager.setOnline(false)
      onlineManager.setOnline(true)
    })
    await waitFor(() => expect(api.urls().filter((u) => u.endsWith('/passage-corrections/7')).length).toBeGreaterThan(reads))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Changer l’apprenant' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.sent('PATCH /passage-corrections/7/learner').map((b) => b.shown_learner_changed_at)).toEqual([null, null])
    expect(await screen.findByText(/a été changé entre-temps : la dernière demande/)).toBeInTheDocument()
  })

  it('annulation incertaine et relecture en échec : grille bloquée, puis rendue par une lecture réussie', async () => {
    let down = false
    const { api } = await open({
      'GET /passage-corrections/7': () => (down ? json(503, { message: 'Panne' }) : json(200, { data: passage() })),
      'POST /passage-corrections/7/cancel': () => {
        down = true
        return Promise.reject(new TypeError('réseau'))
      },
      'PATCH /passage-corrections/7/evaluation': () => json(200, { data: EVALUATION, saved_at: '2026-12-16T12:00:00+00:00', replayed: false }),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Autres actions' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Annuler ce passage' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }))
    await screen.findByText(/n’a pas pu être relu/)
    // Grille dans un groupe désactivé : le navigateur n'y envoie aucun clic (jsdom, si).
    expect(screen.getByRole('button', { name: /^Adéquat/ })).toBeDisabled()
    expect(api.sent('PATCH /passage-corrections/7/evaluation')).toHaveLength(0)
    down = false
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await waitFor(() => expect(screen.getByRole('button', { name: /^Adéquat/ })).toBeEnabled())
    adequate()
    await waitFor(() => expect(api.sent('PATCH /passage-corrections/7/evaluation')).toHaveLength(1))
  })

  it('annulation à l’issue inconnue : état relu avant toute nouvelle action', async () => {
    let current = passage()
    await open({
      'GET /passage-corrections/7': () => json(200, { data: current }),
      'POST /passage-corrections/7/cancel': () => {
        current = passage({ status: 'annule', can_write: false, cancelled_by_admin: true })
        return json(500, { message: 'Panne' })
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Autres actions' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Annuler ce passage' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }))
    expect(await screen.findByText('Passage annulé par l’administration')).toBeInTheDocument()
  })
})
