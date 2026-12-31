import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser } from '../auth/types'
import { nextSessionEpoch } from '../lib/api'
import { formatMoment, matchesName, percentOf, rowsOf, withAgreement, type Agreement, type Agreements } from './api'

/** Écran « Conventions » : une case par entreprise (T-66, T-69 ; DECISIONS 21/12 et 30/12). Données fictives uniquement. */
const user = (role: CurrentUser['role'], permissions = ['conventions.manage']): CurrentUser => ({
  id: 1, first_name: 'Compte', last_name: 'Fictif', email: 'compte@example.test', username: null, role, role_label: role, permissions, home: role === 'entreprise' ? '/entreprise' : '/pilotage',
})

const NAMES = ['', 'Acmé Fictive', 'Nova Démo', 'Orion Fictif', 'Vega Démo']
const company = (id: number) => ({ id, name: NAMES[id] ?? `Société ${id}`, has_logo: false })
const agreement = (id: number, companyId: number, extra: Partial<Agreement> = {}): Agreement => ({
  id, company: company(companyId), created_by: 'Cme Fictive', created_at: '2026-12-25T11:20:00+00:00', ...extra,
})
const event = { id: 1, name: 'JobDating 2026/2027', date: '2026-12-25', editable: true }
const eventB = { id: 2, name: 'JobDating 2027/2028', date: '2027-12-20', editable: true }
const overview = (extra: Partial<Agreements> = {}): Agreements => ({
  event, today: '2026-12-25', companies: [1, 2, 3, 4].map(company), data: [agreement(11, 1)], ...extra,
})

const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const conflict = (code: string, message: string) => json(409, { code, message })

type Call = { key: string; body: unknown }
type Handler = (call: Call, n: number) => Response | Promise<Response>

function mockApi(routes: Record<string, Handler>, me: CurrentUser = user('cme')) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    // Comme un vrai navigateur : rien ne part avec un signal déjà annulé.
    if (init?.signal?.aborted) throw new DOMException('Annulé', 'AbortError')
    const url = String(input)
    if (url.startsWith('/sanctum')) return json(204)
    if (url === '/api/v1/me') return json(200, { data: me })
    const call = { key: `${init?.method ?? 'GET'} ${url.replace('/api/v1', '')}`, body: init?.body ? JSON.parse(String(init.body)) : undefined }
    calls.push(call)
    const handler = routes[call.key]
    if (!handler) throw new Error(`Appel inattendu : ${call.key}`)
    return handler(call, calls.filter((c) => c.key === call.key).length)
  }))
  const of = (key: string) => calls.filter((c) => c.key === key)
  return { count: (key: string) => of(key).length, bodies: (key: string) => of(key).map((c) => c.body) }
}

function open(entry = '/conventions') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
  const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: [entry] })
  render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>)
  return router
}
const box = (id: number) => screen.getByRole<HTMLInputElement>('checkbox', { name: `Convention signée : ${NAMES[id]}` })
const line = (id: number) => box(id).closest('li') as HTMLElement
const ready = () => screen.findByRole('checkbox', { name: 'Convention signée : Acmé Fictive' })
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const type = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } })
/** Réponse retenue jusqu'à `answer`. */
const held = () => {
  let answer: (r: Response) => void = () => undefined
  const promise = new Promise<Response>((r) => { answer = r })
  return { promise, answer: (r: Response) => act(async () => answer(r)) }
}
/** Serveur simulé qui garde l'état : la relecture rend ce qui a été écrit. */
function server(initial = overview()) {
  let state = initial
  let id = 20
  return {
    set: (next: Agreements) => { state = next },
    read: () => json(200, state),
    sign: (call: Call) => {
      const created = agreement(++id, (call.body as { company_id: number }).company_id)
      state = { ...state, data: [...state.data, created] }
      return json(201, { data: created })
    },
    unsign: (gone: number) => {
      state = { ...state, data: state.data.filter((a) => a.id !== gone) }
      return json(204)
    },
  }
}

beforeEach(() => {
  document.cookie = 'JOBDATING-XSRF=fictif'
})
afterEach(() => {
  cleanup()
  onlineManager.setOnline(true)
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('calculs des conventions', () => {
  it('lignes, avancement, recherche sans accent et moment', () => {
    const rows = rowsOf(overview({ companies: [company(4), company(2)], data: [agreement(11, 3), agreement(12, 4)] }))
    // Entreprise retirée depuis : gardée à sa place, signalée.
    expect(rows.map((r) => [r.company.name, r.agreement?.id ?? null, r.withdrawn])).toEqual([['Nova Démo', null, false], ['Orion Fictif', 11, true], ['Vega Démo', 12, false]])
    expect([percentOf(2, 3), percentOf(299, 300), percentOf(3, 3), percentOf(0, 0)]).toEqual([67, 99, 100, 0])
    expect(rowsOf(overview({ companies: [{ ...company(2), name: 'Zeta' }, { ...company(1), name: 'Étoile' }, { ...company(3), name: 'Fanal' }], data: [] })).map((r) => r.company.name)).toEqual(['Étoile', 'Fanal', 'Zeta'])
    expect(matchesName('Acmé Fictive', ' acme ')).toBe(true)
    expect(formatMoment('2026-12-25T11:20:00+00:00', '2026-12-25')).toBe('à 11:20')
    expect(formatMoment('2026-12-24T09:15:00+00:00', '2026-12-25')).toBe('le 24/12/2026 à 09:15')
  })

  it('une réponse tardive ne remplace pas une convention plus récente', () => {
    expect(withAgreement(overview(), agreement(12, 2)).data.map((a) => a.id)).toEqual([11, 12])
    expect(withAgreement(overview(), agreement(9, 1)).data.map((a) => a.id)).toEqual([11])
    expect(withAgreement(overview(), agreement(15, 1)).data.map((a) => a.id)).toEqual([15])
  })
})

describe('écran « Conventions »', () => {
  it('menu et cases pour les trois rôles ; jamais pour l’entreprise', async () => {
    for (const role of ['administrateur', 'cme', 'direction'] as const) {
      mockApi({ 'GET /conventions': () => json(200, overview()) }, user(role))
      open()
      expect(await screen.findByRole('link', { name: 'Conventions' })).toBeInTheDocument()
      expect(await ready()).toBeEnabled()
      cleanup()
    }
    const api = mockApi({}, user('entreprise', []))
    const router = open()
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/conventions'))
    expect(api.count('GET /conventions')).toBe(0)
  })

  it('toutes les entreprises, cochées ou non, avec l’auteur ; plus de date ni de remarque à saisir', async () => {
    mockApi({ 'GET /conventions': () => json(200, overview()) })
    open()
    await ready()
    expect(screen.getAllByRole('checkbox').map((b) => (b as HTMLInputElement).checked)).toEqual([true, false, false, false])
    expect(box(1)).toHaveAccessibleDescription('Cochée par Cme Fictive, à 11:20')
    expect(screen.getByText('1 signée sur 4 entreprises')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Conventions signées' })).toHaveAttribute('aria-valuenow', '25')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Date|Remarque/)).not.toBeInTheDocument()
  })

  it('cocher : enregistré tout de suite, total à jour, liste relue', async () => {
    const back = server()
    const write = held()
    const api = mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': async (call) => { await write.promise; return back.sign(call) } })
    open()
    await ready()
    fireEvent.click(box(2))
    expect(box(2)).toBeChecked()
    expect(box(2)).toBeEnabled()
    expect(line(2)).toHaveTextContent('Enregistrement…')
    // Double clic pendant l'attente : un seul envoi, la case ne change pas.
    fireEvent.click(box(2))
    expect(box(2)).toBeChecked()
    await write.answer(json(200))
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par Cme Fictive, à 11:20'))
    expect(screen.getByText('2 signées sur 4 entreprises')).toBeInTheDocument()
    expect(screen.getByText('Convention de Nova Démo enregistrée.')).toBeInTheDocument()
    expect(api.bodies('POST /conventions')).toEqual([{ event_id: 1, company_id: 2 }])
    await waitFor(() => expect(api.count('GET /conventions')).toBe(2))
    expect(box(2)).toBeChecked()
  })

  it('deux clics dans le même instant : un seul envoi', async () => {
    const back = server()
    const api = mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': (call) => back.sign(call) })
    open()
    await ready()
    act(() => {
      box(2).click()
      box(2).click()
    })
    await screen.findByText('2 signées sur 4 entreprises')
    await waitFor(() => expect(api.count('GET /conventions')).toBe(2))
    expect(api.count('POST /conventions')).toBe(1)
  })

  it('plusieurs entreprises à la suite : envois l’un après l’autre, une seule relecture à la fin', async () => {
    const back = server()
    const first = held()
    const api = mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': async (call, n) => { if (n === 1) await first.promise; return back.sign(call) } })
    open()
    await ready()
    fireEvent.click(box(2))
    fireEvent.click(box(3))
    fireEvent.click(box(4))
    expect([box(2), box(3), box(4)].every((b) => b.checked)).toBe(true)
    await waitFor(() => expect(api.count('POST /conventions')).toBe(1))
    await first.answer(json(200))
    expect(await screen.findByText('4 signées sur 4 entreprises')).toBeInTheDocument()
    await waitFor(() => expect(api.count('GET /conventions')).toBe(2))
    expect(api.bodies('POST /conventions')).toEqual([2, 3, 4].map((company_id) => ({ event_id: 1, company_id })))
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
  })

  it('déjà cochée par quelqu’un d’autre : son nom, sans erreur', async () => {
    const other = agreement(18, 2, { created_by: 'Direction Fictive' })
    mockApi({ 'GET /conventions': (_c, n) => json(200, n === 1 ? overview() : overview({ data: [agreement(11, 1), other] })), 'POST /conventions': () => json(200, { data: other }) })
    open()
    await ready()
    fireEvent.click(box(2))
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par Direction Fictive'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('décocher : confirmation avec le nom, « Annuler » garde la case, puis suppression', async () => {
    const back = server()
    const api = mockApi({ 'GET /conventions': () => back.read(), 'DELETE /conventions/11': () => back.unsign(11) })
    open()
    ;(await ready()).focus()
    fireEvent.click(box(1))
    expect(box(1)).toBeChecked()
    const dialog = screen.getByRole('alertdialog', { name: 'Confirmer' })
    expect(dialog).toHaveTextContent('Décocher la convention de Acmé Fictive ?')
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus()
    click('Annuler')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(box(1)).toHaveFocus()
    expect(api.count('DELETE /conventions/11')).toBe(0)

    fireEvent.click(box(1))
    click('Décocher')
    expect(await screen.findByText('0 signée sur 4 entreprises')).toBeInTheDocument()
    expect(box(1)).not.toBeChecked()
    expect(screen.getByText('Convention de Acmé Fictive décochée.')).toBeInTheDocument()
    await waitFor(() => expect(box(1)).toHaveFocus())
  })

  it('déjà décochée par quelqu’un d’autre (404) : case vide, sans erreur ; recochée entre-temps : elle reste', async () => {
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'DELETE /conventions/11': () => { back.set(overview({ data: [agreement(30, 1, { created_by: 'Direction Fictive' })] })); return json(404, { message: 'Introuvable' }) } })
    open()
    await ready()
    fireEvent.click(box(1))
    click('Décocher')
    await waitFor(() => expect(line(1)).toHaveTextContent('Cochée par Direction Fictive'))
    expect(box(1)).toBeChecked()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('refus : la case revient à son état, le motif est sur la ligne et part au nouvel essai', async () => {
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': (call, n) => (n === 1 ? conflict('event_busy', 'Une autre opération est en cours. Réessayez.') : back.sign(call)) })
    open()
    await ready()
    fireEvent.click(box(2))
    expect(await within(line(2)).findByRole('alert')).toHaveTextContent('Nova Démo : Non enregistré. Une autre opération est en cours. Réessayez.')
    expect(box(2)).not.toBeChecked()
    fireEvent.click(box(2))
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('réponse perdue : la liste relue montre que la case est déjà enregistrée', async () => {
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': (call) => { back.sign(call); throw new TypeError('réseau') }, 'DELETE /conventions/11': () => { back.unsign(11); throw new TypeError('réseau') } })
    open()
    await ready()
    fireEvent.click(box(2))
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par'))
    fireEvent.click(box(1))
    click('Décocher')
    await waitFor(() => expect(box(1)).not.toBeChecked())
    await screen.findByText('Convention de Acmé Fictive décochée.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('coupure du réseau : rien n’est annoncé comme enregistré', async () => {
    mockApi({ 'GET /conventions': (_c, n) => { if (n > 1) throw new TypeError('réseau'); return json(200, overview()) }, 'POST /conventions': () => { throw new TypeError('réseau') } })
    open()
    await ready()
    fireEvent.click(box(2))
    expect(await within(line(2)).findByRole('alert')).toHaveTextContent(/Enregistrement non confirmé\. Connexion au serveur impossible.*La liste n’a pas pu être actualisée\./)
    expect(box(2)).not.toBeChecked()
    expect(screen.queryByText('Convention de Nova Démo enregistrée.')).not.toBeInTheDocument()
    expect(screen.getByText(/Actualisation impossible/)).toBeInTheDocument()
  })

  it('entreprise retirée pendant l’envoi, ou ligne cachée par la recherche : motif nommé au-dessus', async () => {
    const back = server()
    const write = held()
    mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': () => write.promise })
    open()
    await ready()
    fireEvent.click(box(2))
    back.set(overview({ companies: [1, 3, 4].map(company) }))
    await write.answer(json(422, { message: 'Refus', errors: { company_id: ['Cette entreprise ne participe pas à l’événement.'] } }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Nova Démo : Non enregistré. Cette entreprise ne participe pas à l’événement.')
    expect(screen.queryByRole('checkbox', { name: /Nova Démo/ })).not.toBeInTheDocument()
    click('Fermer le message de Nova Démo')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('entreprise retirée de l’événement : mention, et la ligne disparaît une fois décochée', async () => {
    const back = server(overview({ companies: [2, 3].map(company) }))
    mockApi({ 'GET /conventions': () => back.read(), 'DELETE /conventions/11': () => back.unsign(11) })
    open()
    await ready()
    expect(line(1)).toHaveTextContent('Retirée de l’événement')
    fireEvent.click(box(1))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('elle quittera la liste')
    click('Décocher')
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: /Acmé/ })).not.toBeInTheDocument())
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('événement changé pendant l’envoi : refus au nom de l’ancien, rien dans le nouveau', async () => {
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': () => { back.set(overview({ event: eventB, data: [] })); return conflict('event_not_current', 'L’événement courant a changé : actualisez la page.') } })
    open()
    await ready()
    fireEvent.click(box(2))
    expect(await screen.findByText(/JobDating 2027\/2028/)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('JobDating 2026/2027, Nova Démo : Non enregistré. L’événement courant a changé.')
    expect(box(2)).not.toBeChecked()
  })

  it('une réponse tardive n’entre jamais dans la liste d’un autre événement', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const read = held()
    const write = held()
    mockApi({ 'GET /conventions': (_c, n) => (n === 1 ? json(200, overview()) : n === 2 ? read.promise : json(500, { message: 'Erreur' })), 'POST /conventions': () => write.promise })
    open()
    await ready()
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) }) // relecture partie avant le clic
    fireEvent.click(box(2))
    await read.answer(json(200, overview({ event: eventB, data: [] })))
    expect(await screen.findByText(/JobDating 2027\/2028/)).toBeInTheDocument()
    await write.answer(json(201, { data: agreement(12, 2) }))
    await screen.findByText(/Actualisation impossible/)
    expect(screen.getByText('0 signée sur 4 entreprises')).toBeInTheDocument()
    expect(box(2)).not.toBeChecked()
  })

  it('une relecture partie avant l’enregistrement n’efface pas la case cochée', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const read = held()
    mockApi({ 'GET /conventions': (_c, n) => (n === 1 ? json(200, overview()) : n === 2 ? read.promise : json(500, { message: 'Erreur' })), 'POST /conventions': () => json(201, { data: agreement(12, 2) }) })
    open()
    await ready()
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    fireEvent.click(box(2))
    await screen.findByText('2 signées sur 4 entreprises')
    await read.answer(json(200, overview()))
    await screen.findByText(/Actualisation impossible/)
    expect(box(2)).toBeChecked()
  })

  it('ancienne relecture reçue entre deux envois : la première case reste cochée', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const read = held()
    const second = held()
    mockApi({ 'GET /conventions': (_c, n) => (n === 2 ? read.promise : json(200, overview())), 'POST /conventions': (_c, n) => (n === 1 ? json(201, { data: agreement(12, 2) }) : second.promise) })
    open()
    await ready()
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    fireEvent.click(box(2))
    fireEvent.click(box(3))
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par'))
    await read.answer(json(200, overview()))
    await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    expect(line(2)).toHaveTextContent('Cochée par')
    expect(line(3)).toHaveTextContent('Enregistrement…')
    await second.answer(json(201, { data: agreement(13, 3) }))
  })

  it('déjà décochée (404) alors que la relecture échoue : case vide, sans refus', async () => {
    mockApi({ 'GET /conventions': (_c, n) => (n === 1 ? json(200, overview()) : json(500, { message: 'Erreur' })), 'DELETE /conventions/11': () => json(404, { message: 'Introuvable' }) })
    open()
    await ready()
    fireEvent.click(box(1))
    click('Décocher')
    expect(await screen.findByText('Convention de Acmé Fictive décochée.')).toBeInTheDocument()
    expect(box(1)).not.toBeChecked()
    expect(screen.queryByText(/Non enregistré/)).not.toBeInTheDocument()
  })

  it('changement de compte : un clic encore en file ne part pas au nom du compte suivant', async () => {
    const first = held()
    const api = mockApi({ 'GET /conventions': () => json(200, overview()), 'POST /conventions': () => first.promise })
    open()
    await ready()
    fireEvent.click(box(2))
    fireEvent.click(box(3))
    await waitFor(() => expect(api.count('POST /conventions')).toBe(1))
    nextSessionEpoch()
    await first.answer(json(201, { data: agreement(12, 2) }))
    await waitFor(() => expect(line(3)).not.toHaveTextContent('Enregistrement…'))
    expect(api.count('POST /conventions')).toBe(1)
  })

  it('changement de compte entre deux enregistrements : la liste du compte suivant n’est ni relue ni mise en erreur', async () => {
    const second = held()
    const api = mockApi({ 'GET /conventions': () => json(200, overview()), 'POST /conventions': (_c, n) => (n === 1 ? json(201, { data: agreement(12, 2) }) : second.promise) })
    open()
    await ready()
    fireEvent.click(box(2))
    fireEvent.click(box(3))
    await waitFor(() => expect(api.count('POST /conventions')).toBe(2)) // la première est enregistrée, relecture à faire
    nextSessionEpoch()
    await second.answer(json(201, { data: agreement(13, 3) }))
    await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
    expect(screen.queryByText(/Actualisation impossible/)).not.toBeInTheDocument()
    expect(api.count('GET /conventions')).toBe(1)
  })

  it('actualisation automatique : suspendue pendant un enregistrement et une confirmation', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const write = held()
    const back = server()
    const api = mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': async (call) => { await write.promise; return back.sign(call) } })
    open()
    await ready()
    fireEvent.click(box(2))
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    expect(api.count('GET /conventions')).toBe(1)
    await write.answer(json(200))
    await waitFor(() => expect(api.count('GET /conventions')).toBeGreaterThan(1))
    await screen.findByText('2 signées sur 4 entreprises')
    const before = api.count('GET /conventions')
    fireEvent.click(box(1))
    await act(async () => { await vi.advanceTimersByTimeAsync(130_000) })
    expect(api.count('GET /conventions')).toBe(before)
    click('Annuler')
    await waitFor(() => expect(api.count('GET /conventions')).toBe(before + 1))
  })

  // ------------------------------------------------------------------ Revue Codex du 30/12

  it('constat 1 : clic en file gardé quand on quitte la page ; au retour, la case attend et bloque un second envoi', async () => {
    const back = server()
    const first = held()
    const api = mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': async (call, n) => { if (n === 1) await first.promise; return back.sign(call) } })
    const router = open()
    await ready()
    fireEvent.click(box(2))
    fireEvent.click(box(3))
    await act(async () => { await router.navigate('/profil') })
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    await act(async () => { await router.navigate('/conventions') })
    await ready()
    expect(line(3)).toHaveTextContent('Enregistrement…')
    expect(box(3)).toBeChecked()
    fireEvent.click(box(3))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await first.answer(json(200))
    await screen.findByText('3 signées sur 4 entreprises')
    await waitFor(() => expect(line(3)).toHaveTextContent('Cochée par'))
    expect(api.bodies('POST /conventions')).toEqual([2, 3].map((company_id) => ({ event_id: 1, company_id })))
  })

  it('constat 1 : refus reçu sur une autre page, affiché au retour, d’après une vraie relecture', async () => {
    const back = server()
    const write = held()
    const api = mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': () => write.promise })
    const router = open()
    await ready()
    fireEvent.click(box(2))
    await act(async () => { await router.navigate('/profil') })
    const before = api.count('GET /conventions')
    await write.answer(conflict('event_busy', 'Une autre opération est en cours. Réessayez.'))
    await waitFor(() => expect(api.count('GET /conventions')).toBe(before + 1))
    await act(async () => { await router.navigate('/conventions') })
    expect(await within(line(2)).findByRole('alert')).toHaveTextContent('Nova Démo : Non enregistré. Une autre opération')
    click('Fermer le message de Nova Démo')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await waitFor(() => expect(box(2)).toHaveFocus())
  })

  it('constat 4 : réponse perdue et relecture en échec : « non confirmé », réglé par la relecture suivante', async () => {
    const back = server()
    mockApi({ 'GET /conventions': (_c, n) => (n === 2 ? json(503, { message: 'Indisponible' }) : back.read()), 'POST /conventions': (call) => { back.sign(call); throw new TypeError('réseau') } })
    open()
    await ready()
    fireEvent.click(box(2))
    const alert = await within(line(2)).findByRole('alert')
    expect(alert).toHaveTextContent('Nova Démo : Enregistrement non confirmé. Connexion au serveur impossible')
    expect(alert).toHaveTextContent('La liste n’a pas pu être actualisée.')
    click('Réessayer')
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par'))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(screen.getByText('Convention de Nova Démo enregistrée.')).toBeInTheDocument()
  })

  it('constat 4 : relecture suivante sans la convention : toujours « non confirmé », sans l’ancien avertissement', async () => {
    const back = server()
    mockApi({ 'GET /conventions': (_c, n) => (n === 2 ? json(503, { message: 'Indisponible' }) : back.read()), 'POST /conventions': () => { throw new TypeError('réseau') } })
    open()
    await ready()
    fireEvent.click(box(2))
    await within(line(2)).findByText(/Enregistrement non confirmé/)
    click('Réessayer')
    await waitFor(() => expect(screen.queryByText(/n’a pas pu être actualisée/)).not.toBeInTheDocument())
    expect(within(line(2)).getByText(/Nova Démo : Enregistrement non confirmé/)).toBeInTheDocument()
  })

  it('constat 4 : décocher une convention recochée entre-temps : l’annonce dit l’état réel', async () => {
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'DELETE /conventions/11': () => { back.set(overview({ data: [agreement(30, 1, { created_by: 'Direction Fictive' })] })); return json(404, { message: 'Introuvable' }) } })
    open()
    await ready()
    fireEvent.click(box(1))
    click('Décocher')
    expect(await screen.findByText('Convention de Acmé Fictive recochée par Direction Fictive.')).toBeInTheDocument()
    expect(screen.queryByText('Convention de Acmé Fictive décochée.')).not.toBeInTheDocument()
  })

  it('constat 5 : dernier événement supprimé pendant l’envoi : le refus reste visible', async () => {
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': () => { back.set(overview({ event: null, companies: [], data: [] })); return json(404, { message: 'Élément introuvable.' }) } })
    open()
    await ready()
    fireEvent.click(box(2))
    expect(await screen.findByText('Aucun événement')).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('JobDating 2026/2027, Nova Démo : Non enregistré. Élément introuvable.')
    click('Fermer le message de Nova Démo')
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus())
  })

  it('constat 6 : une recherche ferme la confirmation et l’actualisation reprend', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const api = mockApi({ 'GET /conventions': () => json(200, overview()) })
    open()
    await ready()
    fireEvent.click(box(1))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    type(screen.getByRole('searchbox'), 'nova')
    type(screen.getByRole('searchbox'), '')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    expect(api.count('GET /conventions')).toBe(2)
  })

  it('constat 7 : le total suit la case dès le clic, et revient après un refus', async () => {
    const write = held()
    mockApi({ 'GET /conventions': () => json(200, overview()), 'POST /conventions': () => write.promise })
    open()
    await ready()
    fireEvent.click(box(2))
    expect(screen.getByText('2 signées sur 4 entreprises')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
    await write.answer(conflict('event_busy', 'Une autre opération est en cours. Réessayez.'))
    expect(await screen.findByText('1 signée sur 4 entreprises')).toBeInTheDocument()
  })

  it('constat 1 : après un changement de compte, ni attente ni refus de l’ancien compte', async () => {
    const write = held()
    mockApi({ 'GET /conventions': () => json(200, overview()), 'POST /conventions': (_c, n) => (n === 1 ? conflict('event_busy', 'Occupé.') : write.promise) })
    const router = open()
    await ready()
    fireEvent.click(box(2))
    await within(line(2)).findByRole('alert')
    fireEvent.click(box(3))
    expect(line(3)).toHaveTextContent('Enregistrement…')
    await act(async () => { await router.navigate('/profil') })
    nextSessionEpoch()
    await act(async () => { await router.navigate('/conventions') })
    await ready()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(line(3)).not.toHaveTextContent('Enregistrement…')
    expect(box(3)).not.toBeChecked()
    await write.answer(json(201, { data: agreement(13, 3) }))
  })

  it('constat 4 : enregistrer une autre entreprise ne règle pas un résultat incertain', async () => {
    mockApi({ 'GET /conventions': (_c, n) => (n === 1 ? json(200, overview()) : json(503, { message: 'Indisponible' })), 'POST /conventions': (_c, n) => { if (n === 1) throw new TypeError('réseau'); return json(201, { data: agreement(13, 3) }) } })
    open()
    await ready()
    fireEvent.click(box(2))
    await within(line(2)).findByText(/Enregistrement non confirmé/)
    fireEvent.click(box(3))
    await waitFor(() => expect(line(3)).toHaveTextContent('Cochée par'))
    await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
    expect(within(line(2)).getByText(/Enregistrement non confirmé/)).toBeInTheDocument()
  })

  it('constat 4 : la liste d’un autre événement ne règle pas le refus de l’ancien', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const back = server()
    const api = mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': () => { back.set(overview({ event: eventB, data: [agreement(40, 2)] })); return conflict('event_not_current', 'Changé') } })
    open()
    await ready()
    fireEvent.click(box(2))
    expect(await screen.findByRole('alert')).toHaveTextContent('JobDating 2026/2027, Nova Démo : Non enregistré.')
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    expect(api.count('GET /conventions')).toBe(3)
    await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('constat 6 : confirmation ouverte quand l’événement passe en lecture seule : l’actualisation continue', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const back = server()
    const write = held()
    const api = mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': () => write.promise })
    open()
    await ready()
    fireEvent.click(box(2))
    fireEvent.click(box(1))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    back.set(overview({ event: { ...event, editable: false } }))
    await write.answer(conflict('event_not_current', 'Changé'))
    await screen.findByText(/Lecture seule/)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    const before = api.count('GET /conventions')
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    expect(api.count('GET /conventions')).toBe(before + 1)
  })

  // ------------------------------------------------------------------ Contre-revue Codex n° 1 du 30/12

  it('CR1-1 : réponse perdue pendant une lecture plus ancienne : une nouvelle lecture décide', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const back = server()
    const write = held()
    const old = held()
    const api = mockApi({
      'GET /conventions': (_c, n) => (n === 2 ? old.promise : back.read()),
      'POST /conventions': async (call) => { await write.promise; back.sign(call); throw new TypeError('réseau') },
    })
    const router = open()
    await ready()
    fireEvent.click(box(2))
    await act(async () => { await router.navigate('/profil') })
    await act(async () => { await vi.advanceTimersByTimeAsync(305_000) }) // liste sortie du cache
    await act(async () => { await router.navigate('/conventions') })
    await waitFor(() => expect(api.count('GET /conventions')).toBe(2))
    await write.answer(json(200))
    await old.answer(json(200, overview())) // lue AVANT l'enregistrement
    expect(await screen.findByText('Convention de Nova Démo enregistrée.')).toBeInTheDocument()
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par'))
    expect(api.count('GET /conventions')).toBe(3)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('CR1-1 : hors connexion : « non confirmé », jamais jugé d’après l’ancienne liste', async () => {
    const back = server()
    const write = held()
    let down = false
    mockApi({
      'GET /conventions': () => { if (down) throw new TypeError('réseau'); return back.read() },
      'POST /conventions': async (call) => { await write.promise; back.sign(call); throw new TypeError('réseau') },
    })
    open()
    await ready()
    fireEvent.click(box(2))
    down = true
    act(() => onlineManager.setOnline(false))
    await write.answer(json(200))
    expect(await within(line(2)).findByRole('alert')).toHaveTextContent('Nova Démo : Enregistrement non confirmé.')
    down = false
    act(() => onlineManager.setOnline(true))
    click('Réessayer')
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('CR1-2 : refus d’accès reçu sur une autre page : on y reste ; sur « Conventions », retour à l’accueil', async () => {
    const refused = () => json(403, { message: 'Interdit' })
    for (const post of [() => json(201, { data: agreement(12, 2) }), refused]) {
      const write = held()
      const api = mockApi({ 'GET /conventions': (_c, n) => (n === 1 ? json(200, overview()) : refused()), 'POST /conventions': () => write.promise })
      const router = open()
      await ready()
      fireEvent.click(box(2))
      await act(async () => { await router.navigate('/profil') })
      await write.answer(post())
      await waitFor(() => expect(api.count('GET /conventions')).toBe(2))
      await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
      expect(router.state.location.pathname).toBe('/profil')
      cleanup()
    }
    mockApi({ 'GET /conventions': (_c, n) => (n === 1 ? json(200, overview()) : refused()), 'POST /conventions': refused })
    const router = open()
    await ready()
    fireEvent.click(box(2))
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/conventions'))
  })

  it('CR1-2 : session finie apprise sur une autre page : retour à la connexion', async () => {
    const write = held()
    mockApi({ 'GET /conventions': (_c, n) => (n === 1 ? json(200, overview()) : json(401, { message: 'Non connecté' })), 'POST /conventions': () => write.promise })
    const router = open()
    await ready()
    fireEvent.click(box(2))
    await act(async () => { await router.navigate('/profil') })
    await write.answer(json(201, { data: agreement(12, 2) }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
  })

  it('CR1-3 : décochée (204) puis recochée par quelqu’un d’autre : l’annonce suit la liste relue', async () => {
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'DELETE /conventions/11': () => { back.set(overview({ data: [agreement(21, 1, { created_by: 'Direction Fictive' })] })); return json(204) } })
    open()
    await ready()
    fireEvent.click(box(1))
    click('Décocher')
    expect(await screen.findByText('Convention de Acmé Fictive recochée par Direction Fictive.')).toBeInTheDocument()
    expect(box(1)).toBeChecked()
  })

  it('CR1-4 : une confirmation abandonnée ne revient pas quand l’événement redevient modifiable', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const back = server()
    const write = held()
    const api = mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': () => write.promise })
    open()
    await ready()
    fireEvent.click(box(2))
    fireEvent.click(box(1))
    back.set(overview({ event: { ...event, editable: false } }))
    await write.answer(conflict('event_not_current', 'Changé'))
    await screen.findByText(/Lecture seule/)
    back.set(overview())
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    await waitFor(() => expect(screen.queryByText(/Lecture seule/)).not.toBeInTheDocument())
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    const before = api.count('GET /conventions')
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    expect(api.count('GET /conventions')).toBe(before + 1)
  })

  it('CR1-5 : « Fermer » : titre si la case est inutilisable ou celle d’un autre événement', async () => {
    for (const next of [{ ...event, editable: false }, eventB]) {
      const back = server()
      mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': () => { back.set(overview({ event: next })); return conflict('event_not_current', 'Changé') } })
      open()
      await ready()
      fireEvent.click(box(2))
      fireEvent.click(await screen.findByRole('button', { name: 'Fermer le message de Nova Démo' }))
      await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus())
      cleanup()
    }
  })

  // ------------------------------------------------------------------ Contre-revue Codex n° 2 du 30/12

  it('CR2-1 : enregistrement encore en cours sur le serveur : « non confirmé » jusqu’à ce que la liste le montre', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    for (const lost of [() => { throw new TypeError('réseau') }, () => json(504, { message: 'Délai dépassé' })]) {
      const back = server()
      let post: Call | undefined
      const api = mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': (call) => { post = call; return lost() } })
      open()
      await ready()
      fireEvent.click(box(2))
      expect(await within(line(2)).findByRole('alert')).toHaveTextContent('Nova Démo : Enregistrement non confirmé.')
      await act(async () => { await vi.advanceTimersByTimeAsync(61_000) }) // relue, toujours vide : rien ne prouve un refus
      expect(api.count('GET /conventions')).toBeGreaterThan(2)
      expect(within(line(2)).getByRole('alert')).toHaveTextContent('Nova Démo : Enregistrement non confirmé.')
      back.sign(post!)
      await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
      await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par'))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      cleanup()
    }
  })

  it('CR2-2 : refus tardif d’une lecture abandonnée au retour sur la page : on y reste', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const back = server()
    const write = held()
    const old = held()
    const api = mockApi({
      'GET /conventions': (_c, n) => (n === 2 ? old.promise : back.read()),
      'POST /conventions': async (call) => { await write.promise; back.sign(call); throw new TypeError('réseau') },
    })
    const router = open()
    await ready()
    fireEvent.click(box(2))
    await act(async () => { await router.navigate('/profil') })
    await act(async () => { await vi.advanceTimersByTimeAsync(305_000) })
    await act(async () => { await router.navigate('/conventions') })
    await waitFor(() => expect(api.count('GET /conventions')).toBe(2))
    await write.answer(json(200))
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par'))
    await old.answer(json(403, { message: 'Interdit' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    expect(router.state.location.pathname).toBe('/conventions')
  })

  it('CR2-2 : refus tardif d’une relecture abandonnée par un nouvel enregistrement : on y reste', async () => {
    const back = server()
    const old = held()
    const api = mockApi({ 'GET /conventions': (_c, n) => (n === 2 ? old.promise : back.read()), 'POST /conventions': (call) => back.sign(call) })
    const router = open()
    await ready()
    fireEvent.click(box(2))
    await waitFor(() => expect(api.count('GET /conventions')).toBe(2))
    fireEvent.click(box(3))
    await waitFor(() => expect(api.count('GET /conventions')).toBe(3))
    await old.answer(json(403, { message: 'Interdit' }))
    await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
    expect(router.state.location.pathname).toBe('/conventions')
    expect(line(3)).toHaveTextContent('Cochée par')
  })

  it('CR2-2 : page quittée pendant une relecture : elle va jusqu’au bout et règle le résultat', async () => {
    const back = server()
    const reading = held()
    const api = mockApi({
      'GET /conventions': async (_c, n) => { if (n === 2) await reading.promise; return back.read() },
      'POST /conventions': (call) => { back.sign(call); throw new TypeError('réseau') },
    })
    const router = open()
    await ready()
    fireEvent.click(box(2))
    await waitFor(() => expect(api.count('GET /conventions')).toBe(2))
    await act(async () => { await router.navigate('/profil') })
    await reading.answer(json(200))
    back.read = () => json(503, { message: 'Indisponible' })
    await act(async () => { await router.navigate('/conventions') })
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par'))
    expect(screen.queryByText(/non confirmé/)).not.toBeInTheDocument()
  })

  it('recherche, lecture seule, aucune entreprise, aucun événement', async () => {
    mockApi({ 'GET /conventions': () => json(200, overview({ event: { ...event, editable: false } })) })
    open()
    expect(await ready()).toBeDisabled()
    expect(screen.getByText(/Lecture seule/)).toBeInTheDocument()
    type(screen.getByRole('searchbox'), 'ACME')
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    type(screen.getByRole('searchbox'), 'zzz')
    expect(screen.getByText('Aucune entreprise ne correspond à « zzz ».')).toBeInTheDocument()
    // Le total reste celui de l'événement, pas celui de la recherche.
    expect(screen.getByText('1 signée sur 4 entreprises')).toBeInTheDocument()
    cleanup()
    mockApi({ 'GET /conventions': () => json(200, overview({ companies: [], data: [] })) })
    open()
    expect(await screen.findByText('Aucune entreprise participante')).toBeInTheDocument()
    cleanup()
    mockApi({ 'GET /conventions': () => json(200, overview({ event: null, companies: [], data: [] })) })
    open()
    expect(await screen.findByText('Aucun événement')).toBeInTheDocument()
  })

  it('chargement en échec : « Réessayer »', async () => {
    mockApi({ 'GET /conventions': (_c, n) => (n === 1 ? json(500, { message: 'Erreur' }) : json(200, overview())) })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('1 signée sur 4 entreprises')).toBeInTheDocument()
  })
})

describe('filtre Toutes / Non signées / Signées (T-70)', () => {
  const pick = (name: 'Toutes' | 'Non signées' | 'Signées') => click(new RegExp(`^${name}`))
  const filters = () => within(screen.getByRole('group', { name: 'Filtrer les conventions' })).getAllByRole('button').map((b) => b.textContent)
  const selected = () => screen.getByRole('button', { pressed: true }).textContent
  const names = () => screen.queryAllByRole('checkbox').map((b) => b.getAttribute('aria-label')?.replace('Convention signée : ', ''))
  const refused = () => conflict('event_busy', 'Une autre opération est en cours. Réessayez.')

  it('« Toutes » à l’ouverture ; les nombres comptent toute la liste, même avec une recherche', async () => {
    mockApi({ 'GET /conventions': () => json(200, overview({ data: [agreement(11, 1), agreement(12, 3)] })) })
    open()
    await ready()
    expect(selected()).toBe('Toutes 4')
    expect(filters()).toEqual(['Toutes 4', 'Non signées 2', 'Signées 2'])
    pick('Non signées')
    expect(selected()).toBe('Non signées 2')
    expect(names()).toEqual(['Nova Démo', 'Vega Démo'])
    type(screen.getByRole('searchbox'), 'nova')
    expect(names()).toEqual(['Nova Démo'])
    pick('Signées')
    expect(names()).toEqual([])
    expect(screen.getByText('Aucune entreprise ne correspond à « nova » parmi les signées.')).toBeInTheDocument()
    expect(filters()).toEqual(['Toutes 4', 'Non signées 2', 'Signées 2'])
    expect(screen.getByText('2 signées sur 4 entreprises')).toBeInTheDocument()
    type(screen.getByRole('searchbox'), '')
    expect(names()).toEqual(['Acmé Fictive', 'Orion Fictif'])
    pick('Non signées')
    type(screen.getByRole('searchbox'), 'acme')
    expect(screen.getByText('Aucune entreprise ne correspond à « acme » parmi les non signées.')).toBeInTheDocument()
    type(screen.getByRole('searchbox'), '')
    pick('Toutes')
    expect(names()).toHaveLength(4)
  })

  it('cochée dans « Non signées » : elle reste à sa place, même relue ; un clic sur le filtre refait la liste', async () => {
    const back = server()
    const write = held()
    const api = mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': async (call) => { await write.promise; return back.sign(call) } })
    open()
    await ready()
    pick('Non signées')
    fireEvent.click(box(3))
    // Les nombres changent dès le clic, comme le total.
    expect(filters()).toEqual(['Toutes 4', 'Non signées 2', 'Signées 2'])
    expect(names()).toEqual(['Nova Démo', 'Orion Fictif', 'Vega Démo'])
    await write.answer(json(200))
    await waitFor(() => expect(api.count('GET /conventions')).toBe(2))
    expect(names()).toEqual(['Nova Démo', 'Orion Fictif', 'Vega Démo'])
    expect(box(3)).toBeChecked()
    pick('Non signées')
    expect(names()).toEqual(['Nova Démo', 'Vega Démo'])
    pick('Signées')
    expect(names()).toEqual(['Acmé Fictive', 'Orion Fictif'])
  })

  it('plusieurs cochées à la suite : toutes restent ; une recherche refait la liste', async () => {
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': (call) => back.sign(call) })
    open()
    await ready()
    pick('Non signées')
    fireEvent.click(box(2))
    fireEvent.click(box(4))
    await waitFor(() => expect(screen.getByText('Convention de Vega Démo enregistrée.')).toBeInTheDocument())
    expect(names()).toEqual(['Nova Démo', 'Orion Fictif', 'Vega Démo'])
    type(screen.getByRole('searchbox'), 'o')
    expect(names()).toEqual(['Orion Fictif'])
  })

  it('décochée dans « Signées » : elle reste à sa place avec le focus, puis change de liste', async () => {
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'DELETE /conventions/11': () => back.unsign(11) })
    open()
    await ready()
    pick('Signées')
    fireEvent.click(box(1))
    click('Décocher')
    await waitFor(() => expect(screen.getByText('Convention de Acmé Fictive décochée.')).toBeInTheDocument())
    expect(names()).toEqual(['Acmé Fictive'])
    expect(box(1)).not.toBeChecked()
    await waitFor(() => expect(box(1)).toHaveFocus())
    pick('Signées')
    expect(names()).toEqual([])
    expect(screen.getByText('Aucune convention signée pour le moment.')).toBeInTheDocument()
    pick('Non signées')
    expect(names()).toHaveLength(4)
  })

  it('cochée par quelqu’un d’autre : elle quitte « Non signées » à l’actualisation ; la mienne reste', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': (call) => back.sign(call) })
    open()
    await ready()
    pick('Non signées')
    fireEvent.click(box(2))
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par'))
    back.set(overview({ data: [agreement(11, 1), agreement(21, 2), agreement(22, 3, { created_by: 'Autre Fictif' })] }))
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    expect(names()).toEqual(['Nova Démo', 'Vega Démo'])
    expect(filters()).toEqual(['Toutes 4', 'Non signées 1', 'Signées 3'])
  })

  it('refus dans « Non signées » : la ligne reste, décochée, avec son message ; nommé au-dessus dans « Signées »', async () => {
    mockApi({ 'GET /conventions': () => json(200, overview()), 'POST /conventions': refused })
    open()
    await ready()
    pick('Non signées')
    fireEvent.click(box(2))
    expect(await within(line(2)).findByRole('alert')).toHaveTextContent('Non enregistré.')
    expect(box(2)).not.toBeChecked()
    expect(filters()).toEqual(['Toutes 4', 'Non signées 3', 'Signées 1'])
    pick('Non signées')
    expect(within(line(2)).getByRole('alert')).toBeInTheDocument()
    pick('Signées')
    expect(names()).toEqual(['Acmé Fictive'])
    expect(screen.getByRole('alert')).toHaveTextContent('Nova Démo : Non enregistré.')
  })

  it('filtre changé pendant l’envoi : visible dans « Signées », puis retirée avec un message si c’est refusé', async () => {
    const write = held()
    mockApi({ 'GET /conventions': () => json(200, overview()), 'POST /conventions': () => write.promise })
    open()
    await ready()
    pick('Non signées')
    fireEvent.click(box(2))
    pick('Signées')
    expect(names()).toEqual(['Acmé Fictive', 'Nova Démo'])
    expect(line(2)).toHaveTextContent('Enregistrement…')
    await write.answer(refused())
    expect(await screen.findByRole('alert')).toHaveTextContent('Nova Démo : Non enregistré.')
    expect(names()).toEqual(['Acmé Fictive'])
  })

  it('un filtre ferme la confirmation et l’actualisation reprend', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const api = mockApi({ 'GET /conventions': () => json(200, overview()) })
    open()
    await ready()
    fireEvent.click(box(1))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    pick('Toutes') // même filtre : la liste est refaite aussi
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    fireEvent.click(box(1))
    pick('Non signées')
    pick('Toutes')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    expect(api.count('GET /conventions')).toBe(2)
  })

  it('entreprise retirée de l’événement : dans « Signées » ; décochée, elle quitte la liste', async () => {
    const back = server(overview({ companies: [2, 3].map(company) }))
    mockApi({ 'GET /conventions': () => back.read(), 'DELETE /conventions/11': () => back.unsign(11) })
    open()
    await ready()
    expect(filters()).toEqual(['Toutes 3', 'Non signées 2', 'Signées 1'])
    pick('Signées')
    fireEvent.click(box(1))
    click('Décocher')
    await waitFor(() => expect(names()).toEqual([]))
    expect(filters()).toEqual(['Toutes 2', 'Non signées 2', 'Signées 0'])
  })

  it('toutes signées : message ; lecture seule : le filtre fonctionne', async () => {
    mockApi({ 'GET /conventions': () => json(200, overview({ event: { ...event, editable: false }, data: [1, 2, 3, 4].map((id) => agreement(10 + id, id)) })) })
    open()
    expect(await ready()).toBeDisabled()
    pick('Non signées')
    expect(names()).toEqual([])
    expect(screen.getByText('Toutes les conventions sont signées.')).toBeInTheDocument()
    pick('Signées')
    expect(names()).toHaveLength(4)
  })

  it('page quittée puis rouverte : « Toutes »', async () => {
    mockApi({ 'GET /conventions': () => json(200, overview()) })
    const router = open()
    await ready()
    pick('Non signées')
    await act(() => router.navigate('/profil'))
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    await act(() => router.navigate('/conventions'))
    await ready()
    expect(selected()).toBe('Toutes 4')
  })

  it('autre événement : une ligne gardée dans l’ancien ne l’est pas dans le nouveau', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': (call) => back.sign(call) })
    open()
    await ready()
    pick('Non signées')
    fireEvent.click(box(2))
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par'))
    back.set(overview({ event: eventB, data: [agreement(31, 2)] }))
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    expect(screen.getByText(/JobDating 2027\/2028/)).toBeInTheDocument()
    expect(names()).toEqual(['Acmé Fictive', 'Orion Fictif', 'Vega Démo'])
  })
  const refresh = () => act(async () => { await vi.advanceTimersByTimeAsync(61_000) })

  it('revue 1 : après un refus, une coche faite par quelqu’un d’autre retire la ligne de « Non signées »', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': refused })
    open()
    await ready()
    pick('Non signées')
    fireEvent.click(box(2))
    expect(await within(line(2)).findByRole('alert')).toBeInTheDocument()
    back.set(overview({ data: [agreement(11, 1), agreement(22, 2, { created_by: 'Autre Fictif' })] }))
    await refresh()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(names()).toEqual(['Orion Fictif', 'Vega Démo'])
    expect(filters()).toEqual(['Toutes 4', 'Non signées 2', 'Signées 2'])
  })

  it('revue 1 : ma coche défaite puis refaite par quelqu’un d’autre : la ligne n’est plus gardée', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': (call) => back.sign(call) })
    open()
    await ready()
    pick('Non signées')
    fireEvent.click(box(2))
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par'))
    back.set(overview())
    await refresh()
    expect(box(2)).not.toBeChecked()
    back.set(overview({ data: [agreement(11, 1), agreement(22, 2)] }))
    await refresh()
    expect(names()).toEqual(['Orion Fictif', 'Vega Démo'])
  })

  it('revue 1 : réponse perdue, puis ma coche confirmée par la relecture : la ligne reste à sa place', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': () => { throw new TypeError('réseau') } })
    open()
    await ready()
    pick('Non signées')
    fireEvent.click(box(2))
    expect(await within(line(2)).findByRole('alert')).toHaveTextContent('non confirmé')
    back.set(overview({ data: [agreement(11, 1), agreement(21, 2)] }))
    await refresh()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(box(2)).toBeChecked()
    expect(names()).toEqual(['Nova Démo', 'Orion Fictif', 'Vega Démo'])
  })

  it('revue 3 : autre événement puis retour au premier : l’ancienne ligne gardée ne revient pas', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': (call) => back.sign(call) })
    open()
    await ready()
    pick('Non signées')
    fireEvent.click(box(2))
    await waitFor(() => expect(line(2)).toHaveTextContent('Cochée par'))
    back.set(overview({ event: eventB, data: [agreement(31, 2)] }))
    await refresh()
    back.set(overview({ data: [agreement(11, 1), agreement(21, 2)] }))
    await refresh()
    expect(screen.getByText(/JobDating 2026\/2027/)).toBeInTheDocument()
    expect(names()).toEqual(['Orion Fictif', 'Vega Démo'])
  })
  it('contre-revue : ma décoche refaite puis défaite par quelqu’un d’autre : la ligne quitte « Signées »', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const back = server(overview({ data: [agreement(11, 1), agreement(12, 2)] }))
    mockApi({ 'GET /conventions': () => back.read(), 'DELETE /conventions/11': () => back.unsign(11) })
    open()
    await ready()
    pick('Signées')
    fireEvent.click(box(1))
    click('Décocher')
    await waitFor(() => expect(screen.getByText('Convention de Acmé Fictive décochée.')).toBeInTheDocument())
    back.set(overview({ data: [agreement(13, 1), agreement(12, 2)] }))
    await refresh()
    expect(box(1)).toBeChecked()
    back.set(overview({ data: [agreement(12, 2)] }))
    await refresh()
    expect(names()).toEqual(['Nova Démo'])
  })

  it('contre-revue : message « non confirmé » fermé à la main : la ligne n’est plus gardée', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const back = server()
    mockApi({ 'GET /conventions': () => back.read(), 'POST /conventions': () => { throw new TypeError('réseau') } })
    open()
    await ready()
    pick('Non signées')
    fireEvent.click(box(2))
    expect(await within(line(2)).findByRole('alert')).toHaveTextContent('non confirmé')
    click('Fermer le message de Nova Démo')
    expect(names()).toEqual(['Nova Démo', 'Orion Fictif', 'Vega Démo'])
    back.set(overview({ data: [agreement(11, 1), agreement(21, 2)] }))
    await refresh()
    expect(names()).toEqual(['Orion Fictif', 'Vega Démo'])
  })
})
