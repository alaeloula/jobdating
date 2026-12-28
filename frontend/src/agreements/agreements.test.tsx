import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser } from '../auth/types'
import { formatMoment, matchesName, progress, withAgreement, type Agreement, type Agreements } from './api'

/** Écran « Conventions » (T-66 ; DECISIONS 16/12 et 21/12). Données fictives uniquement. */
const user = (role: CurrentUser['role'], permissions = ['conventions.manage']): CurrentUser => ({
  id: 1, first_name: 'Compte', last_name: 'Fictif', email: 'compte@example.test', username: null, role, role_label: role, permissions, home: role === 'entreprise' ? '/entreprise' : '/pilotage',
})

const agreement = (id: number, companyId: number, extra: Partial<Agreement> = {}): Agreement => ({
  id, company: { id: companyId, name: ['', 'Acmé Fictive', 'Nova Démo', 'Orion Fictif'][companyId] ?? `Société ${companyId}`, has_logo: false },
  signed_on: '2026-12-25', remark: null, revision: 1, created_by: 'Cme Fictive', created_at: '2026-12-25T11:20:00+00:00', corrected_by: null, corrected_at: null, ...extra,
})

const overview = (extra: Partial<Agreements> = {}): Agreements => ({
  event: { id: 1, name: 'JobDating 2026/2027', date: '2026-12-25', editable: true }, today: '2026-12-25', default_date: '2026-12-25',
  companies: [{ id: 1, name: 'Acmé Fictive' }, { id: 2, name: 'Nova Démo' }, { id: 3, name: 'Orion Fictif' }, { id: 4, name: 'Vega Démo' }],
  data: [agreement(11, 1, { remark: 'Quatre places' })], ...extra,
})

const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const conflict = (code: string, message: string) => json(409, { code, message })

type Call = { key: string; body: unknown }
type Handler = (call: Call, n: number) => Response | Promise<Response>

function mockApi(routes: Record<string, Handler>, me: CurrentUser = user('cme')) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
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
  return { count: (key: string) => of(key).length, last: (key: string) => of(key).at(-1)?.body }
}

let wide = true
function open(entry = '/conventions') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
  const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: [entry] })
  render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>)
  return router
}
const company = () => screen.getByLabelText<HTMLSelectElement>('Entreprise')
const date = () => screen.getByLabelText<HTMLInputElement>('Date de signature')
const remark = () => screen.getByLabelText<HTMLTextAreaElement>('Remarque (facultative)')
const saveButton = () => screen.getByRole('button', { name: 'Enregistrer' })
const type = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } })
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const list = () => within(screen.getByRole('list', { name: 'Conventions signées' }))

beforeEach(() => {
  wide = true
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: wide, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }))
  document.cookie = 'JOBDATING-XSRF=fictif'
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('calculs des conventions', () => {
  it('avancement, ordre, recherche sans accent et moment', () => {
    expect(progress(overview())).toEqual({ signed: 1, total: 4, percent: 25 })
    // Entreprise retirée depuis : comptée des deux côtés, jamais plus de 100 %.
    expect(progress(overview({ companies: [], data: [agreement(1, 9)] }))).toEqual({ signed: 1, total: 1, percent: 100 })
    const many = Array.from({ length: 300 }, (_, i) => ({ id: i + 1, name: `S${i}` }))
    expect(progress(overview({ companies: many, data: many.slice(1).map((c) => agreement(c.id, c.id)) })).percent).toBe(99)
    expect(progress(overview({ companies: [], data: [] })).percent).toBe(0)
    expect(withAgreement(overview(), agreement(12, 2, { signed_on: '2026-12-24' })).data.map((a) => a.id)).toEqual([11, 12])
    expect(withAgreement(overview(), agreement(12, 2)).data.map((a) => a.id)).toEqual([12, 11])
    expect(matchesName('Acmé Fictive', ' acme ')).toBe(true)
    expect(formatMoment('2026-12-25T11:20:00+00:00', '2026-12-25')).toBe('à 11:20')
    expect(formatMoment('2026-12-24T09:15:00+00:00', '2026-12-25')).toBe('le 24/12/2026 à 09:15')
  })
})

describe('écran « Conventions »', () => {
  it('menu et écran pour les trois rôles ; jamais pour l’entreprise', async () => {
    for (const role of ['administrateur', 'cme', 'direction'] as const) {
      mockApi({ 'GET /conventions': () => json(200, overview()) }, user(role))
      open()
      expect(await screen.findByRole('link', { name: 'Conventions' })).toBeInTheDocument()
      expect(await screen.findByRole('button', { name: 'Corriger la convention de Acmé Fictive' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Supprimer la convention de Acmé Fictive' })).toBeInTheDocument()
      expect(saveButton()).toBeInTheDocument()
      cleanup()
    }
    const api = mockApi({}, user('entreprise', []))
    const router = open()
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/conventions'))
    expect(api.count('GET /conventions')).toBe(0)
  })

  it('liste, avancement, auteur et correction', async () => {
    mockApi({ 'GET /conventions': () => json(200, overview({ data: [agreement(11, 1, { remark: 'Quatre places', corrected_by: 'Direction Fictive', corrected_at: '2026-12-26T09:50:00+00:00' })] })) })
    open()
    expect(await screen.findByText('1 signée sur 4 entreprises')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Conventions signées' })).toHaveAttribute('aria-valuenow', '25')
    expect(list().getByText('Quatre places')).toBeInTheDocument()
    expect(list().getByText('Saisie par Cme Fictive à 11:20, corrigée par Direction Fictive le 26/12/2026 à 09:50')).toBeInTheDocument()
  })

  it('ajout : date proposée, ligne visible tout de suite, formulaire prêt pour la suivante', async () => {
    let data = overview()
    const api = mockApi({
      'GET /conventions': () => json(200, data),
      'POST /conventions': () => {
        data = withAgreement(data, agreement(12, 2, { remark: 'Stage' }))
        return json(201, { data: data.data[0] })
      },
    })
    open()
    await screen.findByLabelText('Entreprise')
    expect(date().value).toBe('2026-12-25')
    expect(saveButton()).toBeDisabled()
    type(screen.getByRole('searchbox'), 'acme')
    type(company(), '2')
    type(remark(), '  Stage  ')
    click('Enregistrer')
    expect(await screen.findByText('Convention de Nova Démo ajoutée.')).toBeInTheDocument()
    expect(api.last('POST /conventions')).toEqual({ event_id: 1, company_id: 2, signed_on: '2026-12-25', remark: 'Stage' })
    expect(list().getByText('Nova Démo')).toBeInTheDocument()
    expect([company().value, remark().value]).toEqual(['', ''])
    await waitFor(() => expect(company()).toHaveFocus())
    await waitFor(() => expect(api.count('GET /conventions')).toBe(2))
  })

  it('un double envoi ne part qu’une fois', async () => {
    let answer: (r: Response) => void = () => undefined
    const api = mockApi({ 'GET /conventions': () => json(200, overview()), 'POST /conventions': () => new Promise<Response>((r) => { answer = r }) })
    open()
    await screen.findByLabelText('Entreprise')
    type(company(), '2')
    const form = saveButton().closest('form') as HTMLFormElement
    // Deux envois AVANT le nouvel affichage : le bouton n'est pas encore désactivé.
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await waitFor(() => expect(saveButton()).toBeDisabled())
    expect(api.count('POST /conventions')).toBe(1)
    await act(async () => answer(json(201, { data: agreement(12, 2) })))
    expect(await screen.findByText('Convention de Nova Démo ajoutée.')).toBeInTheDocument()
  })

  it('entreprise déjà signée : enregistrement bloqué, correction proposée avec la remarque tapée', async () => {
    mockApi({ 'GET /conventions': () => json(200, overview()) })
    open()
    await screen.findByLabelText('Entreprise')
    expect(screen.getByRole('option', { name: 'Acmé Fictive (déjà signée)' })).toBeInTheDocument()
    type(remark(), 'Contact RH')
    type(company(), '1')
    expect(screen.getByText('Une convention existe déjà pour cette entreprise.')).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    click('Modifier la convention')
    expect(screen.getByRole('region', { name: 'Corriger la convention' })).toBeInTheDocument()
    // Convention enregistrée dans le formulaire, saisie montrée à part : rien n'est mélangé ni envoyé sans choix.
    expect([date().value, remark().value]).toEqual(['2026-12-25', 'Quatre places'])
    expect(screen.getByText(/Votre saisie.*« Contact RH »/)).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    click('Annuler')
    expect([company().value, remark().value]).toEqual(['1', 'Contact RH'])
  })

  it('ajout refusé (409) : la liste est relue et la correction proposée', async () => {
    mockApi({
      'GET /conventions': (_c, n) => json(200, n === 1 ? overview() : overview({ data: [agreement(12, 2, { created_by: 'Direction Fictive' }), agreement(11, 1)] })),
      'POST /conventions': () => conflict('agreement_exists', 'Une convention existe déjà pour cette entreprise.'),
    })
    open()
    await screen.findByLabelText('Entreprise')
    type(company(), '2')
    type(remark(), 'Ma remarque')
    click('Enregistrer')
    expect(await screen.findByRole('button', { name: 'Modifier la convention' })).toBeInTheDocument()
    expect(remark().value).toBe('Ma remarque')
    expect(list().getByText('Nova Démo')).toBeInTheDocument()
  })

  it('refus 422 et coupure du réseau : message, saisie gardée', async () => {
    mockApi({
      'GET /conventions': () => json(200, overview()),
      'POST /conventions': (_c, n) => {
        if (n === 1) return json(422, { message: 'Refus', errors: { signed_on: ['La date de signature ne peut pas être dans le futur.'] } })
        throw new TypeError('coupure')
      },
    })
    open()
    await screen.findByLabelText('Entreprise')
    type(company(), '2')
    type(remark(), 'Gardée')
    click('Enregistrer')
    expect(await screen.findByRole('alert')).toHaveTextContent('ne peut pas être dans le futur')
    expect(date()).toHaveAttribute('aria-invalid', 'true')
    click('Enregistrer')
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Connexion au serveur impossible'))
    expect([company().value, remark().value]).toEqual(['2', 'Gardée'])
  })

  it('date vide, future ou aberrante, remarque trop longue : enregistrement bloqué', async () => {
    mockApi({ 'GET /conventions': () => json(200, overview()) })
    open()
    await screen.findByLabelText('Entreprise')
    type(company(), '2')
    expect(saveButton()).toBeEnabled()
    for (const [value, message] of [['2026-12-26', 'futur'], ['0026-12-25', 'pas valide'], ['', 'Indiquez']]) {
      type(date(), value)
      expect(screen.getByText(new RegExp(message))).toBeInTheDocument()
      expect(saveButton()).toBeDisabled()
    }
    type(date(), '2026-12-24')
    type(remark(), 'x'.repeat(501))
    expect(screen.getByText(/501 \/ 500/)).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    type(remark(), 'x'.repeat(500))
    expect(saveButton()).toBeEnabled()
  })

  it('correction : révision envoyée, ajout commencé gardé', async () => {
    const api = mockApi({ 'GET /conventions': () => json(200, overview()), 'PATCH /conventions/11': () => json(200, { data: agreement(11, 1, { signed_on: '2026-12-24', remark: null, revision: 2 }) }) })
    open()
    await screen.findByLabelText('Entreprise')
    type(company(), '3')
    type(remark(), 'Commencée')
    click('Corriger la convention de Acmé Fictive')
    expect([date().value, remark().value]).toEqual(['2026-12-25', 'Quatre places'])
    type(date(), '2026-12-24')
    type(remark(), ' ')
    click('Enregistrer')
    expect(await screen.findByText('Convention de Acmé Fictive enregistrée.')).toBeInTheDocument()
    expect(api.last('PATCH /conventions/11')).toEqual({ revision: 1, signed_on: '2026-12-24', remark: null })
    expect([company().value, remark().value]).toEqual(['3', 'Commencée'])
  })

  it('une correction commencée n’est pas remplacée par une autre', async () => {
    mockApi({ 'GET /conventions': () => json(200, overview({ data: [agreement(12, 2), agreement(11, 1)] })) })
    open()
    await screen.findByLabelText('Entreprise')
    click('Corriger la convention de Acmé Fictive')
    type(remark(), 'En cours')
    click('Corriger la convention de Nova Démo')
    expect(screen.getByRole('alert')).toHaveTextContent('Enregistrez ou annulez d’abord la saisie de Acmé Fictive.')
    expect(remark().value).toBe('En cours')
  })

  it('correction concurrente : version actuelle montrée, saisie gardée, nouvelle révision envoyée', async () => {
    const theirs = agreement(11, 1, { remark: 'Version de la Direction', revision: 2, corrected_by: 'Direction Fictive', corrected_at: '2026-12-25T11:30:00+00:00' })
    const api = mockApi({
      'GET /conventions': (_c, n) => json(200, n === 1 ? overview() : overview({ data: [theirs] })),
      'PATCH /conventions/11': (_c, n) => (n === 1 ? conflict('agreement_changed', 'Modifiée') : json(200, { data: { ...theirs, remark: 'Ma version', revision: 3 } })),
    })
    open()
    await screen.findByLabelText('Entreprise')
    click('Corriger la convention de Acmé Fictive')
    type(remark(), 'Ma version')
    click('Enregistrer')
    expect(await screen.findByText(/Version actuelle, corrigée par Direction Fictive.*« Version de la Direction »/)).toBeInTheDocument()
    expect(remark().value).toBe('Ma version')
    click('Reprendre la version actuelle')
    expect(remark().value).toBe('Version de la Direction')
    type(remark(), 'Ma version')
    click('Enregistrer')
    await screen.findByText('Convention de Acmé Fictive enregistrée.')
    expect(api.last('PATCH /conventions/11')).toMatchObject({ revision: 2, remark: 'Ma version' })
  })

  it('correction concurrente : un nouvel essai direct part avec la révision relue', async () => {
    const theirs = agreement(11, 1, { remark: 'Version de la Direction', revision: 2, corrected_by: 'Direction Fictive', corrected_at: '2026-12-25T11:30:00+00:00' })
    const api = mockApi({
      'GET /conventions': (_c, n) => json(200, n === 1 ? overview() : overview({ data: [theirs] })),
      'PATCH /conventions/11': (_c, n) => (n === 1 ? conflict('agreement_changed', 'Modifiée') : json(200, { data: { ...theirs, remark: 'Ma version', revision: 3 } })),
    })
    open()
    await screen.findByLabelText('Entreprise')
    click('Corriger la convention de Acmé Fictive')
    type(remark(), 'Ma version')
    click('Enregistrer')
    await screen.findByText(/Votre saisie est conservée/)
    await waitFor(() => expect(saveButton()).toBeEnabled())
    click('Enregistrer')
    await screen.findByText('Convention de Acmé Fictive enregistrée.')
    expect(api.last('PATCH /conventions/11')).toEqual({ revision: 2, signed_on: '2026-12-25', remark: 'Ma version' })
  })

  it('réponse perdue : le nouvel essai reconnaît la correction déjà enregistrée', async () => {
    mockApi({
      'GET /conventions': (_c, n) => json(200, n === 1 ? overview() : overview({ data: [agreement(11, 1, { remark: 'Ma version', revision: 2 })] })),
      'PATCH /conventions/11': (_c, n) => {
        if (n === 1) throw new TypeError('coupure')
        return conflict('agreement_changed', 'Modifiée')
      },
    })
    open()
    await screen.findByLabelText('Entreprise')
    click('Corriger la convention de Acmé Fictive')
    type(remark(), 'Ma version')
    click('Enregistrer')
    expect(await screen.findByRole('alert')).toHaveTextContent('Connexion au serveur impossible')
    click('Enregistrer')
    expect(await screen.findByText('Convention de Acmé Fictive déjà enregistrée.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('convention supprimée pendant sa correction : la saisie devient un nouvel ajout', async () => {
    mockApi({
      'GET /conventions': (_c, n) => json(200, n === 1 ? overview() : overview({ data: [] })),
      'PATCH /conventions/11': () => json(404, { message: 'Introuvable' }),
    })
    open()
    await screen.findByLabelText('Entreprise')
    click('Corriger la convention de Acmé Fictive')
    type(remark(), 'Ma version')
    click('Enregistrer')
    expect(await screen.findByText(/supprimée entre-temps/)).toBeInTheDocument()
    expect([company().value, remark().value]).toEqual(['1', 'Ma version'])
    expect(saveButton()).toBeEnabled()
  })

  it('suppression : confirmation avec le nom, « Garder », puis suppression', async () => {
    let data = overview()
    const api = mockApi({
      'GET /conventions': () => json(200, data),
      'DELETE /conventions/11': () => {
        data = overview({ data: [] })
        return json(204)
      },
    })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer la convention de Acmé Fictive' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Supprimer la convention de Acmé Fictive ?')
    expect(screen.getByRole('button', { name: 'Garder' })).toHaveFocus()
    click('Garder')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    click('Supprimer la convention de Acmé Fictive')
    click('Supprimer')
    expect(await screen.findByText('Convention de Acmé Fictive supprimée.')).toBeInTheDocument()
    expect(api.last('DELETE /conventions/11')).toEqual({ revision: 1 })
    expect(api.count('DELETE /conventions/11')).toBe(1)
    expect(screen.getByText('Aucune convention pour le moment')).toBeInTheDocument()
  })

  it('suppression refusée (409) : liste relue, rien n’est retiré ; déjà supprimée (404) : retirée', async () => {
    mockApi({
      'GET /conventions': (_c, n) => json(200, n < 3 ? overview({ data: [agreement(11, 1, { revision: n, remark: `Version ${n}` })] }) : overview({ data: [] })),
      'DELETE /conventions/11': (_c, n) => (n === 1 ? conflict('agreement_changed', 'Cette convention a été modifiée entre-temps.') : json(404, { message: 'Introuvable' })),
    })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer la convention de Acmé Fictive' }))
    click('Supprimer')
    expect(await screen.findByText(/Acmé Fictive : Cette convention a été modifiée/)).toBeInTheDocument()
    expect(list().getByText('Version 2')).toBeInTheDocument()
    click('Supprimer la convention de Acmé Fictive')
    click('Supprimer')
    expect(await screen.findByText('Convention de Acmé Fictive supprimée.')).toBeInTheDocument()
  })

  it('événement changé pendant la saisie : message conservé après la relecture', async () => {
    mockApi({
      'GET /conventions': (_c, n) => json(200, n === 1 ? overview() : overview({ event: { id: 2, name: 'JobDating 2027/2028', date: '2027-12-20', editable: true }, data: [] })),
      'POST /conventions': () => conflict('event_not_current', 'L’événement courant a changé : actualisez la page.'),
    })
    open()
    await screen.findByLabelText('Entreprise')
    type(company(), '2')
    type(date(), '2026-12-24')
    type(remark(), 'À garder')
    click('Enregistrer')
    expect(await screen.findByText(/JobDating 2027\/2028/)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('JobDating 2026/2027 : L’événement courant a changé. Votre saisie n’est pas enregistrée ; elle est gardée ci-dessous.')
    expect(company().value).toBe('')
    const kept = within(screen.getByRole('region', { name: 'Saisie non enregistrée' }))
    expect(kept.getByText(/JobDating 2026\/2027/)).toBeInTheDocument()
    expect(kept.getByText(/Nova Démo.*24\/12\/2026/)).toBeInTheDocument()
    expect(kept.getByText('À garder')).toBeInTheDocument()
    fireEvent.click(kept.getByRole('button', { name: 'Effacer cette saisie' }))
    expect(screen.queryByRole('region', { name: 'Saisie non enregistrée' })).not.toBeInTheDocument()
  })

  it('recherche, lecture seule, aucun événement', async () => {
    mockApi({ 'GET /conventions': () => json(200, overview({ data: [agreement(12, 2), agreement(11, 1)], event: { id: 1, name: 'JobDating 2026/2027', date: '2026-12-25', editable: false } })) })
    open()
    type(await screen.findByRole('searchbox'), 'ACME')
    expect(list().getAllByRole('listitem')).toHaveLength(1)
    type(screen.getByRole('searchbox'), 'zzz')
    expect(screen.getByText('Aucune convention signée ne correspond à « zzz ».')).toBeInTheDocument()
    expect(screen.getByText(/Lecture seule/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Enregistrer|Corriger|Supprimer|Ajouter/ })).not.toBeInTheDocument()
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

  it('actualisation automatique : suspendue pendant une saisie ; en échec, la liste reste', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const api = mockApi({ 'GET /conventions': (_c, n) => (n === 1 ? json(200, overview()) : json(500, { message: 'Erreur' })) })
    open()
    await screen.findByLabelText('Entreprise')
    type(company(), '2')
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    expect(api.count('GET /conventions')).toBe(1)
    click('Annuler')
    await waitFor(() => expect(api.count('GET /conventions')).toBe(2))
    expect(await screen.findByText(/Actualisation impossible/)).toBeInTheDocument()
    expect(list().getByText('Acmé Fictive')).toBeInTheDocument()
  })

  it('téléphone : formulaire par-dessus la liste, Échap garde l’ajout commencé', async () => {
    wide = false
    mockApi({ 'GET /conventions': () => json(200, overview()), 'POST /conventions': () => json(201, { data: agreement(12, 2) }) })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter une convention' }))
    expect(screen.getByRole('dialog', { name: 'Ajouter une convention' })).toBeInTheDocument()
    expect(company()).toHaveFocus()
    type(company(), '2')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    click('Ajouter une convention')
    expect(company().value).toBe('2')
    click('Enregistrer')
    expect(await screen.findByText('Convention de Nova Démo ajoutée.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus())
  })

  // ------------------------------------------------------------------ Revue Codex du 21/12

  const eventB = { id: 2, name: 'JobDating 2027/2028', date: '2027-12-20', editable: true }
  /** Réponse retenue jusqu'à `answer`. */
  const held = () => {
    let answer: (r: Response) => void = () => undefined
    const promise = new Promise<Response>((r) => { answer = r })
    return { promise, answer: (r: Response) => act(async () => answer(r)) }
  }

  it('constat 1 : une réponse tardive n’entre jamais dans la liste d’un autre événement', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const read = held()
    const write = held()
    mockApi({
      'GET /conventions': (_c, n) => (n === 1 ? json(200, overview()) : n === 2 ? read.promise : json(500, { message: 'Erreur' })),
      'POST /conventions': () => write.promise,
    })
    open()
    await screen.findByLabelText('Entreprise')
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) }) // relecture partie avant la saisie
    type(company(), '2')
    type(remark(), 'Pour A')
    click('Enregistrer')
    await read.answer(json(200, overview({ event: eventB, data: [] })))
    expect(await screen.findByText(/JobDating 2027\/2028/)).toBeInTheDocument()
    // Envoi en cours : la saisie n'est pas encore annoncée comme « non enregistrée ».
    expect(screen.queryByRole('region', { name: 'Saisie non enregistrée' })).not.toBeInTheDocument()
    await write.answer(json(201, { data: agreement(12, 2, { remark: 'Pour A' }) }))
    expect(await screen.findByText('JobDating 2026/2027 : Convention de Nova Démo ajoutée.')).toBeInTheDocument()
    expect(screen.getByText('0 signée sur 4 entreprises')).toBeInTheDocument()
    expect(screen.queryByText('Pour A')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Saisie non enregistrée' })).not.toBeInTheDocument()
  })

  it('constat 1 : une réponse tardive ne remplace ni une version plus récente, ni une suppression', () => {
    const newer = overview({ data: [agreement(11, 1, { revision: 3, remark: 'Récente' })] })
    expect(withAgreement(newer, agreement(11, 1, { revision: 2, remark: 'Tardive' })).data[0].remark).toBe('Récente')
    expect(withAgreement(overview({ data: [] }), agreement(11, 1, { revision: 2 })).data).toEqual([])
    expect(withAgreement(overview({ data: [] }), agreement(11, 1)).data).toHaveLength(1)
  })

  it('constat 2 : la saisie revient dans le formulaire si son événement redevient courant', async () => {
    const api = mockApi({
      'GET /conventions': (_c, n) => json(200, n === 2 ? overview({ event: eventB, data: [] }) : overview()),
      'POST /conventions': () => conflict('event_not_current', 'L’événement courant a changé : actualisez la page.'),
    })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    open()
    await screen.findByLabelText('Entreprise')
    type(company(), '2')
    type(remark(), 'À garder')
    click('Enregistrer')
    await screen.findByRole('region', { name: 'Saisie non enregistrée' })
    act(() => (document.activeElement as HTMLElement).blur())
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    await waitFor(() => expect(api.count('GET /conventions')).toBe(3))
    await waitFor(() => expect([company().value, remark().value]).toEqual(['2', 'À garder']))
    expect(screen.queryByRole('region', { name: 'Saisie non enregistrée' })).not.toBeInTheDocument()
  })

  it('constat 2 : événement devenu non courant sans remplaçant, la saisie reste lisible', async () => {
    mockApi({
      'GET /conventions': (_c, n) => json(200, n === 1 ? overview() : overview({ event: { id: 1, name: 'JobDating 2026/2027', date: '2026-12-25', editable: false } })),
      'POST /conventions': () => conflict('event_not_current', 'L’événement courant a changé : actualisez la page.'),
    })
    open()
    await screen.findByLabelText('Entreprise')
    type(company(), '2')
    type(remark(), 'À garder')
    click('Enregistrer')
    expect(within(await screen.findByRole('region', { name: 'Saisie non enregistrée' })).getByText('À garder')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('L’événement courant a changé')
  })

  it('constat 3 : recréer une convention supprimée ne touche pas à l’ajout commencé', async () => {
    mockApi({
      'GET /conventions': (_c, n) => json(200, n === 1 ? overview() : overview({ data: [] })),
      'PATCH /conventions/11': () => json(404, { message: 'Introuvable' }),
    })
    open()
    await screen.findByLabelText('Entreprise')
    type(company(), '2')
    type(remark(), 'Ajout de Nova')
    click('Corriger la convention de Acmé Fictive')
    type(remark(), 'Version de Acmé')
    click('Enregistrer')
    await screen.findByText(/supprimée entre-temps/)
    expect([company().value, remark().value]).toEqual(['1', 'Version de Acmé'])
    click('Annuler')
    expect([company().value, remark().value]).toEqual(['2', 'Ajout de Nova'])
  })

  it('constat 3 : « Modifier la convention » montre les deux dates et attend un choix', async () => {
    const api = mockApi({
      'GET /conventions': () => json(200, overview()),
      'PATCH /conventions/11': (c) => json(200, { data: agreement(11, 1, { ...(c.body as object), revision: 2 }) }),
    })
    open()
    await screen.findByLabelText('Entreprise')
    type(date(), '2026-12-20')
    type(company(), '1')
    click('Modifier la convention')
    expect(date().value).toBe('2026-12-25')
    expect(screen.getByText(/Votre saisie : signée le 20\/12\/2026/)).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    click('Utiliser ma saisie')
    expect([date().value, remark().value]).toEqual(['2026-12-20', 'Quatre places'])
    click('Enregistrer')
    await screen.findByText('Convention de Acmé Fictive enregistrée.')
    expect(api.last('PATCH /conventions/11')).toEqual({ revision: 1, signed_on: '2026-12-20', remark: 'Quatre places' })
    // L'ajout d'origine est terminé : rien ne reste pour l'entreprise suivante.
    expect([company().value, date().value]).toEqual(['', '2026-12-25'])
  })

  it('constat 3 : « Garder la convention enregistrée » écarte la saisie', async () => {
    mockApi({ 'GET /conventions': () => json(200, overview()) })
    open()
    await screen.findByLabelText('Entreprise')
    type(remark(), 'Contact RH')
    type(company(), '1')
    click('Modifier la convention')
    click('Garder la convention enregistrée')
    expect(remark().value).toBe('Quatre places')
    expect(screen.queryByText(/Votre saisie/)).not.toBeInTheDocument()
    expect(saveButton()).toBeEnabled()
  })

  it('constat 4 : ajout enregistré mais réponse perdue, le nouvel essai le reconnaît', async () => {
    const api = mockApi({
      'GET /conventions': (_c, n) => json(200, n === 1 ? overview() : overview({ data: [agreement(12, 2, { remark: 'Stage' }), agreement(11, 1)] })),
      'POST /conventions': (_c, n) => {
        if (n === 1) throw new TypeError('coupure')
        return conflict('agreement_exists', 'Une convention existe déjà pour cette entreprise.')
      },
    })
    open()
    await screen.findByLabelText('Entreprise')
    type(company(), '2')
    type(remark(), 'Stage')
    click('Enregistrer')
    expect(await screen.findByRole('alert')).toHaveTextContent('Connexion au serveur impossible')
    click('Enregistrer')
    expect(await screen.findByText('Convention de Nova Démo déjà enregistrée.')).toBeInTheDocument()
    expect([company().value, remark().value]).toEqual(['', ''])
    expect(screen.queryByRole('button', { name: 'Modifier la convention' })).not.toBeInTheDocument()
    expect(api.count('POST /conventions')).toBe(2)
  })

  it('constat 5 : sur téléphone, refus puis relecture en échec restent dans le formulaire', async () => {
    wide = false
    mockApi({
      'GET /conventions': (_c, n) => (n === 1 ? json(200, overview()) : n === 2 ? json(500, { message: 'Erreur' }) : json(200, overview({ event: { id: 1, name: 'JobDating 2026/2027', date: '2026-12-25', editable: false } }))),
      'POST /conventions': () => conflict('event_archived', 'Cet événement est archivé : désarchivez-le pour le modifier.'),
    })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter une convention' }))
    type(company(), '2')
    type(remark(), 'À garder')
    click('Enregistrer')
    const dialog = within(screen.getByRole('dialog'))
    await waitFor(() => expect(dialog.getByRole('alert')).toHaveTextContent('Cet événement est archivé'))
    const retry = await dialog.findByRole('button', { name: 'Actualiser la liste' })
    expect(remark().value).toBe('À garder')
    await waitFor(() => expect(company()).toHaveFocus())
    fireEvent.click(retry)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('alert')).toHaveTextContent('Cet événement est archivé')
    expect(within(screen.getByRole('region', { name: 'Saisie non enregistrée' })).getByText('À garder')).toBeInTheDocument()
  })

  it('coupure pendant un changement d’événement : motif annoncé pour l’ancien, formulaire du nouveau intact', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const read = held()
    let fail: (e: Error) => void = () => undefined
    mockApi({
      'GET /conventions': (_c, n) => (n === 1 ? json(200, overview()) : read.promise),
      'POST /conventions': () => new Promise<Response>((_ok, ko) => { fail = ko }),
    })
    open()
    await screen.findByLabelText('Entreprise')
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    type(company(), '2')
    type(remark(), 'Pour A')
    click('Enregistrer')
    await read.answer(json(200, overview({ event: eventB, data: [] })))
    await screen.findByText(/JobDating 2027\/2028/)
    await act(async () => fail(new TypeError('coupure')))
    expect(await screen.findByText(/JobDating 2026\/2027 : Connexion au serveur impossible/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Saisie non enregistrée' })).getByText('Pour A')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Ajouter une convention' })).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('refus « opération en cours » : motif exact, jamais « modifiée entre-temps »', async () => {
    mockApi({ 'GET /conventions': () => json(200, overview()), 'PATCH /conventions/11': () => conflict('event_busy', 'Une autre opération est en cours sur cet événement : réessayez.') })
    open()
    await screen.findByLabelText('Entreprise')
    click('Corriger la convention de Acmé Fictive')
    type(remark(), 'Ma version')
    click('Enregistrer')
    await waitFor(() => expect(saveButton()).toBeEnabled())
    expect(screen.getByRole('alert')).toHaveTextContent('Une autre opération est en cours')
    expect(screen.queryByText(/entre-temps/)).not.toBeInTheDocument()
    expect(remark().value).toBe('Ma version')
  })

  it('saisie modifiée après un refus sans relecture : jamais remplacée par l’ancienne', async () => {
    const api = mockApi({
      'GET /conventions': (_c, n) => (n === 1 ? json(200, overview()) : n === 2 ? json(500, { message: 'Erreur' }) : json(200, overview({ data: [agreement(11, 1, { revision: 2, remark: 'Autre' })] }))),
      'PATCH /conventions/11': () => conflict('agreement_changed', 'Cette convention a été modifiée entre-temps.'),
    })
    open()
    await screen.findByLabelText('Entreprise')
    click('Corriger la convention de Acmé Fictive')
    type(remark(), 'Première')
    click('Enregistrer')
    await screen.findByRole('button', { name: 'Actualiser la liste' })
    type(remark(), 'Seconde')
    expect(screen.queryByRole('button', { name: 'Actualiser la liste' })).not.toBeInTheDocument()
    click('Enregistrer')
    await screen.findByText(/Version actuelle/)
    expect(remark().value).toBe('Seconde')
    expect(api.last('PATCH /conventions/11')).toMatchObject({ remark: 'Seconde' })
  })

  it('deux saisies d’un événement remplacé (ajout et recréation) reviennent toutes les deux', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const api = mockApi({
      'GET /conventions': (_c, n) => json(200, n === 1 ? overview() : n === 3 ? overview({ event: eventB, data: [] }) : overview({ data: [] })),
      'PATCH /conventions/11': () => json(404, { message: 'Introuvable' }),
      'POST /conventions': () => conflict('event_not_current', 'L’événement courant a changé : actualisez la page.'),
    })
    open()
    await screen.findByLabelText('Entreprise')
    type(company(), '2')
    type(remark(), 'Ajout')
    click('Corriger la convention de Acmé Fictive')
    type(remark(), 'Recréation')
    click('Enregistrer')
    await screen.findByText(/supprimée entre-temps/)
    await waitFor(() => expect(saveButton()).toBeEnabled())
    click('Enregistrer')
    await waitFor(() => expect(screen.getAllByRole('region', { name: 'Saisie non enregistrée' })).toHaveLength(2))
    act(() => (document.activeElement as HTMLElement).blur())
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000) })
    await waitFor(() => expect(api.count('GET /conventions')).toBe(4))
    await waitFor(() => expect(remark().value).toBe('Recréation'))
    click('Annuler')
    expect(remark().value).toBe('Ajout')
  })
})
