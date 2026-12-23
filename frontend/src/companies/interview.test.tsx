import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser } from '../auth/types'
import { loadPdfjs } from '../cv/pdf'
import type { EventLearner, EventLearnersResponse, EventLearnerSheet } from './learnersApi'
import { hhmm, type Passage } from './passagesApi'

/**
 * Entretiens côté entreprise (T-30, plan v1.3, §§ 3 et 4) : démarrage depuis la fiche, reprise d'une
 * tentative, écran « Entretien en cours », Terminer / Annuler, badge de la liste. Données fictives.
 */
vi.mock('../cv/pdf', async (original) => ({ ...(await original<typeof import('../cv/pdf')>()), loadPdfjs: vi.fn(), reloadPage: vi.fn() }))

const COMPANY: CurrentUser = {
  id: 9, first_name: 'Entreprise', last_name: 'Fictive', email: null, username: 'entreprise-fictive',
  role: 'entreprise', role_label: 'Entreprise', permissions: ['learners.view', 'cv.view', 'passages.create', 'passages.cancel'], home: '/entreprise',
}
const ref = (id: number, label: string) => ({ id, label })
/** Heures attendues formatées comme l'écran (heure du Maroc, selon les données du fuseau). */
const START = '2026-12-15T10:42:00+01:00'
const MET = '2026-12-15T10:15:00+01:00'
const END = '2026-12-15T11:00:00+01:00'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function row(id: number, meetings = 0): EventLearner {
  return {
    id, first_name: `Prénom${id}`, last_name: `Nom${id}`, email: `apprenant${id}@example.test`,
    filiere: ref(1, 'JAVA'), campus: ref(1, 'Campus Fictif'), school_class: ref(1, 'Classe Fictive'), promotion: ref(1, 'Promotion Fictive'), has_cv: false, meetings,
  }
}
function sheet(id: number, extra: Partial<EventLearnerSheet> = {}): EventLearnerSheet {
  const { has_cv: _ignored, ...base } = row(id)
  return { ...base, competences: [], cv: null, last_meeting: null, can_start: true, ...extra }
}
function passage(id: number, extra: Partial<Passage> = {}): Passage {
  return { id, status: 'a_evaluer', started_at: START, ended_at: null, number: 1, can_write: true, learner: sheet(5), evaluation: null, ...extra }
}
function list(rows: EventLearner[]): EventLearnersResponse {
  return { state: 'open', event: { id: 1, name: 'JobDating Fictif', date: '2026-12-15', location: 'Campus Fictif' }, placement: { floor: null, table_label: null }, data: rows, meta: { current_page: 1, last_page: 1, total: rows.length } }
}
function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
const OPTIONS = {
  opportunities: [{ id: 1, label: 'Stage fictif' }, { id: 2, label: 'Emploi fictif' }],
  strengths: [{ id: 11, label: 'Curieux' }, { id: 12, label: 'Projets solides' }],
  improvements: [{ id: 21, label: 'CV à améliorer' }],
  recruiters: [{ id: 31, name: 'Recruteur Fictif', email: 'recruteur@example.test', phone: '0600000000', job_title: 'RH' }],
  last_recruiter_id: 31,
}
const conflict = (code: string) => json(409, { message: 'Refus fictif.', code })

type Handler = (body: Record<string, unknown> | null, url: string) => Response | Promise<Response>
interface Call {
  method: string
  url: string
  body: Record<string, unknown> | null
}

/** Faux serveur : « METHODE /chemin » → réponse. Tout appel inattendu fait échouer le test. */
function mockApi(routes: Record<string, Handler>) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null
      calls.push({ method, url, body })
      if (url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (url === '/api/v1/me') return json(200, { data: COMPANY })
      if (url.startsWith('/api/v1/referentials/')) return json(200, { data: [] })
      const path = url.replace(/^\/api\/v1/, '').split('?')[0]
      const handler = routes[`${method} ${path}`] ?? (method === 'GET' && path === '/me/event-learners' ? routes['GET /me/event-learners'] : undefined)
      // Valeurs proposées de la grille (T-31) : listes fictives par défaut.
      if (!handler && method === 'GET' && path === '/me/evaluation-options') return json(200, { data: OPTIONS })
      if (!handler) throw new Error(`Appel inattendu : ${method} ${url}`)
      return handler(body, url)
    }),
  )
  return {
    calls,
    posts: (path: string) => calls.filter((c) => c.method === 'POST' && c.url === `/api/v1${path}`),
  }
}

function setDesktop(desktop: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: desktop, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }))
}

function renderAt(entry: string | { pathname: string; state?: unknown }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  // Routeur de DONNÉES, comme l'application (décision 14 de T-31) : l'écran d'entretien utilise `useBlocker`.
  const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: [entry] })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return queryClient
}

function deferred() {
  let resolve: (r: Response) => void = () => undefined
  const promise = new Promise<Response>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

beforeEach(() => {
  setDesktop(false)
  vi.mocked(loadPdfjs).mockReset()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Démarrer un entretien depuis la fiche', () => {
  it('crée le passage puis ouvre l’écran « Entretien en cours » ; double clic : une seule demande', async () => {
    const api = mockApi({
      'GET /me/event-learners/5': () => json(200, { data: sheet(5) }),
      'POST /me/passages': () => json(201, { data: passage(7) }),
      'GET /me/passages/7': () => json(200, { data: passage(7) }),
    })
    renderAt('/entreprise/apprenants/5')

    const start = await screen.findByRole('button', { name: 'Démarrer l’entretien' })
    await waitFor(() => expect(start).toBeEnabled())
    fireEvent.click(start)
    fireEvent.click(start)

    expect(await screen.findByRole('heading', { name: 'Entretien en cours' })).toBeInTheDocument()
    expect(screen.getByText('Enregistré automatiquement')).toBeInTheDocument()
    expect(screen.getByText('Il est déjà compté dans les statistiques, même si l’évaluation reste vide.')).toBeInTheDocument()
    expect(screen.getByText('Passage n° 1')).toBeInTheDocument()
    expect(screen.getByText('Chaque choix est sauvegardé automatiquement. Si vous quittez l’écran sans terminer, le passage reste « À évaluer ».')).toBeInTheDocument()

    const posts = api.posts('/me/passages')
    expect(posts).toHaveLength(1)
    expect(posts[0].body).toEqual({ learner_id: 5, attempt_id: expect.stringMatching(UUID) })
  })

  it('hors jour J : bouton désactivé avec la raison', async () => {
    mockApi({ 'GET /me/event-learners/5': () => json(200, { data: sheet(5, { can_start: false }) }) })
    renderAt('/entreprise/apprenants/5')
    const start = await screen.findByRole('button', { name: 'Démarrer l’entretien' })
    await screen.findByText('Les entretiens s’enregistrent le jour de l’événement.')
    expect(start).toBeDisabled()
  })

  it('réseau coupé puis Réessayer : même identifiant et mêmes paramètres, aucun nouvel envoi automatique', async () => {
    let attempt = 0
    const api = mockApi({
      'GET /me/event-learners/5': () => json(200, { data: sheet(5) }),
      'POST /me/passages': () => {
        attempt += 1
        if (attempt === 1) throw new TypeError('Failed to fetch')
        return json(200, { data: passage(7) })
      },
      'GET /me/passages/7': () => json(200, { data: passage(7) }),
    })
    renderAt('/entreprise/apprenants/5')
    const start = await screen.findByRole('button', { name: 'Démarrer l’entretien' })
    await waitFor(() => expect(start).toBeEnabled())
    fireEvent.click(start)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Le démarrage n’a pas pu être confirmé.')
    expect(api.posts('/me/passages')).toHaveLength(1)
    // Un nouvel appui sur « Démarrer » reprend aussi la MÊME tentative.
    fireEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }))

    expect(await screen.findByRole('heading', { name: 'Entretien en cours' })).toBeInTheDocument()
    const [first, second] = api.posts('/me/passages')
    expect(second.body).toEqual(first.body)
  })

  it.each([
    ['409 entretiens fermés', () => conflict('passage_closed'), 'Les entretiens de cet événement sont fermés.'],
    ['409 passage annulé', () => conflict('passage_cancelled'), 'Ce passage a été annulé.'],
    ['422 identifiant incohérent', () => json(422, { message: 'Refus.', errors: { attempt_id: ['x'] } }), 'Demande incohérente : rechargez la fiche.'],
  ])('%s : message, tentative abandonnée, aucun Réessayer ni nouvel envoi', async (_label, reply, text) => {
    const api = mockApi({
      'GET /me/event-learners/5': () => json(200, { data: sheet(5) }),
      'POST /me/passages': () => reply(),
    })
    renderAt('/entreprise/apprenants/5')
    const start = await screen.findByRole('button', { name: 'Démarrer l’entretien' })
    await waitFor(() => expect(start).toBeEnabled())
    fireEvent.click(start)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(text)
    expect(within(alert).queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument()
    await waitFor(() => expect(start).toBeEnabled())
    fireEvent.click(start)
    await waitFor(() => expect(api.posts('/me/passages')).toHaveLength(2))
    const [first, second] = api.posts('/me/passages')
    expect(second.body?.attempt_id).not.toBe(first.body?.attempt_id)
  })

  it('404 au démarrage : apprenant indisponible, fiche relue', async () => {
    let gone = false
    mockApi({
      'GET /me/event-learners/5': () => (gone ? json(404, { message: 'Introuvable.' }) : json(200, { data: sheet(5) })),
      'POST /me/passages': () => {
        gone = true
        return json(404, { message: 'Introuvable.' })
      },
      'GET /me/event-learners': () => json(200, list([row(6)])),
    })
    renderAt('/entreprise/apprenants/5')
    const start = await screen.findByRole('button', { name: 'Démarrer l’entretien' })
    await waitFor(() => expect(start).toBeEnabled())
    fireEvent.click(start)
    expect((await screen.findAllByText('Cet apprenant n’est plus disponible.')).length).toBeGreaterThan(0)
    // Revue du code, constat 1 : plus aucune action tirée de l'ancienne fiche, sortie sûre proposée.
    expect(await screen.findByText('Cet apprenant n’est plus disponible : aucun entretien ne peut être démarré.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Démarrer l’entretien' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retour aux apprenants' }))
    expect(await screen.findByRole('heading', { name: 'Apprenants' })).toBeInTheDocument()
  })

  it('relecture de la fiche en erreur : Démarrer désactivé, jamais tiré de l’ancienne fiche', async () => {
    let failing = false
    mockApi({
      'GET /me/event-learners/5': () => (failing ? json(500, { message: 'Erreur.' }) : json(200, { data: sheet(5) })),
      'POST /me/passages': () => {
        failing = true
        return conflict('passage_closed')
      },
      'GET /me/event-learners': () => json(200, list([row(5)])),
    })
    renderAt('/entreprise/apprenants/5')
    const start = await screen.findByRole('button', { name: 'Démarrer l’entretien' })
    await waitFor(() => expect(start).toBeEnabled())
    fireEvent.click(start)
    expect(await screen.findByText('Fiche non chargée : rechargez-la pour démarrer.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Démarrer l’entretien' })).toBeDisabled()
  })

  it('fermé après une issue incertaine : message neutre, sans affirmer qu’aucun passage n’existe', async () => {
    let attempt = 0
    mockApi({
      'GET /me/event-learners/5': () => json(200, { data: sheet(5) }),
      'POST /me/passages': () => {
        attempt += 1
        if (attempt === 1) return json(503, { message: 'Indisponible.' })
        return conflict('passage_closed')
      },
    })
    renderAt('/entreprise/apprenants/5')
    const start = await screen.findByRole('button', { name: 'Démarrer l’entretien' })
    await waitFor(() => expect(start).toBeEnabled())
    fireEvent.click(start)
    fireEvent.click(within(await screen.findByRole('alert')).getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText(/Vérifiez la liste : la demande précédente a pu être enregistrée/)).toBeInTheDocument()
  })

  it('réponse tardive après avoir quitté la fiche : aucune navigation, liste relue', async () => {
    const late = deferred()
    const api = mockApi({
      'GET /me/event-learners/5': () => json(200, { data: sheet(5) }),
      'POST /me/passages': () => late.promise,
      'GET /me/event-learners': () => json(200, list([row(5, 1)])),
    })
    renderAt({ pathname: '/entreprise/apprenants/5', state: { fromList: false } })
    const start = await screen.findByRole('button', { name: 'Démarrer l’entretien' })
    await waitFor(() => expect(start).toBeEnabled())
    fireEvent.click(start)
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }))
    await screen.findAllByText('Rencontré × 1')
    const listCalls = api.calls.filter((c) => c.url.startsWith('/api/v1/me/event-learners?') || c.url === '/api/v1/me/event-learners').length

    await act(async () => late.resolve(json(201, { data: passage(7) })))
    await waitFor(() => expect(api.calls.filter((c) => c.url.startsWith('/api/v1/me/event-learners?') || c.url === '/api/v1/me/event-learners').length).toBeGreaterThan(listCalls))
    expect(screen.queryByRole('heading', { name: 'Entretien en cours' })).not.toBeInTheDocument()
  })
})

describe('Apprenant déjà rencontré', () => {
  const met = () => sheet(5, { meetings: 2, last_meeting: { id: 7, started_at: MET, status: 'evalue' } })

  it('Modifier l’évaluation rouvre le passage sans rien créer', async () => {
    const api = mockApi({
      'GET /me/event-learners/5': () => json(200, { data: met() }),
      'GET /me/passages/7': () => json(200, { data: passage(7, { status: 'evalue', ended_at: END }) }),
    })
    renderAt('/entreprise/apprenants/5')
    expect(await screen.findByText(`Déjà rencontré à ${hhmm(MET)}`)).toBeInTheDocument()
    expect(screen.getByText('Dernier passage : évalué · 2 rencontres')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier l’évaluation' }))

    expect(await screen.findByRole('heading', { name: 'Modifier l’évaluation' })).toBeInTheDocument()
    expect(screen.getByText(`Passage du ${hhmm(START)} · évalué`)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Terminer l’entretien' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enregistrer les modifications' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Autres actions' })).toBeInTheDocument()
    expect(api.posts('/me/passages')).toHaveLength(0)
  })

  // Plan T-32 v1.2, § 3.2 : quatre cas ; chaque bouton ouvre le passage existant, aucun démarrage.
  it.each([
    ['a_evaluer', true, 'Compléter', 'Entretien en cours'],
    ['evalue', true, 'Modifier l’évaluation', 'Modifier l’évaluation'],
    ['a_evaluer', false, 'Voir le passage', 'Évaluation'],
    ['evalue', false, 'Voir l’évaluation', 'Évaluation'],
  ] as const)('dernier passage %s, jour J %s : « %s »', async (status, open, label, title) => {
    const api = mockApi({
      'GET /me/event-learners/5': () => json(200, { data: sheet(5, { meetings: 1, can_start: open, last_meeting: { id: 7, started_at: MET, status } }) }),
      'GET /me/passages/7': () => json(200, { data: passage(7, { status, can_write: open, ended_at: status === 'evalue' ? END : null }) }),
    })
    renderAt('/entreprise/apprenants/5')
    fireEvent.click(await screen.findByRole('button', { name: label }))
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
    expect(api.calls.filter((c) => c.method !== 'GET')).toHaveLength(0)
  })

  it('Nouvel entretien : confirmation, puis demande marquée « nouvel entretien »', async () => {
    const api = mockApi({
      'GET /me/event-learners/5': () => json(200, { data: met() }),
      'POST /me/passages': () => json(201, { data: passage(8, { number: 3 }) }),
      'GET /me/passages/8': () => json(200, { data: passage(8, { number: 3 }) }),
    })
    renderAt('/entreprise/apprenants/5')
    fireEvent.click(await screen.findByRole('button', { name: 'Nouvel entretien' }))
    const confirm = screen.getByRole('alertdialog')
    expect(confirm).toHaveTextContent(`Cet apprenant a déjà été rencontré à ${hhmm(MET)}. Démarrer un nouvel entretien ?`)
    fireEvent.click(within(confirm).getByRole('button', { name: 'Annuler' }))
    expect(api.posts('/me/passages')).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Nouvel entretien' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le nouvel entretien' }))
    expect(await screen.findByText('Passage n° 3')).toBeInTheDocument()
    expect(api.posts('/me/passages')[0].body).toEqual({ learner_id: 5, attempt_id: expect.stringMatching(UUID), new_meeting: true })
  })
})

describe('Écran « Entretien en cours »', () => {
  const listUrl = '/entreprise/apprenants?search=Nom5'

  it('Terminer : retour à la liste avec sa recherche et un message', async () => {
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage(7) }),
      'POST /me/passages/7/finish': () => json(200, { data: passage(7, { status: 'evalue', ended_at: END }) }),
      'GET /me/event-learners': () => json(200, list([row(5, 1)])),
    })
    renderAt({ pathname: '/entreprise/entretien/7', state: { listUrl } })
    fireEvent.click(await screen.findByRole('button', { name: 'Terminer l’entretien' }))

    expect(await screen.findByText('Entretien avec Prénom5 Nom5 terminé.')).toBeInTheDocument()
    await waitFor(() => expect(api.calls.some((c) => c.url === '/api/v1/me/event-learners?search=Nom5')).toBe(true))
    expect((await screen.findAllByText('Rencontré × 1')).length).toBeGreaterThan(0)
  })

  it('Annuler : confirmation, puis retour avec le message d’annulation', async () => {
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage(7) }),
      'POST /me/passages/7/cancel': () => json(200, { data: passage(7, { status: 'annule', number: null }) }),
      'GET /me/event-learners': () => json(200, list([row(5)])),
    })
    renderAt({ pathname: '/entreprise/entretien/7', state: { listUrl } })
    fireEvent.click(await screen.findByRole('button', { name: 'Autres actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Annuler ce passage' }))
    const confirm = screen.getByRole('alertdialog')
    expect(confirm).toHaveTextContent('Le passage sera annulé définitivement et ne comptera plus dans les statistiques.')
    fireEvent.click(within(confirm).getByRole('button', { name: 'Garder le passage' }))
    expect(api.posts('/me/passages/7/cancel')).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Autres actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Annuler ce passage' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }))
    expect(await screen.findByText('Passage avec Prénom5 Nom5 annulé : il ne compte plus.')).toBeInTheDocument()
    expect(api.posts('/me/passages/7/cancel')).toHaveLength(1)
  })

  it('passage annulé : ni numéro, ni bandeau « compté », ni bouton', async () => {
    mockApi({ 'GET /me/passages/7': () => json(200, { data: passage(7, { status: 'annule', number: null }) }) })
    renderAt('/entreprise/entretien/7')
    expect(await screen.findByRole('heading', { name: 'Passage annulé' })).toBeInTheDocument()
    expect(screen.getByText('Ce passage a été annulé')).toBeInTheDocument()
    expect(screen.queryByText(/Passage n°/)).not.toBeInTheDocument()
    expect(screen.queryByText(/déjà compté/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Terminer|Autres actions/ })).not.toBeInTheDocument()
  })

  it('après le jour J : lecture seule', async () => {
    mockApi({ 'GET /me/passages/7': () => json(200, { data: passage(7, { can_write: false }) }) })
    renderAt('/entreprise/entretien/7')
    expect(await screen.findByText('Les modifications ne sont plus possibles après le jour de l’événement.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Évaluation' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Terminer|Autres actions|Enregistrer/ })).not.toBeInTheDocument()
  })

  it('404 : passage introuvable ; le rechargement ne fait qu’une lecture', async () => {
    const api = mockApi({ 'GET /me/passages/7': () => json(404, { message: 'Introuvable.' }) })
    renderAt('/entreprise/entretien/7')
    expect(await screen.findByText('Passage introuvable')).toBeInTheDocument()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)
  })

  it('Terminer sans réponse : vérification annoncée, commandes bloquées, puis état réel et message', async () => {
    let reads = 0
    const reread = deferred()
    mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads > 1 ? reread.promise : json(200, { data: passage(7) })
      },
      'POST /me/passages/7/finish': () => {
        throw new TypeError('Failed to fetch')
      },
    })
    renderAt('/entreprise/entretien/7')
    fireEvent.click(await screen.findByRole('button', { name: 'Terminer l’entretien' }))

    // Revue du code, constat 2 : pendant la relecture, rien n'est annoncé comme vérifié.
    expect(await screen.findByText('Vérification de l’état du passage…')).toBeInTheDocument()
    expect(screen.queryByText(/vient d’être relu/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Terminer|Enregistrement/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Autres actions' })).toBeDisabled()

    await act(async () => reread.resolve(json(200, { data: passage(7, { status: 'evalue', ended_at: END }) })))
    expect(await screen.findByText(/L’état ci-dessous vient d’être relu/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Modifier l’évaluation' })).toBeInTheDocument()
    expect(screen.queryByText('Vérification de l’état du passage…')).not.toBeInTheDocument()
  })

  it('Terminer sans réponse puis relecture en échec : état non chargé avec Réessayer', async () => {
    let reads = 0
    mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        if (reads === 2) return json(503, { message: 'Service indisponible.' })
        return json(200, { data: passage(7, reads > 2 ? { status: 'evalue', ended_at: END } : {}) })
      },
      'POST /me/passages/7/finish': () => json(503, { message: 'Service indisponible.' }),
    })
    renderAt('/entreprise/entretien/7')
    fireEvent.click(await screen.findByRole('button', { name: 'Terminer l’entretien' }))
    expect(await screen.findByText('L’entretien n’a pas pu être chargé.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Terminer l’entretien' })).not.toBeInTheDocument()
    expect(screen.queryByText(/vient d’être relu/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('heading', { name: 'Modifier l’évaluation' })).toBeInTheDocument()
  })

  it('Terminer refusé car annulé ailleurs : état « Annulé » affiché', async () => {
    let reads = 0
    mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return json(200, { data: reads > 1 ? passage(7, { status: 'annule', number: null }) : passage(7) })
      },
      'POST /me/passages/7/finish': () => conflict('passage_cancelled'),
    })
    renderAt('/entreprise/entretien/7')
    fireEvent.click(await screen.findByRole('button', { name: 'Terminer l’entretien' }))
    expect(await screen.findByText('Ce passage a été annulé entre-temps.')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Passage annulé' })).toBeInTheDocument()
  })
})

describe('Liste : badge « Rencontré × n »', () => {
  it.each(['table', 'cards'])('ordinateur, présentation %s', async (view) => {
    localStorage.setItem('jobdating.apprenants.vue', view)
    setDesktop(true)
    mockApi({ 'GET /me/event-learners': () => json(200, list([row(5, 2), row(6)])) })
    renderAt('/entreprise/apprenants')
    // Revue du code, suggestion 4 : chaque présentation vérifiée séparément (la liste mobile reste dans le DOM).
    const desktop = view === 'table' ? await screen.findByRole('table') : await screen.findByRole('list', { name: 'Apprenants inscrits, vue en cartes' })
    expect(within(desktop).getByText('Rencontré × 2')).toBeInTheDocument()
    expect(within(desktop).getAllByText(/Rencontré ×/)).toHaveLength(1)
    const mobile = screen.getByRole('list', { name: 'Apprenants inscrits' })
    expect(within(mobile).getByText('Rencontré × 2')).toBeInTheDocument()
    expect(within(mobile).getAllByText(/Rencontré ×/)).toHaveLength(1)
    expect(screen.queryByText('Rencontré × 0')).not.toBeInTheDocument()
    localStorage.removeItem('jobdating.apprenants.vue')
  })
})
