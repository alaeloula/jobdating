import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import { nextSessionEpoch } from '../lib/api'
import type { CurrentUser } from '../auth/types'
import { addressFrom, stateFrom, type Comment, type FollowUpDetailResponse, type FollowUpList, type FollowUpOptions, type FollowUpRow } from './api'

/**
 * Écran « Suivi des passages » (T-44 ; plan v1.2, § 3). Données fictives uniquement. Le serveur calcule tout ;
 * on vérifie l'affichage, l'adresse, les droits, et les RELECTURES réellement effectuées après une écriture
 * et après un refus 409 (le prochain essai doit porter la nouvelle révision).
 */
const MANAGER = ['follow_up.view', 'follow_up.manage', 'exports.create']
const READER = ['follow_up.view', 'exports.create']
const user = (role: CurrentUser['role'], permissions = MANAGER): CurrentUser => ({
  id: 1, first_name: 'Compte', last_name: 'Fictif', email: 'compte@example.test', username: null, role, role_label: role, permissions, home: '/pilotage',
})

const OPTIONS: FollowUpOptions = {
  events: [{ id: 1, label: 'JobDating 2026/2027', date: '2026-12-15', current: true }, { id: 2, label: 'JobDating 2025/2026', date: '2025-12-10', current: false }],
  companies: [{ id: 10, label: 'Entreprise X fictive' }],
  filieres: [{ id: 1, label: 'JAV – Java fictif' }],
  campuses: [{ id: 1, label: 'Campus Nord' }],
  opportunity_types: [{ id: 1, label: 'Stage fictif', active: true }, { id: 2, label: 'CDD fictif', active: true }, { id: 3, label: 'Ancien type', active: false }],
  statuses: [{ value: 'en_cours', label: 'En cours' }, { value: 'concluant', label: 'Concluant' }, { value: 'abandonne', label: 'Abandonné' }],
}

function row(id: number, extra: Partial<FollowUpRow> = {}): FollowUpRow {
  return {
    id, event: { id: 1, name: 'JobDating 2026/2027' }, started_at: '2026-12-15T09:00:00+00:00', cancelled: false,
    learner: { id: id + 100, first_name: `Prénom ${id}`, last_name: 'Fictif', filiere: 'JAV', campus: 'Campus Nord' },
    company: { id: 10, name: 'Entreprise X fictive' },
    day_choice: { value: 'retenu', label: 'Adéquat' },
    // Entretien demandé SANS recruteur (décision 15) : contact de l'entreprise seulement.
    followup: { requested: true, recruiter: null, company_contact: { name: 'Contact RH fictif', email: 'rh@example.test' } },
    status: { value: 'en_cours', label: 'En cours' }, opportunity_type: null, revision: 0, status_updated_at: null,
    comments: { count: 0, last: null },
    ...extra,
  }
}

function list(extra: Partial<FollowUpList> = {}): FollowUpList {
  return {
    filters: [{ key: 'events', label: 'Événement', values: ['JobDating 2026/2027 (courant)'] }], event_ids: [1],
    counters: { passages: 36, cancelled: 2, in_progress: 27, successful: 6, abandoned: 5, followups: 9 },
    banner: [{ event_id: 1, event: 'JobDating 2026/2027', milestone: 7, open_count: 27 }],
    data: [row(1), row(2, { followup: { requested: true, recruiter: { name: 'Recruteur Fictif', job_title: 'RH', email: 'rec@example.test', phone: null }, company_contact: null }, status: { value: 'concluant', label: 'Concluant' }, opportunity_type: { id: 2, label: 'CDD fictif', active: true }, revision: 2, comments: { count: 1, last: { excerpt: 'CDD signé dès janvier.', author: 'Admin Fictif', created_at: '2026-12-13T16:05:00+00:00' } } })],
    page: 1, per_page: 50, total: 2, last_page: 1, sort: 'date', direction: 'desc',
    ...extra,
  }
}

const comment = (id: number, extra: Partial<Comment> = {}): Comment => ({
  id, author: 'Cme Fictive', mine: true, body: 'Relance fictive.', created_at: '2026-12-14T10:42:00+00:00', edited_at: null, can_edit: true, ...extra,
})

function detail(extra: Partial<FollowUpDetailResponse> = {}): FollowUpDetailResponse {
  const { comments: _c, ...base } = row(1)
  return {
    ...base,
    evaluation: { outcome: 'retenu', outcome_label: 'Adéquat', opportunities: ['Stage fictif'], levels: [{ key: 'level_technical', label: 'Compétences techniques', value: 4, value_label: 'Autonome' }], strengths: ['Rigueur fictive'], improvements: [], comment: null },
    last_saved: { by: 'Compte entreprise fictif', at: '2026-12-15T09:20:00+00:00' },
    history: [],
    comments: [comment(5), comment(4, { author: 'Autre CME', mine: false, can_edit: false, body: 'Avis d’une collègue.' })],
    ...extra,
  }
}

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

type Call = { method: string; url: string; body: unknown }
type Handler = (call: Call, n: number) => Response | Promise<Response>

/** Faux serveur : « MÉTHODE /chemin » → réponse ; tout appel inattendu échoue. */
function mockApi(routes: Record<string, Handler>, me: CurrentUser = user('cme')) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = decodeURIComponent(String(input))
    const method = init?.method ?? 'GET'
    const call = { method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined }
    if (url.startsWith('/sanctum')) return json(204)
    calls.push(call)
    if (url === '/api/v1/me') return json(200, { data: me })
    const path = url.replace(/^\/api\/v1/, '').split('?')[0]
    const key = `${method} ${path}`
    const n = calls.filter((c) => `${c.method} ${c.url.replace(/^\/api\/v1/, '').split('?')[0]}` === key).length
    const handler = routes[key] ?? (key === 'GET /follow-ups/options' ? () => json(200, OPTIONS) : undefined)
    if (!handler) throw new Error(`Appel inattendu : ${key}`)
    return handler(call, n)
  }))
  const count = (key: string) => calls.filter((c) => `${c.method} ${c.url.replace(/^\/api\/v1/, '').split('?')[0]}` === key).length
  return { calls, count, last: (key: string) => [...calls].reverse().find((c) => `${c.method} ${c.url.replace(/^\/api\/v1/, '').split('?')[0]}` === key) }
}

function deferred() {
  let resolve: (r: Response) => void = () => undefined
  const promise = new Promise<Response>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

function renderAt(entry: string) {
  // Configuration de production (`App.tsx`) : pas de relecture au retour de la fenêtre (plan T-62, § 3.2).
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
  const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: [entry] })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { router }
}
const address = (router: ReturnType<typeof renderAt>['router']) => `${router.state.location.pathname}${router.state.location.search}`

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }))
  document.cookie = 'JOBDATING-XSRF=fictif'
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('adresse du suivi', () => {
  it('lecture et écriture stables ; valeurs invalides ignorées', () => {
    const state = stateFrom(new URLSearchParams('company_ids=10,x,10&statuses=concluant,bidon&day_choices=annule&followup=oui&with_comments=peut-etre&sort=learner&direction=asc&page=2&passage=7'))
    expect(state.company_ids).toEqual(['10'])
    expect(state.statuses).toEqual(['concluant'])
    expect(state.with_comments).toBe('')
    expect(addressFrom(state)).toBe('?company_ids=10&statuses=concluant&day_choices=annule&followup=oui&sort=learner&direction=asc&page=2&passage=7')
    expect(addressFrom(stateFrom(new URLSearchParams('sort=cv&passage=0&page=-1')))).toBe('')
  })
})

describe('écran « Suivi des passages »', () => {
  it('menu pour la CME, l’administrateur et la Direction ; jamais pour l’entreprise', async () => {
    for (const role of ['cme', 'administrateur', 'direction'] as const) {
      mockApi({ 'GET /follow-ups': () => json(200, list()) }, user(role, role === 'direction' ? READER : MANAGER))
      renderAt('/suivi-passages')
      expect(await screen.findByRole('link', { name: 'Suivi des passages' })).toBeInTheDocument()
      expect(await screen.findByRole('heading', { name: 'Suivi des passages' })).toBeInTheDocument()
      cleanup()
    }
    mockApi({}, { ...user('entreprise', []), home: '/entreprise' })
    const { router } = renderAt('/suivi-passages')
    await waitFor(() => expect(address(router)).not.toBe('/suivi-passages'))
    expect(screen.queryByRole('link', { name: 'Suivi des passages' })).not.toBeInTheDocument()
  })

  it('compteurs, bandeau, liste ; recruteur facultatif affiché sans nom inventé', async () => {
    mockApi({ 'GET /follow-ups': () => json(200, list()) })
    renderAt('/suivi-passages')
    const counters = await screen.findByLabelText('Compteurs')
    expect(within(counters).getByText('36')).toBeInTheDocument()
    expect(within(counters).getByText('dont 2 annulés')).toBeInTheDocument()
    expect(within(counters).getByText('27')).toBeInTheDocument()
    expect(screen.getByLabelText('Rappels de suivi')).toHaveTextContent('Rappel J+7 · 27 suivis sont encore « En cours » (JobDating 2026/2027).')
    expect(screen.getByLabelText('Filtres appliqués')).toHaveTextContent('Événement = JobDating 2026/2027 (courant)')
    const table = screen.getByRole('table')
    const first = within(table).getAllByRole('row')[1]
    expect(first).toHaveTextContent('Recruteur non précisé')
    expect(first).toHaveTextContent('Aucun')
    const second = within(table).getAllByRole('row')[2]
    expect(second).toHaveTextContent('Recruteur Fictif')
    expect(second).toHaveTextContent('CDD fictif')
    expect(second).toHaveTextContent('« CDD signé dès janvier. »')
  })

  it('filtres et tri : adresse et requête mises à jour, page remise à 1', async () => {
    const api = mockApi({ 'GET /follow-ups': () => json(200, list()) })
    const { router } = renderAt('/suivi-passages?page=2')
    await screen.findByLabelText('Compteurs')
    fireEvent.click(screen.getByRole('button', { name: /Statut de suivi/ }))
    fireEvent.click(await within(screen.getByRole('group', { name: /Statut de suivi/ })).findByRole('checkbox', { name: 'Concluant' }))
    await waitFor(() => expect(address(router)).toBe('/suivi-passages?statuses=concluant'))
    await waitFor(() => expect(api.last('GET /follow-ups')?.url).toBe('/api/v1/follow-ups?statuses[]=concluant'))

    fireEvent.click(screen.getByRole('button', { name: /Apprenant/ }))
    await waitFor(() => expect(address(router)).toBe('/suivi-passages?statuses=concluant&sort=learner&direction=asc'))
    await waitFor(() => expect(api.last('GET /follow-ups')?.url).toBe('/api/v1/follow-ups?statuses[]=concluant&sort=learner&direction=asc'))
  })

  it('erreur de chargement : message et « Réessayer »', async () => {
    const api = mockApi({ 'GET /follow-ups': (_c, n) => (n === 1 ? json(500, { message: 'Panne fictive.' }) : json(200, list())) })
    renderAt('/suivi-passages')
    expect(await screen.findByText(/Panne fictive\. Vos filtres sont conservés\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByLabelText('Compteurs')).toBeInTheDocument()
    expect(api.count('GET /follow-ups')).toBe(2)
  })

  it('fenêtre de détail : ouverte au clic, contenu, Échap la ferme et rend le focus', async () => {
    mockApi({ 'GET /follow-ups': () => json(200, list()), 'GET /follow-ups/1': () => json(200, { data: detail() }) })
    const { router } = renderAt('/suivi-passages')
    const trigger = await screen.findByRole('button', { name: 'Prénom 1 Fictif' })
    trigger.focus()
    fireEvent.click(trigger)
    const dialog = await screen.findByRole('dialog', { name: 'Suivi du passage' })
    expect(address(router)).toBe('/suivi-passages?passage=1')
    expect(await within(dialog).findByText(/Contact de l’entreprise : Contact RH fictif · rh@example\.test/)).toBeInTheDocument()
    expect(within(dialog).getByText('Demandé · Recruteur non précisé')).toBeInTheDocument()
    expect(within(dialog).getByText(/Dernière modification par Compte entreprise fictif/)).toBeInTheDocument()
    expect(within(dialog).getByText('Jamais visible par l’entreprise ni l’apprenant.')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(address(router)).toBe('/suivi-passages')
    expect(screen.getByRole('button', { name: 'Prénom 1 Fictif' })).toHaveFocus()
  })

  it('recruteur aux informations facultatives (T-67) : jamais sans texte ; contact de l’entreprise s’il est injoignable', async () => {
    const contact = { name: 'Contact RH fictif', email: 'rh@example.test' }
    const only = (extra: object) => ({ name: null, job_title: null, email: null, phone: null, ...extra })
    const cases = [
      { recruiter: only({ phone: '0600000000' }), shown: '0600000000', contact: null },
      { recruiter: only({ name: 'Recruteur Fictif', job_title: 'RH' }), shown: 'Recruteur Fictif', contact },
    ]
    for (const c of cases) {
      const followup = { requested: true, recruiter: c.recruiter, company_contact: c.contact }
      mockApi({ 'GET /follow-ups': () => json(200, { ...list(), data: [row(1, { followup })] }), 'GET /follow-ups/1': () => json(200, { data: detail({ followup }) }) })
      renderAt('/suivi-passages?passage=1')
      const dialog = await screen.findByRole('dialog', { name: 'Suivi du passage' })
      expect(await within(dialog).findByText(/Demandé · Recruteur :/)).toHaveTextContent(`Demandé · Recruteur : ${c.shown}`)
      expect(within(dialog).queryByText(/Contact de l’entreprise : Contact RH fictif · rh@example\.test/) !== null).toBe(c.contact !== null)
      expect(screen.getAllByText(c.shown).length).toBeGreaterThan(1)
      cleanup()
    }
  })

  it('statut : type final exigé pour « Concluant », envoi de la révision et du statut affichés, puis relectures', async () => {
    let saved = false
    const api = mockApi({
      'GET /follow-ups': () => json(200, list()),
      'GET /follow-ups/1': () => json(200, { data: saved ? detail({ status: { value: 'concluant', label: 'Concluant' }, opportunity_type: { id: 1, label: 'Stage fictif', active: true }, revision: 1 }) : detail() }),
      'PATCH /follow-ups/1/status': () => {
        saved = true
        return json(200, { data: detail({ status: { value: 'concluant', label: 'Concluant' }, opportunity_type: { id: 1, label: 'Stage fictif', active: true }, revision: 1 }) })
      },
    })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'Concluant' }))
    const save = within(dialog).getByRole('button', { name: 'Enregistrer le statut' })
    // Type manquant : bouton inactif (aria-disabled, il reste atteignable au clavier) et aucun envoi.
    expect(save).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(save)
    expect(api.count('PATCH /follow-ups/1/status')).toBe(0)
    const select = within(dialog).getByRole('combobox', { name: /Type final/ })
    // Type désactivé jamais proposé pour une nouvelle affectation.
    expect(within(select).queryByRole('option', { name: /Ancien type/ })).not.toBeInTheDocument()
    fireEvent.change(select, { target: { value: '1' } })
    const listBefore = api.count('GET /follow-ups')
    const detailBefore = api.count('GET /follow-ups/1')
    save.focus()
    fireEvent.click(save)
    await waitFor(() => expect(within(dialog).getByText('Statut enregistré.')).toBeInTheDocument())
    expect(api.last('PATCH /follow-ups/1/status')?.body).toEqual({ status: 'concluant', opportunity_type_id: 1, expected_revision: 0, expected_status: 'en_cours' })
    // Relectures réellement effectuées : liste (compteurs, bandeau) ET détail.
    await waitFor(() => expect(api.count('GET /follow-ups')).toBeGreaterThan(listBefore))
    await waitFor(() => expect(api.count('GET /follow-ups/1')).toBeGreaterThan(detailBefore))
    // Le focus du clavier reste sur le bouton après l'enregistrement et la relecture (revue du code, constat 3).
    await waitFor(() => expect(within(dialog).getByRole('radio', { name: 'Concluant' })).toHaveAttribute('aria-checked', 'true'))
    expect(save).toBeInTheDocument()
    expect(save).toHaveFocus()
  })

  it('409 puis relecture en échec : enregistrement bloqué jusqu’à une relecture réussie (revue du code, constat 2)', async () => {
    let conflict = false
    let healthy = false
    const api = mockApi({
      'GET /follow-ups': () => json(200, list()),
      // Après le conflit, les relectures échouent jusqu'à ce que le serveur fictif soit « réparé ».
      'GET /follow-ups/1': () => (!conflict ? json(200, { data: detail() }) : !healthy ? json(500, { message: 'Panne fictive.' }) : json(200, { data: detail({ status: { value: 'abandonne', label: 'Abandonné' }, revision: 3 }) })),
      'PATCH /follow-ups/1/status': (_c, n) => {
        if (n === 1) {
          conflict = true
          return json(409, { message: 'Le suivi a changé.' })
        }
        return json(200, { data: detail({ revision: 4 }) })
      },
    })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'Abandonné' }))
    const save = within(dialog).getByRole('button', { name: 'Enregistrer le statut' })
    fireEvent.click(save)
    const alert = (await within(dialog).findByText(/son état actuel n’a pas pu être relu/)).closest('p') as HTMLElement
    // Jamais « l'état actuel est affiché » ici, et aucun nouvel envoi avec l'ancienne révision.
    expect(within(dialog).queryByText(/l’état actuel est affiché/)).not.toBeInTheDocument()
    expect(save).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(save)
    expect(api.count('PATCH /follow-ups/1/status')).toBe(1)

    healthy = true
    fireEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }))
    expect(await within(dialog).findByText(/l’état actuel est affiché/)).toBeInTheDocument()
    expect(within(dialog).getByRole('radio', { name: 'Abandonné' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(within(dialog).getByRole('radio', { name: 'En cours' }))
    fireEvent.click(save)
    await waitFor(() => expect(api.count('PATCH /follow-ups/1/status')).toBe(2))
    expect(api.last('PATCH /follow-ups/1/status')?.body).toEqual({ status: 'en_cours', opportunity_type_id: null, expected_revision: 3, expected_status: 'abandonne' })
  })

  it('lecture terminée AVANT le 409 (après un commentaire) : ne débloque jamais l’enregistrement (contre-revue, constat 1)', async () => {
    let conflict = false
    let commented = false
    let answer: (r: Response) => void = () => undefined
    const api = mockApi({
      'GET /follow-ups': () => json(200, list()),
      'GET /follow-ups/1': () => {
        if (conflict) return json(500, { message: 'Panne fictive.' })
        return json(200, { data: commented ? detail({ comments: [comment(6, { body: 'Lu avant le 409.' })] }) : detail() })
      },
      'PATCH /follow-ups/1/status': () => new Promise<Response>((resolve) => {
        answer = resolve
      }),
      'POST /follow-ups/1/comments': () => {
        commented = true
        return json(201, { data: comment(6, { body: 'Lu avant le 409.' }) })
      },
    })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'Abandonné' }))
    const save = within(dialog).getByRole('button', { name: 'Enregistrer le statut' })
    fireEvent.click(save)
    // Horloge figée AVANT la lecture : cette lecture et le 409 ont la MÊME heure (contre-revue 2, constat 1 :
    // une comparaison d'heures débloquerait ici ; contre-revue 3, constat 3).
    vi.spyOn(Date, 'now').mockReturnValue(Date.now())
    // Pendant l'envoi du statut : un commentaire, dont la relecture du détail RÉUSSIT (révision 0) et s'affiche.
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Nouveau commentaire' }), { target: { value: 'Lu avant le 409.' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter' }))
    expect(await within(dialog).findByText('Commentaires de l’équipe CME (1)')).toBeInTheDocument()
    // Puis le 409 ; toutes les relectures suivantes échouent.
    conflict = true
    answer(json(409, { message: 'Le suivi a changé.' }))
    expect(await within(dialog).findByText(/son état actuel n’a pas pu être relu/)).toBeInTheDocument()
    expect(within(dialog).queryByText(/l’état actuel est affiché/)).not.toBeInTheDocument()
    expect(save).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(save)
    expect(api.count('PATCH /follow-ups/1/status')).toBe(1)
  })

  it('« Annuler » rend le choix enregistré et garde le focus dans la fenêtre (contre-revue 3, constat 2)', async () => {
    mockApi({
      'GET /follow-ups': () => json(200, list()),
      'GET /follow-ups/1': () => json(200, { data: detail() }),
    })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'Abandonné' }))
    const cancel = within(dialog).getByRole('button', { name: 'Annuler' })
    cancel.focus()
    fireEvent.click(cancel)
    const current = within(dialog).getByRole('radio', { name: 'En cours' })
    expect(current).toHaveAttribute('aria-checked', 'true')
    expect(within(dialog).queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument()
    expect(document.activeElement).toBe(current)
  })

  it('après le 409, UNE seule relecture du détail : sa réussite compte même si une lecture suivante échouerait (contre-revue 2, constat 2)', async () => {
    let conflict = false
    let afterConflict = 0
    const api = mockApi({
      'GET /follow-ups': () => json(200, list()),
      'GET /follow-ups/1': () => {
        if (!conflict) return json(200, { data: detail() })
        afterConflict += 1
        return afterConflict === 1 ? json(200, { data: detail({ status: { value: 'abandonne', label: 'Abandonné' }, revision: 1 }) }) : json(500, { message: 'Panne fictive.' })
      },
      'PATCH /follow-ups/1/status': (_c, n) => {
        if (n === 1) {
          conflict = true
          return json(409, { message: 'Le suivi a changé.' })
        }
        return json(200, { data: detail({ revision: 2 }) })
      },
    })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'Abandonné' }))
    const listBefore = api.count('GET /follow-ups')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer le statut' }))
    expect(await within(dialog).findByText(/l’état actuel est affiché/)).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 50))
    expect(afterConflict).toBe(1)
    // La liste (compteurs, bandeau) est relue elle aussi après le 409 (contre-revue 3, constat 3).
    expect(api.count('GET /follow-ups')).toBeGreaterThan(listBefore)
    fireEvent.click(within(dialog).getByRole('radio', { name: 'En cours' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer le statut' }))
    await waitFor(() => expect(api.count('PATCH /follow-ups/1/status')).toBe(2))
    expect(api.last('PATCH /follow-ups/1/status')?.body).toEqual({ status: 'en_cours', opportunity_type_id: null, expected_revision: 1, expected_status: 'abandonne' })
  })

  it('choix en cours et suivi modifié par quelqu’un d’autre : choix gardé, changement annoncé, envoi après accord (contre-revue, constat 2)', async () => {
    let remote = false
    const api = mockApi({
      'GET /follow-ups': () => json(200, list()),
      'GET /follow-ups/1': () => json(200, { data: remote ? detail({ status: { value: 'concluant', label: 'Concluant' }, opportunity_type: { id: 2, label: 'CDD fictif', active: true }, revision: 2 }) : detail() }),
      'POST /follow-ups/1/comments': () => json(201, { data: comment(6) }),
      'PATCH /follow-ups/1/status': () => json(200, { data: detail({ status: { value: 'abandonne', label: 'Abandonné' }, revision: 3 }) }),
    })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'Abandonné' }))
    // Une collègue enregistre « Concluant (CDD) » ; la relecture vient de l'ajout d'un commentaire.
    remote = true
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Nouveau commentaire' }), { target: { value: 'Relance.' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter' }))
    expect(await within(dialog).findByText(/modifié par quelqu’un d’autre : il est maintenant « Concluant \(CDD fictif\) »/)).toBeInTheDocument()
    expect(within(dialog).getByRole('radio', { name: 'Abandonné' })).toHaveAttribute('aria-checked', 'true')
    const save = within(dialog).getByRole('button', { name: 'Enregistrer le statut' })
    expect(save).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(save)
    expect(api.count('PATCH /follow-ups/1/status')).toBe(0)

    const keep = within(dialog).getByRole('button', { name: 'Garder mon choix' })
    keep.focus()
    fireEvent.click(keep)
    // Le bouton disparaît : le focus va sur l'enregistrement, dans la fenêtre (contre-revue 2, constat 3).
    expect(save).toHaveFocus()
    fireEvent.click(save)
    await waitFor(() => expect(api.count('PATCH /follow-ups/1/status')).toBe(1))
    // L'envoi porte l'état que l'utilisateur vient de voir : révision 2, « Concluant ».
    expect(api.last('PATCH /follow-ups/1/status')?.body).toEqual({ status: 'abandonne', opportunity_type_id: null, expected_revision: 2, expected_status: 'concluant' })
  })

  it('« Voir le nouvel état » abandonne le choix en cours', async () => {
    let remote = false
    mockApi({
      'GET /follow-ups': () => json(200, list()),
      'GET /follow-ups/1': () => json(200, { data: remote ? detail({ status: { value: 'concluant', label: 'Concluant' }, opportunity_type: { id: 2, label: 'CDD fictif', active: true }, revision: 2 }) : detail() }),
      'POST /follow-ups/1/comments': () => json(201, { data: comment(6) }),
    })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'Abandonné' }))
    remote = true
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Nouveau commentaire' }), { target: { value: 'Relance.' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter' }))
    const see = await within(dialog).findByRole('button', { name: 'Voir le nouvel état' })
    see.focus()
    fireEvent.click(see)
    expect(within(dialog).getByRole('radio', { name: 'Concluant' })).toHaveFocus()
    expect(within(dialog).getByRole('radio', { name: 'Concluant' })).toHaveAttribute('aria-checked', 'true')
    expect(within(dialog).getByRole('combobox', { name: /Type final/ })).toHaveValue('2')
    expect(within(dialog).queryByText(/modifié par quelqu’un d’autre/)).not.toBeInTheDocument()
  })

  it('export indisponible pendant une relecture, après son échec et après un changement de filtre (revue du code, constat 7)', async () => {
    const pending: ((r: Response) => void)[] = []
    mockApi({
      'GET /follow-ups': (_c, n) => (n === 1 ? json(200, list()) : new Promise<Response>((resolve) => pending.push(resolve))),
      'GET /follow-ups/export': () => json(409, { message: 'L’événement courant a changé depuis l’affichage : actualisez la page avant d’exporter.' }),
    })
    renderAt('/suivi-passages')
    await screen.findByLabelText('Compteurs')
    const button = () => screen.getByRole('button', { name: 'Exporter' })
    await waitFor(() => expect(button()).not.toHaveAttribute('aria-disabled'))
    // Refus 409 : la MÊME sélection est relue ; pas d'export tant que la relecture n'a pas réussi.
    fireEvent.click(button())
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV/ }))
    await waitFor(() => expect(button()).toHaveAttribute('aria-disabled', 'true'))
    expect(screen.getByText('Mise à jour de la liste…')).toBeInTheDocument()
    pending.shift()?.(json(500, { message: 'Panne fictive.' }))
    expect(await screen.findByText('Liste non actualisée : réessayez.')).toBeInTheDocument()
    expect(button()).toHaveAttribute('aria-disabled', 'true')
    // Nouveau filtre, réponse pas encore arrivée : toujours indisponible.
    fireEvent.click(screen.getByRole('button', { name: /Statut de suivi/ }))
    fireEvent.click(await within(screen.getByRole('group', { name: /Statut de suivi/ })).findByRole('checkbox', { name: 'Concluant' }))
    await waitFor(() => expect(screen.getByText('Mise à jour de la liste…')).toBeInTheDocument())
    expect(button()).toHaveAttribute('aria-disabled', 'true')
    pending.shift()?.(json(200, list()))
    await waitFor(() => expect(button()).not.toHaveAttribute('aria-disabled'))
  })

  it('409 : message, relecture de l’état courant sans rejouer, puis nouvel essai avec la NOUVELLE révision', async () => {
    let changed = false
    const api = mockApi({
      'GET /follow-ups': () => json(200, list()),
      // Entre-temps, une collègue a passé le suivi à « Abandonné » (révision 3).
      'GET /follow-ups/1': () => json(200, { data: changed ? detail({ status: { value: 'abandonne', label: 'Abandonné' }, revision: 3 }) : detail() }),
      'PATCH /follow-ups/1/status': (_c, n) => {
        if (n === 1) {
          changed = true
          return json(409, { message: 'Le suivi a changé.', code: 'follow_up_changed' })
        }
        return json(200, { data: detail({ status: { value: 'en_cours', label: 'En cours' }, revision: 4 }) })
      },
    })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'Abandonné' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer le statut' }))
    // Le formulaire est recréé à la relecture : élément recherché à chaque essai.
    await waitFor(() => expect(within(dialog).getByText(/Ce suivi a été modifié entre-temps/)).toBeInTheDocument())
    // État relu affiché ; l'écriture n'est pas rejouée.
    await waitFor(() => expect(within(dialog).getByRole('radio', { name: 'Abandonné' })).toHaveAttribute('aria-checked', 'true'))
    expect(api.count('PATCH /follow-ups/1/status')).toBe(1)

    fireEvent.click(within(dialog).getByRole('radio', { name: 'En cours' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer le statut' }))
    await waitFor(() => expect(api.count('PATCH /follow-ups/1/status')).toBe(2))
    expect(api.last('PATCH /follow-ups/1/status')?.body).toEqual({ status: 'en_cours', opportunity_type_id: null, expected_revision: 3, expected_status: 'abandonne' })
  })

  it('commentaires : ajout (texte nettoyé), compteur, correction, suppression confirmée, commentaire disparu (404)', async () => {
    const api = mockApi({
      'GET /follow-ups': () => json(200, list()),
      'GET /follow-ups/1': () => json(200, { data: detail() }),
      'POST /follow-ups/1/comments': () => json(201, { data: comment(6) }),
      'PATCH /follow-ups/1/comments/5': (_c, n) => (n === 1 ? json(404, { message: 'Commentaire introuvable.' }) : json(200, { data: comment(5, { body: 'Corrigé.' }) })),
      'DELETE /follow-ups/1/comments/5': (_c, n) => (n === 1 ? json(500, { message: 'Panne fictive.' }) : json(204)),
    })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    const box = await within(dialog).findByRole('textbox', { name: 'Nouveau commentaire' })
    expect(within(dialog).getByRole('button', { name: 'Ajouter' })).toHaveAttribute('aria-disabled', 'true')
    box.focus()
    fireEvent.change(box, { target: { value: '  Relance par téléphone.  ' } })
    expect(within(dialog).getByText('26 / 2 000')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => expect(api.last('POST /follow-ups/1/comments')?.body).toEqual({ body: 'Relance par téléphone.' }))
    await waitFor(() => expect(box).toHaveValue(''))
    await waitFor(() => expect(api.count('GET /follow-ups/1')).toBeGreaterThan(1))
    // Chaque transition garde le focus dans la fenêtre (contre-revue 4, constat 1).
    expect(box).toHaveFocus()

    // Seul le commentaire modifiable porte « Corriger · Supprimer ».
    expect(within(dialog).getAllByRole('button', { name: 'Corriger' })).toHaveLength(1)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Corriger' }))
    const field = within(dialog).getByRole('textbox', { name: 'Corriger le commentaire' })
    expect(field).toHaveFocus()
    fireEvent.change(field, { target: { value: 'Corrigé.' } })
    const saveComment = within(dialog).getByRole('button', { name: 'Enregistrer' })
    saveComment.focus()
    fireEvent.click(saveComment)
    expect(await within(dialog).findByText('Ce commentaire n’existe plus : il a été supprimé entre-temps.')).toBeInTheDocument()
    expect(field).toHaveFocus()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }))
    expect(within(dialog).getByRole('button', { name: 'Corriger' })).toHaveFocus()
    // Correction RÉUSSIE : le focus revient à « Corriger » (contre-revue 5, constat 3).
    fireEvent.click(within(dialog).getByRole('button', { name: 'Corriger' }))
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Corriger le commentaire' }), { target: { value: 'Corrigé.' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(api.count('PATCH /follow-ups/1/comments/5')).toBe(2))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Corriger' })).toHaveFocus())

    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }))
    let confirm = within(dialog).getByRole('group', { name: 'Confirmer la suppression' })
    expect(within(confirm).getByRole('button', { name: 'Annuler' })).toHaveFocus()
    fireEvent.click(within(confirm).getByRole('button', { name: 'Annuler' }))
    expect(within(dialog).getByRole('button', { name: 'Supprimer' })).toHaveFocus()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }))
    confirm = within(dialog).getByRole('group', { name: 'Confirmer la suppression' })
    expect(api.count('DELETE /follow-ups/1/comments/5')).toBe(0)
    // Suppression REFUSÉE : la confirmation reste ouverte, focus sur son « Annuler » (contre-revue 5, constat 3).
    const confirmDelete = within(confirm).getByRole('button', { name: 'Supprimer' })
    confirmDelete.focus()
    fireEvent.click(confirmDelete)
    expect(await within(dialog).findByText(/Panne fictive/)).toBeInTheDocument()
    expect(within(confirm).getByRole('button', { name: 'Annuler' })).toHaveFocus()
    fireEvent.click(within(confirm).getByRole('button', { name: 'Supprimer' }))
    await waitFor(() => expect(api.count('DELETE /follow-ups/1/comments/5')).toBe(2))
    await waitFor(() => expect(box).toHaveFocus())
  })

  it('envoi lent d’un commentaire : le bouton garde le focus, et la réponse ne déplace pas un utilisateur passé ailleurs (contre-revue 5, constat 2)', async () => {
    const answers: ((r: Response) => void)[] = []
    const api = mockApi({
      'GET /follow-ups': () => json(200, list()),
      'GET /follow-ups/1': () => json(200, { data: detail() }),
      'POST /follow-ups/1/comments': () => new Promise<Response>((resolve) => {
        answers.push(resolve)
      }),
      'PATCH /follow-ups/1/comments/5': () => new Promise<Response>((resolve) => {
        answers.push(resolve)
      }),
      'DELETE /follow-ups/1/comments/5': () => new Promise<Response>((resolve) => {
        answers.push(resolve)
      }),
    })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    const box = await within(dialog).findByRole('textbox', { name: 'Nouveau commentaire' })
    const addButton = within(dialog).getByRole('button', { name: 'Ajouter' })
    // Texte composé d'espaces : rien n'est envoyé (contre-revue 6).
    fireEvent.change(box, { target: { value: '   ' } })
    fireEvent.click(addButton)
    expect(api.count('POST /follow-ups/1/comments')).toBe(0)
    fireEvent.change(box, { target: { value: 'Envoi lent.' } })
    addButton.focus()
    fireEvent.click(addButton)
    await waitFor(() => expect(box).toHaveAttribute('readonly'))
    // Pendant l'envoi : le bouton reste focalisable (jamais `disabled`), un second clic n'envoie rien.
    await waitFor(() => expect(addButton).toHaveAttribute('aria-disabled', 'true'))
    expect(addButton).not.toBeDisabled()
    expect(addButton).toHaveFocus()
    fireEvent.click(addButton)
    expect(api.count('POST /follow-ups/1/comments')).toBe(1)
    // L'utilisateur passe à « Corriger » avant la réponse : il y reste.
    const edit = within(dialog).getByRole('button', { name: 'Corriger' })
    edit.focus()
    answers[0](json(201, { data: comment(6) }))
    await waitFor(() => expect(box).toHaveValue(''))
    expect(edit).toHaveFocus()

    // Deuxième envoi, l'utilisateur reste sur « Ajouter » : le focus va au champ.
    fireEvent.change(box, { target: { value: 'Second envoi.' } })
    addButton.focus()
    fireEvent.click(addButton)
    await waitFor(() => expect(answers).toHaveLength(2))
    answers[1](json(201, { data: comment(7) }))
    await waitFor(() => expect(box).toHaveFocus())

    // Correction lente : l'utilisateur passe au champ du nouveau commentaire avant la réponse ; il y reste.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Corriger' }))
    const field = within(dialog).getByRole('textbox', { name: 'Corriger le commentaire' })
    const saveComment = within(dialog).getByRole('button', { name: 'Enregistrer' })
    fireEvent.change(field, { target: { value: '   ' } })
    fireEvent.click(saveComment)
    expect(api.count('PATCH /follow-ups/1/comments/5')).toBe(0)
    fireEvent.change(field, { target: { value: 'Corrigé lentement.' } })
    fireEvent.click(saveComment)
    await waitFor(() => expect(answers).toHaveLength(3))
    expect(saveComment).not.toBeDisabled()
    expect(field).toHaveAttribute('readonly')
    fireEvent.click(saveComment)
    expect(api.count('PATCH /follow-ups/1/comments/5')).toBe(1)
    box.focus()
    answers[2](json(200, { data: comment(5) }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Corriger' })).toBeInTheDocument())
    expect(box).toHaveFocus()

    // Suppression lente : second clic sans effet ; l'utilisateur passe à « Fermer » avant la réponse ; il y reste.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' }))
    const confirm = within(dialog).getByRole('group', { name: 'Confirmer la suppression' })
    const confirmDelete = within(confirm).getByRole('button', { name: 'Supprimer' })
    fireEvent.click(confirmDelete)
    await waitFor(() => expect(answers).toHaveLength(4))
    expect(confirmDelete).not.toBeDisabled()
    fireEvent.click(confirmDelete)
    expect(api.count('DELETE /follow-ups/1/comments/5')).toBe(1)
    const close = within(dialog).getByRole('button', { name: 'Fermer' })
    close.focus()
    answers[3](json(204))
    await waitFor(() => expect(within(dialog).queryByRole('group', { name: 'Confirmer la suppression' })).not.toBeInTheDocument())
    expect(close).toHaveFocus()
  })

  it('fenêtre ouverte par lien direct : « Fermer » met le focus sur le titre de la page (contre-revue 4, constat 3)', async () => {
    mockApi({ 'GET /follow-ups': () => json(200, list()), 'GET /follow-ups/1': () => json(200, { data: detail() }) })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByRole('radio', { name: 'En cours' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fermer' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('heading', { name: 'Suivi des passages' })).toHaveFocus()
  })

  it('Direction : lecture seule (ni statut modifiable, ni saisie, ni correction), export disponible', async () => {
    mockApi({
      'GET /follow-ups': () => json(200, list()),
      'GET /follow-ups/1': () => json(200, { data: detail({ comments: [comment(5, { mine: false, can_edit: false })] }) }),
    }, user('direction', READER))
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Relance fictive.')).toBeInTheDocument()
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: /Corriger|Supprimer|Ajouter|Enregistrer/ })).not.toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Exporter' })).toBeInTheDocument()
  })

  it('export : filtres et événement courant affiché transmis ; refus 409 → liste relue', async () => {
    const api = mockApi({
      'GET /follow-ups': () => json(200, list()),
      'GET /follow-ups/export': () => json(409, { message: 'L’événement courant a changé depuis l’affichage : actualisez la page avant d’exporter.', code: 'current_event_changed' }),
    })
    renderAt('/suivi-passages?statuses=en_cours')
    await screen.findByLabelText('Compteurs')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))
    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV/ }))
    expect(await screen.findByText(/L’événement courant a changé depuis l’affichage/)).toBeInTheDocument()
    expect(api.last('GET /follow-ups/export')?.url).toBe('/api/v1/follow-ups/export?statuses[]=en_cours&format=csv&current_event_id=1')
    await waitFor(() => expect(api.count('GET /follow-ups')).toBe(2))
  })

  it('passage sorti des filtres après une écriture : la fenêtre reste ouverte et le signale', async () => {
    let saved = false
    mockApi({
      'GET /follow-ups': () => json(200, saved ? list({ data: [row(2)], total: 1 }) : list()),
      'GET /follow-ups/1': () => json(200, { data: saved ? detail({ status: { value: 'abandonne', label: 'Abandonné' }, revision: 1 }) : detail() }),
      'PATCH /follow-ups/1/status': () => {
        saved = true
        return json(200, { data: detail({ status: { value: 'abandonne', label: 'Abandonné' }, revision: 1 }) })
      },
    })
    renderAt('/suivi-passages?statuses=en_cours&passage=1')
    const dialog = await screen.findByRole('dialog')
    await screen.findByLabelText('Compteurs')
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'Abandonné' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer le statut' }))
    expect(await within(dialog).findByText(/Ce passage n’apparaît plus sur cette page de la liste/)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('actualisation automatique du suivi (T-62)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })
  const tick = () => act(async () => {
    await vi.advanceTimersByTimeAsync(60_000)
  })

  it('la liste est relue à 60 s ; la fiche ouverte, jamais (« Lu à ») ; aucune relecture pendant une saisie', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const api = mockApi({ 'GET /follow-ups': () => json(200, list()), 'GET /follow-ups/1': () => json(200, { data: detail() }) })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText(/Lu à \d\d:\d\d/)).toBeInTheDocument()
    expect(screen.getAllByText(/Mis à jour à \d\d:\d\d/).length).toBeGreaterThan(0)
    expect(api.count('GET /follow-ups')).toBe(1)

    await tick()
    await waitFor(() => expect(api.count('GET /follow-ups')).toBe(2))
    expect(api.count('GET /follow-ups/1')).toBe(1)

    // Nouveau commentaire en cours de rédaction, champ quitté : toujours une saisie.
    const box = within(dialog).getByRole('textbox', { name: 'Nouveau commentaire' })
    fireEvent.change(box, { target: { value: 'Brouillon fictif' } })
    await tick()
    await tick()
    expect(api.count('GET /follow-ups')).toBe(2)
    fireEvent.change(box, { target: { value: '' } })
    await waitFor(() => expect(api.count('GET /follow-ups')).toBe(3))

    // « Corriger » ouvert sans aucune frappe : saisie déclarée dès l'ouverture.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Corriger' }))
    act(() => (document.activeElement as HTMLElement | null)?.blur())
    await tick()
    expect(api.count('GET /follow-ups')).toBe(3)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(api.count('GET /follow-ups')).toBe(4))
    expect(api.count('GET /follow-ups/1')).toBe(1)
  })

  it('statut modifié non enregistré : pas de relecture ; liste en panne : bandeau, liste gardée, nouvel essai', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const api = mockApi({
      'GET /follow-ups': (_c, n) => (n === 3 ? json(503, { message: 'Indisponible.' }) : json(200, list())),
      'GET /follow-ups/1': () => json(200, { data: detail() }),
    })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'Abandonné' }))
    await tick()
    expect(api.count('GET /follow-ups')).toBe(1)
    fireEvent.click(within(dialog).getByRole('radio', { name: 'En cours' }))
    await waitFor(() => expect(api.count('GET /follow-ups')).toBe(2))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fermer' }))
    await tick()
    expect(await screen.findByText(/Nouvel essai automatique à la prochaine actualisation/)).toBeInTheDocument()
    expect(screen.getAllByText(/Prénom1|Fictif/).length).toBeGreaterThan(0)
    await tick()
    await waitFor(() => expect(screen.queryByText(/Nouvel essai automatique/)).toBeNull())
    expect(api.count('GET /follow-ups')).toBe(4)
  })

  it('enregistrement d’une session précédente : à son retour, ni message ni relecture (revue du code, constat 2)', async () => {
    const save = deferred()
    const api = mockApi({ 'GET /follow-ups': () => json(200, list()), 'GET /follow-ups/1': () => json(200, { data: detail() }), 'PATCH /follow-ups/1/status': () => save.promise })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('radio', { name: 'Abandonné' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer le statut' }))
    await waitFor(() => expect(api.count('PATCH /follow-ups/1/status')).toBe(1))
    const before = { list: api.count('GET /follow-ups'), detail: api.count('GET /follow-ups/1') }
    nextSessionEpoch()
    await act(async () => save.resolve(json(200, { data: detail({ status: { value: 'abandonne', label: 'Abandonné' }, revision: 1 }) })))
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(api.count('GET /follow-ups')).toBe(before.list)
    expect(api.count('GET /follow-ups/1')).toBe(before.detail)
    expect(screen.queryByText('Statut enregistré.')).toBeNull()
    expect(screen.queryByText(/n’a pas pu être enregistré/)).toBeNull()
  })

  it('retour du réseau pendant la saisie d’un commentaire : la fiche n’est pas relue, le brouillon reste (constat 3)', async () => {
    const api = mockApi({ 'GET /follow-ups': () => json(200, list()), 'GET /follow-ups/1': (_c, n) => (n === 1 ? json(200, { data: detail() }) : json(404, { message: 'Introuvable.' })) })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    const box = await within(dialog).findByRole('textbox', { name: 'Nouveau commentaire' })
    fireEvent.change(box, { target: { value: 'Brouillon fictif' } })
    act(() => onlineManager.setOnline(false))
    act(() => onlineManager.setOnline(true))
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(api.count('GET /follow-ups/1')).toBe(1)
    expect(api.count('GET /follow-ups')).toBe(1)
    expect(within(dialog).getByRole('textbox', { name: 'Nouveau commentaire' })).toHaveValue('Brouillon fictif')
  })

  it('hors ligne à l’échéance puis saisie commencée : au retour du réseau, la liste n’est pas relue (constat 5)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const api = mockApi({ 'GET /follow-ups': () => json(200, list()), 'GET /follow-ups/1': () => json(200, { data: detail() }) })
    renderAt('/suivi-passages?passage=1')
    const dialog = await screen.findByRole('dialog')
    const box = await within(dialog).findByRole('textbox', { name: 'Nouveau commentaire' })
    act(() => onlineManager.setOnline(false))
    try {
      await tick()
      await waitFor(() => expect(api.count('GET /follow-ups')).toBe(2))
      fireEvent.change(box, { target: { value: 'Brouillon fictif' } })
      act(() => onlineManager.setOnline(true))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100)
      })
      expect(api.count('GET /follow-ups')).toBe(2)
      expect(api.count('GET /follow-ups/1')).toBe(1)
    } finally {
      act(() => onlineManager.setOnline(true))
    }
  })

  it('configuration réelle (nouvelles tentatives actives par défaut) : une fiche en panne n’est pas relue d’elle-même', async () => {
    const api = mockApi({ 'GET /follow-ups': () => json(200, list()), 'GET /follow-ups/1': () => json(503, { message: 'Indisponible.' }) })
    // Même configuration que `App.tsx` : seule la relecture au retour de la fenêtre est désactivée.
    const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } })
    const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: ['/suivi-passages?passage=1'] })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
    await waitFor(() => expect(api.count('GET /follow-ups/1')).toBe(1))
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1500))
    })
    expect(api.count('GET /follow-ups/1')).toBe(1)
    expect(api.count('GET /follow-ups')).toBe(1)
  })
})

describe('régularisation (T-43)', () => {
  const admin = (permissions = [...MANAGER, 'passages.create', 'evaluations.update']) => user('administrateur', permissions)
  const routes = (d: Partial<FollowUpDetailResponse> = {}) => ({ 'GET /follow-ups': () => json(200, list()), 'GET /follow-ups/1': () => json(200, { data: detail(d) }) })

  it('administrateur : « Ajouter un passage » et « Corriger ce passage » gardent l’adresse du suivi', async () => {
    mockApi(routes(), admin())
    renderAt('/suivi-passages?passage=1')
    expect(await screen.findByRole('link', { name: 'Corriger ce passage' })).toHaveAttribute('href', '/suivi-passages/1/corriger')
    expect(document.querySelector('a[href="/suivi-passages/nouveau"]')).toHaveTextContent('Ajouter un passage')
  })

  it.each([['cme', user('cme', [...MANAGER, 'passages.create'])], ['direction', user('direction', READER)], ['administrateur sans permission', admin(MANAGER)]])('%s : aucun des deux boutons', async (_n, me) => {
    mockApi(routes(), me)
    renderAt('/suivi-passages?passage=1')
    expect(await screen.findByText(/Évaluation de l’entreprise/)).toBeInTheDocument()
    expect(document.querySelector('a[href="/suivi-passages/nouveau"]')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Corriger ce passage' })).not.toBeInTheDocument()
  })

  it.each([
    ['passages.create', true, false],
    ['evaluations.update', false, true],
  ])('administrateur avec « %s » seul : chaque lien suit sa permission', async (permission, add, correct) => {
    mockApi(routes(), admin([...MANAGER, permission]))
    renderAt('/suivi-passages?passage=1')
    expect(await screen.findByText(/Évaluation de l’entreprise/)).toBeInTheDocument()
    expect(document.querySelector('a[href="/suivi-passages/nouveau"]') !== null).toBe(add)
    expect(screen.queryByRole('link', { name: 'Corriger ce passage' }) !== null).toBe(correct)
  })

  it('annulé par l’administration, mention et heure inconnue ; plus de correction possible', async () => {
    mockApi(routes({ cancelled: true, cancelled_by_admin: true, admin_mention: 'created', start_time_known: false }), admin())
    renderAt('/suivi-passages?passage=1')
    expect(await screen.findByText('Passage annulé par l’administration.')).toBeInTheDocument()
    expect(screen.getByText('Créé par l’administration')).toBeInTheDocument()
    expect(screen.getByText(/heure non renseignée/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Corriger ce passage' })).not.toBeInTheDocument()
  })
})
