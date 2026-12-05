import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser } from '../auth/types'
import { loadPdfjs } from '../cv/pdf'
import type { Evaluation, EvaluationOptions } from './evaluationApi'
import type { EventLearnerSheet } from './learnersApi'
import type { Passage } from './passagesApi'
import { onLayerEscape, pushLayer, removeLayer } from '../lib/modalLayers'

/**
 * Grille d'évaluation et sauvegarde automatique (T-31, plan v1.2, §§ 3 et 4) : rubriques, file de
 * sauvegarde (une requête en vol, même identifiant en nouvelle tentative, saisie récente jamais écrasée),
 * refus 422 ciblé, fermeture, finalisation avant Terminer, confirmation de départ, recruteurs. Données fictives.
 */
vi.mock('../cv/pdf', async (original) => ({ ...(await original<typeof import('../cv/pdf')>()), loadPdfjs: vi.fn(), reloadPage: vi.fn() }))

const COMPANY: CurrentUser = {
  id: 9, first_name: 'Entreprise', last_name: 'Fictive', email: null, username: 'entreprise-fictive',
  role: 'entreprise', role_label: 'Entreprise', permissions: ['learners.view', 'cv.view', 'passages.create', 'passages.cancel', 'evaluations.update'], home: '/entreprise',
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const ref = (id: number, label: string) => ({ id, label })

const OPTIONS: EvaluationOptions = {
  opportunities: [ref(1, 'Stage fictif'), ref(2, 'Emploi fictif')],
  strengths: [ref(11, 'Curieux'), ref(12, 'Projets solides')],
  improvements: [ref(21, 'CV à améliorer')],
  recruiters: [{ id: 31, name: 'Recruteur Fictif', email: 'recruteur@example.test', phone: '0600000000', job_title: 'RH' }],
  last_recruiter_id: 31,
}

function sheet(): EventLearnerSheet {
  return {
    id: 5, first_name: 'Prénom5', last_name: 'Nom5', email: 'apprenant5@example.test', filiere: ref(1, 'JAVA'), campus: ref(1, 'Campus Fictif'),
    school_class: ref(1, 'Classe Fictive'), promotion: ref(1, 'Promotion Fictive'), meetings: 1, competences: [], cv: null,
  }
}
function evaluation(extra: Partial<Evaluation> = {}): Evaluation {
  return {
    outcome: null, level_technical: null, level_communication: null, level_motivation: null, level_fit: null, comment: null,
    opportunities: [], strengths: [], improvements: [], followup_requested: false, recruiter: null, updated_at: '2026-12-15T10:00:00Z', ...extra,
  }
}
function passage(extra: Partial<Passage> = {}): Passage {
  return { id: 7, status: 'a_evaluer', started_at: '2026-12-15T10:42:00+00:00', ended_at: null, number: 1, can_write: true, learner: sheet(), evaluation: null, ...extra }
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

type Body = Record<string, unknown>
type Handler = (body: Body | null, n: number) => Response | Promise<Response>

/** Faux serveur : « METHODE /chemin » ; les sauvegardes sans gestionnaire renvoient l'évaluation reconstruite. */
function mockApi(routes: Record<string, Handler> = {}) {
  const calls: { method: string; path: string; body: Body | null }[] = []
  let state = evaluation()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Body) : null
      const path = url.replace(/^\/api\/v1/, '').split('?')[0]
      calls.push({ method, path, body })
      if (url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (url === '/api/v1/me') return json(200, { data: COMPANY })
      if (url.startsWith('/api/v1/referentials/')) return json(200, { data: [] })
      const key = `${method} ${path}`
      const n = calls.filter((c) => `${c.method} ${c.path}` === key).length
      if (routes[key]) return routes[key](body, n)
      if (key === 'GET /me/passages/7') return json(200, { data: passage() })
      if (key === 'GET /me/evaluation-options') return json(200, { data: OPTIONS })
      if (key === 'PATCH /me/passages/7/evaluation' && body) {
        state = applyBody(state, body)
        return json(200, { data: state, saved_at: '2026-12-15T10:43:00Z', replayed: false })
      }
      if (method === 'GET' && path.startsWith('/me/event-learners')) return json(200, { state: 'not_participating', event: null, placement: null, data: [], meta: null })
      throw new Error(`Appel inattendu : ${key}`)
    }),
  )
  return {
    calls,
    patches: () => calls.filter((c) => c.method === 'PATCH').map((c) => c.body as Body),
    posts: (path: string) => calls.filter((c) => c.method === 'POST' && c.path === path),
  }
}

/** Le faux serveur applique une sauvegarde comme le vrai (valeurs absolues, effets automatiques). */
function applyBody(e: Evaluation, body: Body): Evaluation {
  const next = { ...e }
  for (const [k, v] of Object.entries(body)) {
    if (k === 'save_id') continue
    if (k === 'opportunity_ids') next.opportunities = OPTIONS.opportunities.filter((o) => (v as number[]).includes(o.id))
    else if (k === 'strength_ids') next.strengths = OPTIONS.strengths.filter((o) => (v as number[]).includes(o.id))
    else if (k === 'improvement_ids') next.improvements = OPTIONS.improvements.filter((o) => (v as number[]).includes(o.id))
    else if (k === 'recruiter_id') next.recruiter = OPTIONS.recruiters.find((r) => r.id === v) ?? null
    else (next as Record<string, unknown>)[k] = v === '' ? null : v
  }
  if (next.outcome !== 'retenu' && next.outcome !== 'a_l_etude') next.opportunities = []
  if (!next.followup_requested) next.recruiter = null
  return next
}

/** Client de requêtes du dernier rendu : permet de déclencher l'invalidation faite par le CV. */
let lastClient: QueryClient

function renderAt(path = '/entreprise/entretien/7', state: unknown = { listUrl: '/entreprise/apprenants' }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  lastClient = queryClient
  // Liste puis entretien dans l'historique : le retour du navigateur (POP) est testable.
  const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: ['/entreprise/apprenants', { pathname: path, state }], initialIndex: 1 })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const pressed = (el: HTMLElement) => el.getAttribute('aria-pressed') === 'true'

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }))
  vi.mocked(loadPdfjs).mockReset()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Rubriques de la grille', () => {
  it('suite, opportunités, niveau en toutes lettres, retrait par nouvel appui ; récapitulatif vivant', async () => {
    const api = mockApi()
    renderAt()
    const retenu = await screen.findByRole('button', { name: /^Retenu/ })
    expect(screen.queryByRole('group', { name: 'Opportunité envisagée' })).not.toBeInTheDocument()

    fireEvent.click(retenu)
    expect(pressed(retenu)).toBe(true)
    fireEvent.click(await screen.findByRole('button', { name: 'Stage fictif' }))
    fireEvent.click(button('3 sur 4 : Opérationnel avec accompagnement'))
    await waitFor(() => expect(api.patches()).toHaveLength(3))
    expect(api.patches()[0]).toEqual({ outcome: 'retenu', save_id: expect.stringMatching(UUID) })
    expect(api.patches()[1]).toMatchObject({ opportunity_ids: [1] })
    expect(screen.getAllByText('Opérationnel avec accompagnement').length).toBeGreaterThan(0)
    const recap = screen.getByRole('group', { name: 'Récapitulatif de l’évaluation' })
    expect(within(recap).getByText('Retenu')).toBeInTheDocument()
    expect(within(recap).getByText('Stage fictif')).toBeInTheDocument()

    // Nouvel appui : retrait ; les opportunités disparaissent (vidées par le serveur).
    fireEvent.click(retenu)
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ outcome: null }))
    expect(screen.queryByRole('group', { name: 'Opportunité envisagée' })).not.toBeInTheDocument()
    expect(within(recap).getByText('Suite non renseignée')).toBeInTheDocument()
    await screen.findByText(/modifications sauvegardées/)
  })

  it('valeur désactivée déjà choisie : affichée et retirable', async () => {
    const api = mockApi({ 'GET /me/passages/7': () => json(200, { data: passage({ evaluation: evaluation({ strengths: [{ id: 99, label: 'Ancienne étiquette', active: false }] }) }) }) })
    renderAt()
    const chip = await screen.findByRole('button', { name: /Ancienne étiquette/ })
    expect(chip).toHaveTextContent('(désactivée)')
    expect(pressed(chip)).toBe(true)
    fireEvent.click(chip)
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ strength_ids: [] }))
    // Retirée, elle n'est plus proposée.
    expect(screen.queryByRole('button', { name: /Ancienne étiquette/ })).not.toBeInTheDocument()
  })
})

describe('File de sauvegarde', () => {
  it('une requête à la fois ; choix suivants regroupés dans la requête suivante, avec un nouvel identifiant', async () => {
    const first = deferred()
    const api = mockApi({ 'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(evaluation({ outcome: 'a_l_etude' }), body ?? {}), saved_at: 'x', replayed: false })) })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^À l’étude/ }))
    fireEvent.click(button('2 sur 4 : Correcte'))
    fireEvent.click(button('4 sur 4 : Excellente'))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 50))
    expect(api.patches()).toHaveLength(1)
    expect(screen.getByText('Sauvegarde…')).toBeInTheDocument()

    await act(async () => first.resolve(json(200, { data: evaluation({ outcome: 'a_l_etude' }), saved_at: 'x', replayed: false })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    const [a, b] = api.patches()
    expect(b).toMatchObject({ level_communication: 2, level_fit: 4 })
    expect(b.save_id).not.toBe(a.save_id)
  })

  it('réseau coupé : nouvelle tentative avec le même identifiant et le même contenu', async () => {
    const api = mockApi({
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) throw new TypeError('Failed to fetch')
        return json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Non retenu/ }))
    expect(await screen.findByText('Non sauvegardé, nouvelle tentative…')).toBeInTheDocument()
    await waitFor(() => expect(api.patches()).toHaveLength(2), { timeout: 3000 })
    expect(api.patches()[1]).toEqual(api.patches()[0])
    expect(await screen.findByText(/modifications sauvegardées/)).toBeInTheDocument()
  })

  it('la réponse n’écrase jamais une saisie plus récente', async () => {
    const first = deferred()
    mockApi({ 'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(evaluation({ level_technical: 3 }), body ?? {}), saved_at: 'x', replayed: false })) })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: '2 sur 4 : Bases à consolider' }))
    fireEvent.click(button('3 sur 4 : Opérationnel avec accompagnement'))
    await act(async () => first.resolve(json(200, { data: evaluation({ level_technical: 2 }), saved_at: 'x', replayed: false })))
    expect(pressed(button('3 sur 4 : Opérationnel avec accompagnement'))).toBe(true)
    expect(pressed(button('2 sur 4 : Bases à consolider'))).toBe(false)
  })

  it('422 ciblé : message sous la rubrique, valeur rétablie, autres rubriques renvoyées, grille modifiable', async () => {
    const api = mockApi({
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return json(422, { message: 'Refus.', errors: { strength_ids: ['Une étiquette choisie n’est plus proposée : actualisez la liste.'] } })
        return json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    const curieux = await screen.findByRole('button', { name: 'Curieux' })
    fireEvent.click(curieux)
    expect(await screen.findByText('Une étiquette choisie n’est plus proposée : actualisez la liste.')).toBeInTheDocument()
    expect(pressed(curieux)).toBe(false)
    fireEvent.click(screen.getAllByRole('button', { name: '1 sur 4 : Faible' })[0])
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ level_motivation: 1 }))
    expect(button('Curieux')).toBeEnabled()
  })

  it('422 sur une requête à plusieurs rubriques : les rubriques valides repartent avec un nouvel identifiant', async () => {
    const first = deferred()
    const api = mockApi({
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return first.promise
        if (n === 2) return json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } })
        return json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(button('Curieux'))
    fireEvent.click(screen.getAllByRole('button', { name: '4 sur 4 : Excellente' })[0])
    await act(async () => first.resolve(json(200, { data: evaluation({ outcome: 'retenu' }), saved_at: 'x', replayed: false })))
    await waitFor(() => expect(api.patches()).toHaveLength(3))
    const [, refused, resent] = api.patches()
    expect(refused).toMatchObject({ strength_ids: [11], level_fit: 4 })
    expect(resent).toMatchObject({ level_fit: 4 })
    expect(resent).not.toHaveProperty('strength_ids')
    expect(resent.save_id).not.toBe(refused.save_id)
    expect(pressed(button('Curieux'))).toBe(false)
  })

  it('après un refus, la grille reprend l’état relu sur le serveur, sans écraser une saisie plus récente', async () => {
    let reads = 0
    mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        // Relecture : une autre session a choisi « Projets solides » et le niveau d'adéquation 2.
        return json(200, { data: passage({ evaluation: reads > 1 ? evaluation({ strengths: [ref(12, 'Projets solides')], level_fit: 2 }) : evaluation({ strengths: [ref(11, 'Curieux')] }) }) })
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 1 ? json(422, { message: 'Refus.', errors: { improvement_ids: ['Refusé.'] } }) : json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    await waitFor(() => expect(pressed(screen.getByRole('button', { name: 'Curieux' }))).toBe(true))
    fireEvent.click(button('CV à améliorer'))
    await waitFor(() => expect(pressed(button('Projets solides'))).toBe(true))
    expect(pressed(button('Curieux'))).toBe(false)
    expect(pressed(screen.getAllByRole('button', { name: '2 sur 4 : Partielle' })[0])).toBe(true)
  })

  it.each([
    ['un niveau', 'level_fit'],
    ['un ensemble d’étiquettes', 'strength_ids'],
  ])('relecture arrivée en retard : jamais réappliquée sur %s choisi et sauvegardé depuis', async (_label, field) => {
    const reread = deferred()
    let reads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage() }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 1 ? json(422, { message: 'Refus.', errors: { improvement_ids: ['Refusé.'] } }) : json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'CV à améliorer' }))
    await screen.findByText('Refusé.')
    await waitFor(() => expect(reads).toBe(2))
    // Pendant la relecture : nouveau choix, sauvegardé.
    const recent = field === 'level_fit' ? screen.getAllByRole('button', { name: '3 sur 4 : Bonne' })[0] : button('Curieux')
    fireEvent.click(recent)
    await waitFor(() => expect(api.patches().at(-1)).toHaveProperty(field))
    await screen.findByText(/modifications sauvegardées/)
    // L'ancienne réponse arrive : une autre valeur, plus ancienne que ce choix.
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: evaluation({ level_fit: 2, strengths: [ref(12, 'Projets solides')], comment: 'Autre session' }) }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Autre session'))
    expect(pressed(recent)).toBe(true)
    if (field === 'level_fit') expect(pressed(screen.getAllByRole('button', { name: '2 sur 4 : Partielle' })[0])).toBe(false)
    else expect(pressed(button('Projets solides'))).toBe(false)
    expect(api.patches()).toHaveLength(2)
  })

  it.each([
    ['sans refus préalable', false],
    ['après un refus et sa relecture', true],
  ])('relecture pour le CV arrivée en retard (%s) : la grille n’est jamais touchée', async (_label, refusedFirst) => {
    const late = deferred()
    let reads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        if (reads === (refusedFirst ? 3 : 2)) return late.promise
        return json(200, { data: passage() })
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        refusedFirst && n === 1 ? json(422, { message: 'Refus.', errors: { improvement_ids: ['Refusé.'] } }) : json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    await screen.findByRole('button', { name: /^Retenu/ })
    if (refusedFirst) {
      fireEvent.click(button('CV à améliorer'))
      await screen.findByText('Refusé.')
      await waitFor(() => expect(reads).toBe(2))
    }
    // Invalidation faite par le CV (« onOutdated »), réponse retardée.
    await act(async () => {
      void lastClient.invalidateQueries({ queryKey: ['passage', 7] })
    })
    await waitFor(() => expect(reads).toBe(refusedFirst ? 3 : 2))
    const recent = screen.getAllByRole('button', { name: '3 sur 4 : Bonne' })[0]
    fireEvent.click(recent)
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ level_fit: 3 }))
    await screen.findByText(/modifications sauvegardées/)
    await act(async () => {
      late.resolve(json(200, { data: passage({ evaluation: evaluation({ level_fit: 2, comment: 'Ancienne réponse' }) }) }))
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(pressed(recent)).toBe(true)
    expect(pressed(screen.getAllByRole('button', { name: '2 sur 4 : Partielle' })[0])).toBe(false)
    expect(screen.getByLabelText('Commentaire')).toHaveValue('')
  })

  it.each([
    ['une rubrique', false],
    ['plusieurs rubriques', true],
  ])('choix déjà en file au lancement de la relecture (%s) : jamais remplacé après sa confirmation', async (_label, several) => {
    const first = deferred()
    const reread = deferred()
    let reads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: evaluation({ level_fit: 2 }) }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(evaluation({ level_fit: 2 }), body ?? {}), saved_at: 'x', replayed: false })),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'CV à améliorer' }))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    // Pendant la requête lente : choix mis en file.
    const level = screen.getAllByRole('button', { name: '3 sur 4 : Bonne' })[0]
    fireEvent.click(level)
    if (several) fireEvent.click(button('Curieux'))
    await act(async () => first.resolve(json(422, { message: 'Refus.', errors: { improvement_ids: ['Refusé.'] } })))
    await waitFor(() => expect(reads).toBe(2))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await screen.findByText(/modifications sauvegardées/)
    // L'ancienne réponse de relecture arrive après la confirmation du choix en file.
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: evaluation({ level_fit: 2, comment: 'Témoin relu' }) }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Témoin relu'))
    expect(pressed(level)).toBe(true)
    if (several) expect(pressed(button('Curieux'))).toBe(true)
  })

  it('libellé d’une valeur désactivée gardé après une relecture du CV qui ne la contient plus ; toujours retirable', async () => {
    let reads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return json(200, { data: passage({ evaluation: reads === 1 ? evaluation({ strengths: [{ id: 99, label: 'Ancienne étiquette', active: false }] }) : evaluation() }) })
      },
    })
    renderAt()
    await screen.findByRole('button', { name: /Ancienne étiquette/ })
    await act(async () => {
      await lastClient.invalidateQueries({ queryKey: ['passage', 7] })
    })
    expect(reads).toBe(2)
    const chip = screen.getByRole('button', { name: /Ancienne étiquette/ })
    expect(pressed(chip)).toBe(true)
    fireEvent.click(chip)
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ strength_ids: [] }))
  })

  it('effacement automatique d’un choix en file (Non retenu → opportunités) : jamais rétabli par une ancienne relecture', async () => {
    const first = deferred()
    const reread = deferred()
    let reads = 0
    const start = evaluation({ outcome: 'retenu', opportunities: [ref(1, 'Stage fictif')] })
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: start }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(start, body ?? {}), saved_at: 'x', replayed: false })),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Curieux' }))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(button(/^Non retenu/))
    await act(async () => first.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await screen.findByText(/modifications sauvegardées/)
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: { ...start, comment: 'Témoin relu' } }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Témoin relu'))
    const recap = screen.getByRole('group', { name: 'Récapitulatif de l’évaluation' })
    expect(within(recap).queryByText('Stage fictif')).not.toBeInTheDocument()
    expect(pressed(button(/^Non retenu/))).toBe(true)
  })

  it('effacement automatique d’un choix en file (interrupteur coupé → recruteur) : jamais rétabli', async () => {
    const first = deferred()
    const reread = deferred()
    let reads = 0
    const start = evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] })
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: start }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(start, body ?? {}), saved_at: 'x', replayed: false })),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Curieux' }))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(screen.getByRole('switch', { name: 'Je souhaite un entretien complémentaire' }))
    await act(async () => first.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await screen.findByText(/modifications sauvegardées/)
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: { ...start, followup_requested: false, comment: 'Témoin relu' } }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Témoin relu'))
    // Réactivation : le recruteur effacé ne revient pas tout seul ; le dernier recruteur est proposé et envoyé.
    fireEvent.click(screen.getByRole('switch', { name: 'Je souhaite un entretien complémentaire' }))
    await waitFor(() => expect(api.patches().some((b) => b.recruiter_id === 31)).toBe(true))
  })

  it('choix confirmé puis retiré des valeurs proposées, relecture en échec : sa pastille reste visible et retirable', async () => {
    let reads = 0
    let optionReads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage() }) : json(503, { message: 'Indisponible.' })
      },
      'GET /me/evaluation-options': () => {
        optionReads += 1
        return json(200, { data: optionReads === 1 ? OPTIONS : { ...OPTIONS, strengths: OPTIONS.strengths.filter((t) => t.id !== 11) } })
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 2 ? json(422, { message: 'Refus.', errors: { improvement_ids: ['Refusé.'] } }) : json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Curieux' }))
    await screen.findByText(/modifications sauvegardées/)
    fireEvent.click(button('CV à améliorer'))
    await screen.findByText(/n’a pas pu être relu/)
    await waitFor(() => expect(optionReads).toBe(2))
    const chip = screen.getByRole('button', { name: /Curieux/ })
    expect(pressed(chip)).toBe(true)
    fireEvent.click(chip)
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ strength_ids: [] }))
  })

  it('dépendance déjà vide, suite changée APRÈS le départ de la relecture : l’ancienne opportunité ne revient pas', async () => {
    const first = deferred()
    const reread = deferred()
    let reads = 0
    const start = evaluation({ outcome: 'a_l_etude' })
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: start }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(start, body ?? {}), saved_at: 'x', replayed: false })),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Curieux' }))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    await act(async () => first.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } })))
    await waitFor(() => expect(reads).toBe(2))
    fireEvent.click(button(/^Non retenu/))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await screen.findByText(/modifications sauvegardées/)
    // Ancienne réponse : une autre session avait choisi Stage avant ce « Non retenu ».
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: evaluation({ outcome: 'a_l_etude', opportunities: [ref(1, 'Stage fictif')], comment: 'Témoin relu' }) }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Témoin relu'))
    const recap = screen.getByRole('group', { name: 'Récapitulatif de l’évaluation' })
    expect(within(recap).queryByText('Stage fictif')).not.toBeInTheDocument()
  })

  it('dépendance déjà vide, suite mise en file pendant une sauvegarde : la réponse de celle-ci ne rétablit pas l’opportunité', async () => {
    const first = deferred()
    const second = deferred()
    const start = evaluation({ outcome: 'a_l_etude' })
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: start }) }),
      'PATCH /me/passages/7/evaluation': (_body, n) => (n === 1 ? first.promise : second.promise),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Curieux' }))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(button(/^Non retenu/))
    await act(async () => first.resolve(json(200, { data: evaluation({ outcome: 'a_l_etude', opportunities: [ref(1, 'Stage fictif')], strengths: [ref(11, 'Curieux')] }), saved_at: 'x', replayed: false })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    const recap = screen.getByRole('group', { name: 'Récapitulatif de l’évaluation' })
    expect(within(recap).queryByText('Stage fictif')).not.toBeInTheDocument()
    expect(pressed(button(/^Non retenu/))).toBe(true)
  })

  it('recruteur déjà vide, interrupteur coupé APRÈS le départ de la relecture : l’ancien recruteur ne revient pas', async () => {
    const first = deferred()
    const reread = deferred()
    let reads = 0
    const start = evaluation({ followup_requested: true })
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: start }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(start, body ?? {}), saved_at: 'x', replayed: false })),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Curieux' }))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    await act(async () => first.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } })))
    await waitFor(() => expect(reads).toBe(2))
    fireEvent.click(screen.getByRole('switch', { name: 'Je souhaite un entretien complémentaire' }))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0], comment: 'Témoin relu' }) }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Témoin relu'))
    // Réactivation : recruteur vide, le dernier recruteur est donc proposé et envoyé explicitement.
    fireEvent.click(screen.getByRole('switch', { name: 'Je souhaite un entretien complémentaire' }))
    await waitFor(() => expect(api.patches().some((b) => b.recruiter_id === 31)).toBe(true))
  })

  it('ajout de recruteur annulé pendant sa création, autre choix fait : la réponse tardive ne sélectionne rien', async () => {
    const creation = deferred()
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] }) }) }),
      'POST /me/recruiters': () => creation.promise,
      'PATCH /me/passages/7/evaluation': (body) => json(200, { data: applyBody(evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] }), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter un recruteur' }))
    const form = screen.getByRole('form', { name: 'Ajouter un recruteur' })
    fireEvent.change(within(form).getByLabelText('Nom'), { target: { value: 'Tardif Fictif' } })
    fireEvent.change(within(form).getByLabelText('E-mail'), { target: { value: 'tardif@example.test' } })
    fireEvent.change(within(form).getByLabelText('Téléphone'), { target: { value: '06' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => expect(api.posts('/me/recruiters')).toHaveLength(1))
    fireEvent.click(within(form).getByRole('button', { name: 'Annuler' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Recruteur non précisé' }))
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ recruiter_id: null }))
    const before = api.patches().length
    await act(async () => creation.resolve(json(201, { data: { id: 32, name: 'Tardif Fictif', email: 'tardif@example.test', phone: '06', job_title: null } })))
    await new Promise((r) => setTimeout(r, 50))
    expect(api.patches()).toHaveLength(before)
    expect(screen.getByRole('radio', { name: 'Recruteur non précisé' })).toBeChecked()
    expect(screen.getByRole('radio', { name: /Tardif Fictif/ })).not.toBeChecked()
  })

  it('recruteur créé et choisi, relecture de la liste en échec : sa case reste visible et cochée', async () => {
    let optionReads = 0
    mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: evaluation({ followup_requested: true }) }) }),
      'GET /me/evaluation-options': () => {
        optionReads += 1
        return optionReads === 1 ? json(200, { data: OPTIONS }) : json(503, { message: 'Indisponible.' })
      },
      'POST /me/recruiters': () => json(201, { data: { id: 32, name: 'Nouveau Fictif', email: 'nouveau@example.test', phone: '06', job_title: null } }),
      'PATCH /me/passages/7/evaluation': (body) => {
        const e = applyBody(evaluation({ followup_requested: true }), body ?? {})
        if (body?.recruiter_id === 32) e.recruiter = { id: 32, name: 'Nouveau Fictif', email: 'nouveau@example.test', phone: '06', job_title: null }
        return json(200, { data: e, saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter un recruteur' }))
    const form = screen.getByRole('form', { name: 'Ajouter un recruteur' })
    fireEvent.change(within(form).getByLabelText('Nom'), { target: { value: 'Nouveau Fictif' } })
    fireEvent.change(within(form).getByLabelText('E-mail'), { target: { value: 'nouveau@example.test' } })
    fireEvent.change(within(form).getByLabelText('Téléphone'), { target: { value: '06' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => expect(optionReads).toBe(2))
    await screen.findByText(/modifications sauvegardées/)
    expect(screen.getByRole('radio', { name: /Nouveau Fictif/ })).toBeChecked()
  })

  it.each([
    ['opportunité', 'opportunites'],
    ['recruteur', 'recruteur'],
  ])('ancien parent dans une relecture : n’efface pas un choix de %s plus récent et confirmé', async (_label, kind) => {
    const reread = deferred()
    let reads = 0
    const start = kind === 'opportunites' ? evaluation({ outcome: 'retenu' }) : evaluation({ followup_requested: true })
    // Instantané ancien d'une autre session : parent opposé (Non retenu, ou demande coupée).
    const old = kind === 'opportunites' ? evaluation({ outcome: 'non_retenu', comment: 'Témoin relu' }) : evaluation({ followup_requested: false, comment: 'Témoin relu' })
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: start }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 1 ? json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } }) : json(200, { data: applyBody(start, body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Curieux' }))
    await screen.findByText('Refusé.')
    await waitFor(() => expect(reads).toBe(2))
    // Choix enfant fait après le départ de la relecture, confirmé avec le parent compatible.
    if (kind === 'opportunites') fireEvent.click(button('Stage fictif'))
    else fireEvent.click(screen.getByRole('radio', { name: /Recruteur Fictif/ }))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await screen.findByText(/modifications sauvegardées/)
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: old }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Témoin relu'))
    if (kind === 'opportunites') {
      expect(pressed(button(/^Retenu/))).toBe(true)
      expect(pressed(button('Stage fictif'))).toBe(true)
    } else {
      expect(screen.getByRole('switch', { name: 'Je souhaite un entretien complémentaire' })).toHaveAttribute('aria-checked', 'true')
      expect(screen.getByRole('radio', { name: /Recruteur Fictif/ })).toBeChecked()
    }
    expect(api.patches()).toHaveLength(2)
  })

  it('relecture demandée par la grille en échec : grille inchangée, saisie conservée', async () => {
    let reads = 0
    mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage() }) : json(503, { message: 'Indisponible.' })
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 2 ? json(422, { message: 'Refus.', errors: { improvement_ids: ['Refusé.'] } }) : json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
    await waitFor(() => expect(pressed(button(/^Retenu/))).toBe(true))
    fireEvent.click(button('CV à améliorer'))
    await screen.findByText('Refusé.')
    await waitFor(() => expect(reads).toBe(2))
    expect(pressed(button(/^Retenu/))).toBe(true)
    expect(screen.getByText(/n’a pas pu être relu/)).toBeInTheDocument()
  })

  it('fermeture (jour J terminé) : grille en lecture, message', async () => {
    mockApi({ 'PATCH /me/passages/7/evaluation': () => json(409, { message: 'Fermé.', code: 'passage_closed' }) })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
    expect(await screen.findByText('Les entretiens de cet événement sont fermés : la grille est désormais en lecture seule.')).toBeInTheDocument()
    await waitFor(() => expect(button(/^À l’étude/)).toBeDisabled())
  })
})

describe('Terminer et départ', () => {
  it('commentaire puis Terminer dans la seconde : le commentaire part AVANT Terminer', async () => {
    const api = mockApi({ 'POST /me/passages/7/finish': () => json(200, { data: passage({ status: 'evalue', ended_at: '2026-12-15T11:00:00+00:00' }) }) })
    renderAt()
    fireEvent.change(await screen.findByLabelText('Commentaire'), { target: { value: 'À recontacter' } })
    fireEvent.click(button(/Terminer l’entretien/))
    await waitFor(() => expect(api.posts('/me/passages/7/finish')).toHaveLength(1))
    const order = api.calls.filter((c) => c.method !== 'GET').map((c) => c.method)
    expect(order).toEqual(['PATCH', 'POST'])
    expect(api.patches()[0]).toMatchObject({ comment: 'À recontacter' })
  })

  it('sauvegarde impossible : Terminer n’est pas envoyé', async () => {
    const api = mockApi({
      'PATCH /me/passages/7/evaluation': () => {
        throw new TypeError('Failed to fetch')
      },
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
    fireEvent.click(button(/Terminer l’entretien/))
    expect(await screen.findByText(/l’entretien n’a pas été terminé/)).toBeInTheDocument()
    expect(api.posts('/me/passages/7/finish')).toHaveLength(0)
  })

  it('refus 422 pendant la finalisation : Terminer n’est pas envoyé, grille de nouveau modifiable', async () => {
    const pending = deferred()
    const api = mockApi({ 'PATCH /me/passages/7/evaluation': () => pending.promise })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Curieux' }))
    fireEvent.click(button(/Terminer l’entretien/))
    await act(async () => pending.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Une étiquette choisie n’est plus proposée : actualisez la liste.'] } })))
    expect(await screen.findByText(/l’entretien n’a pas été terminé/)).toBeInTheDocument()
    expect(screen.getByText('Une étiquette choisie n’est plus proposée : actualisez la liste.')).toBeInTheDocument()
    expect(api.posts('/me/passages/7/finish')).toHaveLength(0)
    await waitFor(() => expect(button('Curieux')).toBeEnabled())
  })

  it('annulation lente : la protection de départ reste active ; après succès, retour sans confirmation', async () => {
    const save = deferred()
    const cancel = deferred()
    mockApi({ 'PATCH /me/passages/7/evaluation': () => save.promise, 'POST /me/passages/7/cancel': () => cancel.promise })
    const router = renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
    fireEvent.click(button('Annuler ce passage'))
    fireEvent.click(button('Confirmer l’annulation'))
    fireEvent.click(button('Apprenants'))
    expect(await screen.findByRole('alertdialog', { name: 'Des choix ne sont pas encore sauvegardés.' })).toBeInTheDocument()
    fireEvent.click(button('Rester'))
    await act(async () => cancel.resolve(json(200, { data: passage({ status: 'annule', number: null }) })))
    await waitFor(() => expect(router.state.location.pathname).toBe('/entreprise/apprenants'))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('confirmation de départ : focus gardé dans la fenêtre, Échap = Rester, focus rendu', async () => {
    const pending = deferred()
    mockApi({ 'PATCH /me/passages/7/evaluation': () => pending.promise })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
    const back = button('Apprenants')
    back.focus()
    fireEvent.click(back)
    const dialog = await screen.findByRole('alertdialog')
    const stay = within(dialog).getByRole('button', { name: 'Rester' })
    const leave = within(dialog).getByRole('button', { name: 'Quitter quand même' })
    expect(stay).toHaveFocus()
    fireEvent.keyDown(stay, { key: 'Tab' })
    expect(leave).toHaveFocus()
    fireEvent.keyDown(leave, { key: 'Tab', shiftKey: true })
    expect(stay).toHaveFocus()
    let top: HTMLElement = back
    while (top.parentElement && top.parentElement !== document.body) top = top.parentElement
    expect(top.inert).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(back).toHaveFocus()
  })

  it('Échap sur la confirmation au-dessus d’une autre couche : une seule fermeture à la fois', async () => {
    // Couche inférieure fictive, même protocole que le plein écran du CV.
    let lowerClosed = 0
    const lower = pushLayer('plein-ecran-fictif')
    const lowerEscape = onLayerEscape(lower, () => {
      lowerClosed += 1
    })
    document.addEventListener('keydown', lowerEscape)
    try {
      const pending = deferred()
      mockApi({ 'PATCH /me/passages/7/evaluation': () => pending.promise })
      renderAt()
      fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
      fireEvent.click(button('Apprenants'))
      await screen.findByRole('alertdialog')
      fireEvent.keyDown(document, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
      expect(lowerClosed).toBe(0)
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(lowerClosed).toBe(1)
    } finally {
      document.removeEventListener('keydown', lowerEscape)
      removeLayer(lower)
    }
  })

  it('départ avec un choix non sauvegardé : Rester garde l’écran, Quitter part', async () => {
    const pending = deferred()
    mockApi({ 'PATCH /me/passages/7/evaluation': () => pending.promise })
    const router = renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
    fireEvent.click(button('Apprenants'))
    const dialog = await screen.findByRole('alertdialog', { name: 'Des choix ne sont pas encore sauvegardés.' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rester' }))
    expect(router.state.location.pathname).toBe('/entreprise/entretien/7')
    expect(pressed(button(/^Retenu/))).toBe(true)

    await act(async () => {
      await router.navigate(-1)
    })
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Quitter quand même' }))
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/entreprise/entretien/7'))
  })

  it('tout est sauvegardé : aucun blocage au départ', async () => {
    mockApi()
    const router = renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
    await screen.findByText(/modifications sauvegardées/)
    fireEvent.click(button('Apprenants'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/entreprise/apprenants'))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})

describe('Entretien complémentaire', () => {
  it('activation : dernier recruteur proposé ; désactivation ; ajout d’un recruteur puis doublon', async () => {
    let created = false
    const api = mockApi({
      'POST /me/recruiters': () => {
        if (!created) {
          created = true
          OPTIONS.recruiters.push({ id: 32, name: 'Nouveau Fictif', email: 'nouveau@example.test', phone: '0611111111', job_title: null })
          return json(201, { data: OPTIONS.recruiters[1] })
        }
        return json(422, { message: 'Existe.', code: 'recruiter_exists', errors: { email: ['Existe.'] }, recruiter: OPTIONS.recruiters[0] })
      },
    })
    renderAt()
    fireEvent.click(await screen.findByRole('switch', { name: 'Je souhaite un entretien complémentaire' }))
    await waitFor(() => expect(api.patches().map((p) => Object.keys(p).filter((k) => k !== 'save_id')).flat()).toEqual(['followup_requested', 'recruiter_id']))
    const radio = screen.getByRole('radio', { name: /Recruteur Fictif/ })
    expect(radio).toBeChecked()
    // Constat 7 : vrais boutons radio d'un même groupe ; « Ajouter » hors du groupe.
    const group = screen.getByRole('group', { name: 'Recruteur à recontacter' })
    expect(within(group).getAllByRole('radio').every((r) => (r as HTMLInputElement).name === (radio as HTMLInputElement).name)).toBe(true)
    expect(within(group).queryByRole('button', { name: 'Ajouter un recruteur' })).not.toBeInTheDocument()

    fireEvent.click(button('Ajouter un recruteur'))
    const form = screen.getByRole('form', { name: 'Ajouter un recruteur' })
    fireEvent.change(within(form).getByLabelText('Nom'), { target: { value: 'Nouveau Fictif' } })
    fireEvent.change(within(form).getByLabelText('E-mail'), { target: { value: 'nouveau@example.test' } })
    fireEvent.change(within(form).getByLabelText('Téléphone'), { target: { value: '0611111111' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ recruiter_id: 32 }))

    fireEvent.click(button('Ajouter un recruteur'))
    const again = screen.getByRole('form', { name: 'Ajouter un recruteur' })
    fireEvent.change(within(again).getByLabelText('Nom'), { target: { value: 'Doublon' } })
    fireEvent.change(within(again).getByLabelText('E-mail'), { target: { value: 'RECRUTEUR@example.test' } })
    fireEvent.change(within(again).getByLabelText('Téléphone'), { target: { value: '06' } })
    fireEvent.click(within(again).getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ recruiter_id: 31 }))
    OPTIONS.recruiters.splice(1)

    fireEvent.click(screen.getByRole('switch', { name: 'Je souhaite un entretien complémentaire' }))
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ followup_requested: false }))
    expect(screen.queryByRole('group', { name: 'Recruteur à recontacter' })).not.toBeInTheDocument()
  })
})

describe('Modifier l’évaluation (T-32)', () => {
  const END = '2026-12-15T11:00:00+00:00'
  const SAVED = 'Évaluation de Prénom5 Nom5 enregistrée.'
  /** Passage « Évalué » dont le faux serveur garde l'évaluation à jour (relectures comprises). */
  function evaluated(start: Evaluation = evaluation({ outcome: 'a_l_etude', level_fit: 2 }), routes: Record<string, Handler> = {}) {
    let current = start
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: current }) }),
      'PATCH /me/passages/7/evaluation': (body) => {
        current = applyBody(current, body ?? {})
        return json(200, { data: current, saved_at: 'x', replayed: false })
      },
      ...routes,
    })
    return api
  }
  const save = () => fireEvent.click(button('Enregistrer les modifications'))

  it('mode « Modifier » : bandeau, valeurs pré-remplies, sauvegarde, puis retour avec message et sans Terminer', async () => {
    const api = evaluated()
    const router = renderAt()
    expect(await screen.findByRole('heading', { name: 'Modifier l’évaluation' })).toBeInTheDocument()
    expect(screen.getByText(/Vous modifiez l’évaluation de ce passage/)).toBeInTheDocument()
    expect(pressed(button(/^À l’étude/))).toBe(true)
    expect(screen.queryByRole('button', { name: /Terminer l’entretien/ })).not.toBeInTheDocument()

    fireEvent.click(button(/^Retenu/))
    fireEvent.change(screen.getByLabelText('Commentaire'), { target: { value: 'Revu après échange' } })
    save()
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entreprise/apprenants')
    expect(api.patches().map((b) => Object.keys(b).filter((k) => k !== 'save_id'))).toEqual([['outcome'], ['comment']])
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)

    // Réouverture : les nouvelles valeurs, jamais une copie ancienne du cache.
    await act(async () => router.navigate('/entreprise/entretien/7'))
    await waitFor(() => expect(pressed(button(/^Retenu/))).toBe(true))
    expect(screen.getByLabelText('Commentaire')).toHaveValue('Revu après échange')
  })

  it('rien en attente : retour direct, aucune requête d’écriture', async () => {
    const api = evaluated()
    const router = renderAt()
    await screen.findByRole('heading', { name: 'Modifier l’évaluation' })
    save()
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entreprise/apprenants')
    expect(api.calls.filter((c) => c.method !== 'GET')).toHaveLength(0)
  })

  it('sauvegarde lente au clic : aucune navigation avant sa confirmation', async () => {
    const slow = deferred()
    evaluated(undefined, { 'PATCH /me/passages/7/evaluation': () => slow.promise })
    const router = renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
    save()
    await new Promise((r) => setTimeout(r, 50))
    expect(router.state.location.pathname).toBe('/entreprise/entretien/7')
    expect(screen.getByText('Sauvegarde des choix…')).toBeInTheDocument()
    await act(async () => slow.resolve(json(200, { data: evaluation({ outcome: 'retenu', level_fit: 2 }), saved_at: 'x', replayed: false })))
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
  })

  it('refus reçu AVANT le clic, clic sans correction : pas de retour ; correction confirmée : retour', async () => {
    const api = evaluated(undefined, {
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 1 ? json(422, { message: 'Refus.', errors: { strength_ids: ['Étiquette refusée.'] } }) : json(200, { data: applyBody(evaluation({ outcome: 'a_l_etude', level_fit: 2 }), body ?? {}), saved_at: 'x', replayed: false }),
    })
    const router = renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Curieux' }))
    await screen.findByText('Étiquette refusée.')
    await screen.findByText(/modifications sauvegardées/)

    save()
    expect(await screen.findByText(/Un choix a été refusé : les modifications n’ont pas toutes été enregistrées/)).toBeInTheDocument()
    expect(screen.getByText('Étiquette refusée.')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entreprise/entretien/7')
    expect(screen.queryByText(SAVED)).not.toBeInTheDocument()

    fireEvent.click(button('Projets solides'))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await waitFor(() => expect(screen.queryByText('Étiquette refusée.')).not.toBeInTheDocument())
    // Recette du 05/12 : le message du haut disparaît aussi dès la correction, sans attendre un nouveau clic.
    await waitFor(() => expect(screen.queryByText(/Un choix a été refusé/)).not.toBeInTheDocument())
    save()
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
  })

  it('refus pendant un premier essai, second clic sans correction : toujours pas de retour', async () => {
    const pending = deferred()
    // Première sauvegarde retenue puis refusée ; les suivantes sont acceptées (une réponse ne se lit qu'une fois).
    evaluated(undefined, {
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 1 ? pending.promise : json(200, { data: applyBody(evaluation({ outcome: 'a_l_etude', level_fit: 2 }), body ?? {}), saved_at: 'x', replayed: false }),
    })
    const router = renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Curieux' }))
    save()
    await act(async () => pending.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Étiquette refusée.'] } })))
    expect(await screen.findByText(/Un choix a été refusé/)).toBeInTheDocument()
    await waitFor(() => expect(button('Enregistrer les modifications')).toBeEnabled())
    save()
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.getByText(/Un choix a été refusé/)).toBeInTheDocument()
    expect(screen.getByText('Étiquette refusée.')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entreprise/entretien/7')
    // Correction pendant l'attente (refus reçu PENDANT la finalisation) : le message du haut disparaît aussi.
    fireEvent.click(button('Projets solides'))
    await waitFor(() => expect(screen.queryByText('Étiquette refusée.')).not.toBeInTheDocument())
    await waitFor(() => expect(screen.queryByText(/Un choix a été refusé/)).not.toBeInTheDocument())
  })

  it.each([
    ['passage_closed', json(409, { message: 'Fermé.', code: 'passage_closed' }), 'Les entretiens de cet événement sont fermés : la grille est désormais en lecture seule.'],
    ['passage_cancelled', json(409, { message: 'Annulé.', code: 'passage_cancelled' }), 'Ce passage a été annulé entre-temps.'],
    ['404', json(404, { message: 'Introuvable.' }), 'Ce passage n’est plus accessible : la grille est en lecture seule.'],
  ])('fermeture %s au clic puis relecture en échec : grille bloquée, raison conservée, aucun retour', async (_code, response, reason) => {
    let reads = 0
    const comment = deferred()
    const api = evaluated(undefined, {
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: evaluation({ outcome: 'a_l_etude' }) }) }) : json(503, { message: 'Indisponible.' })
      },
      'PATCH /me/passages/7/evaluation': () => comment.promise,
    })
    const router = renderAt()
    fireEvent.change(await screen.findByLabelText('Commentaire'), { target: { value: 'Dernier mot' } })
    save()
    await act(async () => comment.resolve(response.clone()))
    expect(await screen.findByText(reason)).toBeInTheDocument()
    await waitFor(() => expect(reads).toBe(2))
    expect(await screen.findByText(/n’a pas pu être relu/)).toBeInTheDocument()
    expect(screen.getByText(reason)).toBeInTheDocument()
    expect(screen.queryByText(/Réessayez/)).not.toBeInTheDocument()
    expect(button('Enregistrer les modifications')).toBeDisabled()
    expect(button(/^Retenu/)).toBeDisabled()
    expect(router.state.location.pathname).toBe('/entreprise/entretien/7')
    expect(api.patches()).toHaveLength(1)
  })

  it('422 au clic, relecture en échec, puis correction et nouvel essai réussi', async () => {
    let reads = 0
    const api = evaluated(undefined, {
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: evaluation({ outcome: 'a_l_etude' }) }) }) : json(503, { message: 'Indisponible.' })
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 1 ? json(422, { message: 'Refus.', errors: { improvement_ids: ['Valeur refusée.'] } }) : json(200, { data: applyBody(evaluation({ outcome: 'a_l_etude' }), body ?? {}), saved_at: 'x', replayed: false }),
    })
    const router = renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'CV à améliorer' }))
    save()
    expect(await screen.findByText(/Un choix a été refusé/)).toBeInTheDocument()
    await waitFor(() => expect(reads).toBe(2))
    // Les deux messages restent : le refus et l'échec de la relecture.
    expect(await screen.findByText(/n’a pas pu être relu/)).toBeInTheDocument()
    expect(screen.getByText(/Un choix a été refusé/)).toBeInTheDocument()
    expect(pressed(button('CV à améliorer'))).toBe(false)
    expect(router.state.location.pathname).toBe('/entreprise/entretien/7')

    fireEvent.click(button(/^Retenu/))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    // Le refus de la rubrique n'est pas corrigé : le retour reste refusé tant qu'il est affiché.
    save()
    expect(await screen.findByText(/Un choix a été refusé/)).toBeInTheDocument()
    fireEvent.click(button('CV à améliorer'))
    await waitFor(() => expect(api.patches()).toHaveLength(3))
    await waitFor(() => expect(screen.queryByText('Valeur refusée.')).not.toBeInTheDocument())
    save()
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
  })

  it('incident réseau au clic, puis reprise automatique et nouvel essai', async () => {
    const api = evaluated(undefined, {
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) throw new TypeError('Failed to fetch')
        return json(200, { data: applyBody(evaluation({ outcome: 'a_l_etude', level_fit: 2 }), body ?? {}), saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
    save()
    expect(await screen.findByText(/Des choix ne sont pas encore sauvegardés : les modifications n’ont pas toutes été enregistrées/)).toBeInTheDocument()
    await waitFor(() => expect(api.patches()).toHaveLength(2), { timeout: 3000 })
    expect(api.patches()[1].save_id).toBe(api.patches()[0].save_id)
    await screen.findByText(/modifications sauvegardées/)
    save()
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
  })

  it('départ avec un choix non sauvegardé : confirmation, comme en cours d’entretien', async () => {
    const slow = deferred()
    evaluated(undefined, { 'PATCH /me/passages/7/evaluation': () => slow.promise })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
    fireEvent.click(button('Apprenants'))
    expect(await screen.findByText('Des choix ne sont pas encore sauvegardés.')).toBeInTheDocument()
    fireEvent.click(button('Rester'))
    expect(screen.getByRole('heading', { name: 'Modifier l’évaluation' })).toBeInTheDocument()
  })

  it('après le jour J : lecture seule avec le message explicite, aucune écriture', async () => {
    const api = mockApi({ 'GET /me/passages/7': () => json(200, { data: passage({ status: 'evalue', can_write: false, ended_at: END, evaluation: evaluation({ outcome: 'retenu', level_fit: 3 }) }) }) })
    renderAt()
    expect(await screen.findByRole('heading', { name: 'Évaluation' })).toBeInTheDocument()
    expect(screen.getByText('Les modifications ne sont plus possibles après le jour de l’événement.')).toBeInTheDocument()
    const retenu = button(/^Retenu/)
    expect(pressed(retenu)).toBe(true)
    expect(retenu).toBeDisabled()
    expect(screen.queryByRole('button', { name: /Terminer l’entretien|Enregistrer les modifications|Annuler ce passage/ })).not.toBeInTheDocument()
    expect(api.patches()).toHaveLength(0)
  })

  it('passage terminé ailleurs (décision 7) : saisie faite pendant la relecture conservée, mode « Modifier »', async () => {
    let reads = 0
    const reread = deferred()
    let current = evaluation({ outcome: 'a_l_etude' })
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: current }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } })
        current = applyBody(current, body ?? {})
        return json(200, { data: current, saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Curieux' }))
    await waitFor(() => expect(reads).toBe(2))
    // Saisie APRÈS le départ de la relecture, confirmée avant sa réponse.
    fireEvent.click(button('2 sur 4 : Correcte'))
    fireEvent.change(screen.getByLabelText('Commentaire'), { target: { value: 'Saisie locale' } })
    await waitFor(() => expect(api.patches()).toHaveLength(3))
    // Réponse ancienne : passage « Évalué » ailleurs, niveau et commentaire d'avant, opportunité nouvelle.
    await act(async () =>
      reread.resolve(json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: evaluation({ outcome: 'retenu', opportunities: [OPTIONS.opportunities[1]], level_communication: 4, comment: 'Ancien' }) }) })),
    )
    expect(await screen.findByRole('heading', { name: 'Modifier l’évaluation' })).toBeInTheDocument()
    expect(pressed(button('2 sur 4 : Correcte'))).toBe(true)
    expect(screen.getByLabelText('Commentaire')).toHaveValue('Saisie locale')
    // Rubriques libres reprises depuis la relecture.
    expect(pressed(button(/^Retenu/))).toBe(true)
    expect(pressed(button('Emploi fictif'))).toBe(true)
    await screen.findByText(/modifications sauvegardées/)
  })

  // Revue du code T-32, constat 1, scénario A : relecture de récupération de Terminer / Annuler.
  const other = evaluation({ outcome: 'a_l_etude', strengths: [OPTIONS.strengths[0], OPTIONS.strengths[1]], comment: 'Ajouté ailleurs' })

  it('Terminer sans réponse, relecture réussie : la grille montre l’état relu ; un retrait garde l’autre étiquette', async () => {
    let reads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return json(200, { data: reads === 1 ? passage({ evaluation: evaluation({ outcome: 'a_l_etude', strengths: [OPTIONS.strengths[0]] }) }) : passage({ status: 'evalue', ended_at: END, evaluation: other }) })
      },
      'POST /me/passages/7/finish': () => {
        throw new TypeError('Failed to fetch')
      },
      'PATCH /me/passages/7/evaluation': (body) => json(200, { data: applyBody(other, body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /Terminer l’entretien/ }))
    expect(await screen.findByText(/L’état ci-dessous vient d’être relu/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Modifier l’évaluation' })).toBeInTheDocument()
    await waitFor(() => expect(pressed(button('Projets solides'))).toBe(true))
    expect(screen.getByLabelText('Commentaire')).toHaveValue('Ajouté ailleurs')

    fireEvent.click(button('Curieux'))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    expect(api.patches()[0]).toMatchObject({ strength_ids: [12] })
  })

  it('Annuler sans effet sur un passage « Évalué », relecture réussie : la grille montre l’état relu', async () => {
    let reads = 0
    mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: reads === 1 ? evaluation({ outcome: 'a_l_etude', strengths: [OPTIONS.strengths[0]] }) : other }) })
      },
      'POST /me/passages/7/cancel': () => json(503, { message: 'Indisponible.' }),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler ce passage' }))
    fireEvent.click(button('Confirmer l’annulation'))
    expect(await screen.findByText(/L’état ci-dessous vient d’être relu/)).toBeInTheDocument()
    await waitFor(() => expect(pressed(button('Projets solides'))).toBe(true))
    expect(screen.getByLabelText('Commentaire')).toHaveValue('Ajouté ailleurs')
  })

  it('Annuler sans réponse pendant une sauvegarde en vol : la relecture ne remplace pas le choix en vol', async () => {
    let reads = 0
    const flight = deferred()
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: reads === 1 ? evaluation({ outcome: 'a_l_etude' }) : other }) })
      },
      'POST /me/passages/7/cancel': () => json(503, { message: 'Indisponible.' }),
      'PATCH /me/passages/7/evaluation': () => flight.promise,
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
    fireEvent.click(button('Annuler ce passage'))
    fireEvent.click(button('Confirmer l’annulation'))
    expect(await screen.findByText(/L’état ci-dessous vient d’être relu/)).toBeInTheDocument()
    await waitFor(() => expect(pressed(button('Projets solides'))).toBe(true))
    expect(pressed(button(/^Retenu/))).toBe(true)
    await act(async () => flight.resolve(json(200, { data: { ...other, outcome: 'retenu' }, saved_at: 'x', replayed: false })))
    expect(pressed(button(/^Retenu/))).toBe(true)
    expect(api.patches()).toHaveLength(1)
  })

  it('« Enregistrer » réussi, relecture en échec, réouverture : les valeurs confirmées (scénario B)', async () => {
    let reads = 0
    let current = evaluation({ outcome: 'a_l_etude' })
    mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: current }) }) : json(503, { message: 'Indisponible.' })
      },
      'PATCH /me/passages/7/evaluation': (body) => {
        current = applyBody(current, body ?? {})
        return json(200, { data: current, saved_at: 'x', replayed: false })
      },
    })
    const router = renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Retenu/ }))
    await screen.findByText(/modifications sauvegardées/)
    save()
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
    await act(async () => router.navigate('/entreprise/entretien/7'))
    await waitFor(() => expect(pressed(button(/^Retenu/))).toBe(true))
    expect(pressed(button(/^À l’étude/))).toBe(false)
  })

  it('ouverture sur une copie en cache ancienne : la lecture fraîche réussie est reprise par la grille', async () => {
    let current = evaluation({ outcome: 'a_l_etude' })
    mockApi({ 'GET /me/passages/7': () => json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: current }) }) })
    const router = renderAt()
    await waitFor(() => expect(pressed(button(/^À l’étude/))).toBe(true))
    await act(async () => router.navigate('/entreprise/apprenants'))
    // Une autre session modifie l'évaluation ; le cache garde l'ancienne.
    current = evaluation({ outcome: 'retenu', comment: 'Autre session' })
    await act(async () => router.navigate('/entreprise/entretien/7'))
    await waitFor(() => expect(pressed(button(/^Retenu/))).toBe(true))
    expect(screen.getByLabelText('Commentaire')).toHaveValue('Autre session')
  })

  it('fermeture pendant Terminer, relecture en échec : la raison reste, Terminer n’est pas envoyé', async () => {
    let reads = 0
    const comment = deferred()
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage() }) : json(503, { message: 'Indisponible.' })
      },
      'PATCH /me/passages/7/evaluation': () => comment.promise,
    })
    renderAt()
    fireEvent.change(await screen.findByLabelText('Commentaire'), { target: { value: 'Fin' } })
    fireEvent.click(button(/Terminer l’entretien/))
    await act(async () => comment.resolve(json(409, { message: 'Annulé.', code: 'passage_cancelled' })))
    expect(await screen.findByText('Ce passage a été annulé entre-temps.')).toBeInTheDocument()
    await waitFor(() => expect(reads).toBe(2))
    expect(await screen.findByText(/n’a pas pu être relu/)).toBeInTheDocument()
    expect(screen.getByText('Ce passage a été annulé entre-temps.')).toBeInTheDocument()
    expect(screen.queryByText(/Réessayez/)).not.toBeInTheDocument()
    expect(api.posts('/me/passages/7/finish')).toHaveLength(0)
  })
})

describe('Téléphone', () => {
  it('bascule « CV | Évaluation »', async () => {
    mockApi()
    renderAt()
    const cvTab = await screen.findByRole('button', { name: 'CV' })
    fireEvent.click(cvTab)
    expect(pressed(cvTab)).toBe(true)
    expect(screen.getByRole('button', { name: 'Évaluation' })).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('Libellés fixes', () => {
  it('concordent avec le cahier des charges et le serveur (Evaluation::OUTCOMES / CRITERIA)', async () => {
    const { OUTCOMES, CRITERIA } = await import('./evaluationApi')
    expect(OUTCOMES.map((o) => [o.value, o.label])).toEqual([['retenu', 'Retenu'], ['a_l_etude', 'À l’étude'], ['non_retenu', 'Non retenu']])
    expect(CRITERIA.map((c) => [c.field, c.label, c.levels])).toEqual([
      ['level_technical', 'Compétences techniques', ['Insuffisantes pour nos besoins', 'Bases à consolider', 'Opérationnel avec accompagnement', 'Autonome']],
      ['level_communication', 'Communication', ['Difficile à suivre', 'Correcte', 'Claire et structurée', 'Très convaincante']],
      ['level_motivation', 'Motivation pour l’entreprise', ['Faible', 'Moyenne', 'Réelle', 'Très forte, s’est renseigné sur l’entreprise']],
      ['level_fit', 'Adéquation au poste', ['Faible', 'Partielle', 'Bonne', 'Excellente']],
    ])
  })
})
