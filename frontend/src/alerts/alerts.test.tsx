import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser, RoleName } from '../auth/types'
import { AUTO_REFRESH_MS } from '../lib/autoRefresh'
import { addressFrom, alertsUrl, keepAttempt, readAttempt, stateFrom, type AlertBoard, type AlertSettings, type CompanyAlert, type LearnerAlert } from './api'

/** Alertes (NOTIF-02, STAT-06, T-42 ; DECISIONS 23/12). Données fictives uniquement. */
const PERMISSIONS: Partial<Record<RoleName, string[]>> = {
  administrateur: ['dashboard.global', 'notifications.send', 'alerts.notify', 'alerts.settings'],
  cme: ['dashboard.global', 'notifications.send', 'alerts.notify'],
  direction: ['dashboard.global'],
}
const user = (role: RoleName): CurrentUser => ({
  id: 1, first_name: 'Compte', last_name: 'Fictif', email: null, username: 'fictif', role, role_label: role, permissions: PERMISSIONS[role] ?? [], home: role === 'entreprise' ? '/entreprise' : '/pilotage',
})
const settings = (extra: Partial<AlertSettings> = {}): AlertSettings => ({
  enabled: true, every_hours: 2, start_hour: 8, end_hour: 18, notify_below: 1, few_passages_below: 3, low_level: 2, rejected_rate: 75, to_evaluate_from: 5, company_passages_below: 3,
  min_leveled: 2, min_decisions: 3, hours: [8, 10, 12, 14, 16, 18], ...extra,
})
const LISTS = { sans_passage: 12, peu_de_passages: 47, faiblement_evalues: 4, souvent_non_adequats: 6, sous_seuil: 12, entreprises_a_relancer: 3, entreprises_peu_actives: 0 }
const board = (extra: Partial<AlertBoard> = {}): AlertBoard => ({
  event: { id: 7, name: 'JobDating fictif', date: '2026-12-22' }, phase: 'day', settings: settings(), counts: { lists: LISTS, learners: 224, companies: 30 },
  last_check: { at: '2026-12-22T14:00:00+00:00', outcome: 'sent', learners: 12 }, next_check_at: '2026-12-22T16:00:00+00:00', ...extra,
})
const learner = (id: number, extra: Partial<LearnerAlert> = {}): LearnerAlert => ({ id, first_name: `Prénom ${id}`, last_name: `Fictif-${id}`, campus: 'Campus Nord', filiere: 'JAV', passages: 0, average: null, decisions: 0, rejected: 0, account: 'actif', ...extra })
const company = (id: number, extra: Partial<CompanyAlert> = {}): CompanyAlert => ({ id, name: `Entreprise fictive ${id}`, floor: '1', table: 'T4', passages: 6, to_evaluate: 5, ...extra })

const PENDING = '11111111-1111-4111-8111-111111111111'
const KEY = 'jobdating.alerte-en-attente.1'
const preview = (extra = {}) => ({ learners: 12, recipients: 5, event_id: 7, below: 1, ...extra })
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
interface Call { key: string; path: string; query: URLSearchParams; body?: Record<string, unknown> }
type Handler = (call: Call, n: number) => Response | Promise<Response>

const READ = 'GET /alerts'
const PREVIEW = 'GET /alerts/notify-preview'
const NOTIFY = 'POST /alerts/notify'
const SAVE = 'PUT /alerts/settings'
const COUNT = 'GET /notifications/recipients-count'
const WRITE = 'POST /notifications'

/** Réponse de la page pour la liste demandée. */
const listed = (call: Call, extra: Partial<AlertBoard> & { rows?: unknown[]; list?: string } = {}) => {
  const list = call.query.get('list')
  return json(200, { ...board(), ...(list ? { list: list === 'sous_seuil' ? 'sans_passage' : list, rows: list.startsWith('entreprises') ? [company(1), company(2)] : [learner(1), learner(2, { account: 'desactive' })], campuses: [{ id: 1, label: 'Campus Nord' }, { id: 2, label: 'Campus Sud' }], filieres: [{ id: 5, label: 'JAV' }] } : {}), ...extra })
}

function mockApi(role: RoleName, routes: Record<string, Handler> = {}) {
  const calls: Call[] = []
  const all: Record<string, Handler> = {
    [READ]: (call) => listed(call),
    [PREVIEW]: () => json(200, preview()),
    [NOTIFY]: () => json(201, { data: { id: 1, recipients_count: 4 } }),
    [SAVE]: () => json(200, { data: settings() }),
    [COUNT]: () => json(200, { count: 11 }),
    [WRITE]: () => json(201, { data: { id: 2, recipients_count: 10 } }),
    'GET /notifications/unread-count': () => json(200, { unread: 0 }),
    ...routes,
  }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.startsWith('/sanctum')) return json(204)
    if (url === '/api/v1/me') return json(200, { data: user(role) })
    const [path, query] = url.replace('/api/v1', '').split('?')
    const call: Call = { key: `${init?.method ?? 'GET'} ${path}`, path, query: new URLSearchParams(query), body: init?.body ? JSON.parse(String(init.body)) : undefined }
    calls.push(call)
    const handler = all[call.key]
    if (!handler) return new Promise<Response>(() => {})
    return handler(call, calls.filter((c) => c.key === call.key).length)
  }))
  return { of: (key: string) => calls.filter((c) => c.key === key) }
}

function open(entry = '/alertes') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
  const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: [entry] })
  render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>)
  return router
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const dialog = () => within(screen.getByRole('dialog'))
const rows = () => screen.getAllByRole('rowheader').map((r) => r.textContent)
const failure = () => Promise.reject(new TypeError('Réseau fictif coupé'))

beforeEach(() => {
  document.cookie = 'JOBDATING-XSRF=fictif'
})
afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('adresse des alertes', () => {
  it('liste et filtres relus depuis l’adresse ; valeurs inconnues ignorées', () => {
    const state = { list: 'peu_de_passages', campuses: ['1', '2'], filieres: ['5'] } as const
    expect(addressFrom({ ...state, campuses: [...state.campuses], filieres: [...state.filieres] })).toBe('?liste=peu_de_passages&campus=1,2&filieres=5')
    expect(stateFrom(new URLSearchParams('liste=peu_de_passages&campus=1,2,1,x,-3&filieres=5'))).toEqual(state)
    expect(stateFrom(new URLSearchParams('liste=inconnue')).list).toBe('sans_passage')
  })

  it('entreprises : campus et filière jamais envoyés', () => {
    expect(alertsUrl({ list: 'entreprises_a_relancer', campuses: ['1'], filieres: [] })).toBe('/alerts?list=entreprises_a_relancer')
    expect(decodeURIComponent(alertsUrl({ list: 'sans_passage', campuses: ['1'], filieres: ['5'] }))).toBe('/alerts?list=sans_passage&campus_ids[]=1&filiere_ids[]=5')
  })
})

describe('bloc « À surveiller » du tableau de bord', () => {
  it('six nombres, règle et lien de chaque liste', async () => {
    mockApi('direction')
    open('/pilotage')
    const block = within(await screen.findByRole('region', { name: 'À surveiller' }))
    const tile = await block.findByRole('link', { name: /12\s*Sans aucun passage\s*sur 224 apprenants/ })
    expect(tile).toHaveAttribute('href', '/alertes?liste=sans_passage')
    expect(block.getByRole('link', { name: /4\s*Faiblement évalués\s*niveau moyen sous 2 sur 4/ })).toHaveAttribute('href', '/alertes?liste=faiblement_evalues')
    expect(block.getAllByRole('listitem')).toHaveLength(6)
  })

  it('relu seul toutes les 60 secondes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const api = mockApi('cme', { [READ]: (_, n) => json(200, board({ counts: { lists: { ...LISTS, sans_passage: n === 1 ? 12 : 9 }, learners: 224, companies: 30 } })) })
    open('/pilotage')
    await screen.findByRole('link', { name: /12\s*Sans aucun passage/ })
    await act(async () => { await vi.advanceTimersByTimeAsync(AUTO_REFRESH_MS) })
    expect(await screen.findByRole('link', { name: /9\s*Sans aucun passage/ })).toBeInTheDocument()
    expect(api.of(READ)).toHaveLength(2)
  })

  it('avant le jour J : une phrase ; sans événement courant : aucun bloc', async () => {
    mockApi('cme', { [READ]: () => json(200, board({ phase: 'before', counts: null, last_check: null, next_check_at: null })) })
    open('/pilotage')
    expect(await screen.findByText('Les alertes commencent le jour de l’événement.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Sans aucun passage/ })).toBeNull()
    cleanup()
    mockApi('cme', { [READ]: () => json(200, board({ phase: 'none', event: null, counts: null })) })
    open('/pilotage')
    await waitFor(() => expect(screen.queryByRole('region', { name: 'À surveiller' })).toBeNull())
  })

  it('échec : signalé, puis réessai', async () => {
    mockApi('cme', { [READ]: (_, n) => (n === 1 ? json(500, { message: 'x' }) : json(200, board())) })
    open('/pilotage')
    expect(await screen.findByText('Les alertes n’ont pas pu être chargées.')).toBeInTheDocument()
    click('Réessayer')
    expect(await screen.findByRole('link', { name: /12\s*Sans aucun passage/ })).toBeInTheDocument()
    expect(screen.queryByText('Les alertes n’ont pas pu être chargées.')).toBeNull()
  })
})

describe('page « Alertes »', () => {
  it('liste, règle, compte désactivé signalé, dernière et prochaine vérification', async () => {
    mockApi('cme')
    open()
    expect(await screen.findByText('Fictif-1 Prénom 1')).toBeInTheDocument()
    expect(rows()).toEqual(['Fictif-1 Prénom 1', 'Fictif-2 Prénom 2Compte désactivé'])
    expect(screen.getByText('Apprenants inscrits qui n’ont encore rencontré aucune entreprise.')).toBeInTheDocument()
    expect(screen.getByText(/Dernière vérification .*14:00 : 12 apprenants, équipe prévenue\. Prochaine .*16:00\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Alertes' })).toHaveAttribute('aria-current', 'page')
  })

  it('autre liste : adresse, demande au serveur, colonnes ; jamais les lignes de l’ancienne liste', async () => {
    let answer: (r: Response) => void = () => {}
    const api = mockApi('cme', { [READ]: (call) => (call.query.get('list') === 'souvent_non_adequats' ? new Promise((resolve) => { answer = resolve }) : listed(call)) })
    const router = open()
    await screen.findByText('Fictif-1 Prénom 1')
    click(/Souvent « Non adéquat »/)
    expect(await screen.findByRole('status', { name: 'Chargement de la liste…' })).toBeInTheDocument()
    expect(screen.queryByText('Fictif-1 Prénom 1')).toBeNull()
    expect(screen.getByRole('button', { name: /Souvent « Non adéquat »\s*6/ })).toHaveAttribute('aria-pressed', 'true')
    await act(async () => answer(json(200, { ...board(), list: 'souvent_non_adequats', rows: [learner(9, { rejected: 3, decisions: 4, passages: 4 })], campuses: [], filieres: [] })))
    expect(await screen.findByText('3 sur 4')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?liste=souvent_non_adequats')
    expect(api.of(READ)).toHaveLength(2)
  })

  it('niveau moyen avec une virgule ; entreprises avec emplacement et sans filtre', async () => {
    mockApi('cme', { [READ]: (call) => (call.query.get('list') === 'faiblement_evalues' ? listed(call, { rows: [learner(3, { average: 1.8 })] }) : listed(call)) })
    open('/alertes?liste=faiblement_evalues')
    expect(await screen.findByText('1,8 / 4')).toBeInTheDocument()
    click(/Entreprises à relancer/)
    expect((await screen.findAllByText('Étage 1, table T4'))).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /^Campus/ })).toBeNull()
  })

  it('filtre campus : gardé dans l’adresse et envoyé ; relecture automatique avec le même filtre', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const api = mockApi('cme')
    const router = open()
    await screen.findByText('Fictif-1 Prénom 1')
    click(/^Campus/)
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Campus Sud' }))
    await waitFor(() => expect(router.state.location.search).toBe('?liste=sans_passage&campus=2'))
    await waitFor(() => expect(api.of(READ)).toHaveLength(2))
    await act(async () => { await vi.advanceTimersByTimeAsync(AUTO_REFRESH_MS) })
    await waitFor(() => expect(api.of(READ)).toHaveLength(3))
    expect(api.of(READ)[2].query.getAll('campus_ids[]')).toEqual(['2'])
  })

  it('liste ouverte par une notification : seuil d’une alerte connue, ou liste à part', async () => {
    mockApi('cme')
    open('/alertes?liste=sous_seuil')
    await screen.findByText('Fictif-1 Prénom 1')
    expect(screen.getByRole('button', { name: /Sans aucun passage\s*12/ })).toHaveAttribute('aria-pressed', 'true')
    cleanup()
    mockApi('cme', { [READ]: (call) => listed(call, { list: 'sous_seuil', settings: settings({ notify_below: 2 }) }) })
    open('/alertes?liste=sous_seuil')
    expect(await screen.findByRole('button', { name: /Moins de 2 passages\s*12/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: 'Écrire à ces apprenants' })).toBeNull()
  })

  it('alerte d’un autre événement : signalée, sans les apprenants de l’événement courant', async () => {
    mockApi('cme')
    const router = open('/alertes?liste=sous_seuil&evenement=3')
    expect(await screen.findByText('Cette alerte concerne un autre événement.')).toBeInTheDocument()
    expect(screen.queryByText('Fictif-1 Prénom 1')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Liste affichée' })).toBeNull()
    click('Voir l’événement courant')
    expect(await screen.findByText('Fictif-1 Prénom 1')).toBeInTheDocument()
    expect(router.state.location.search).not.toContain('evenement')
    cleanup()
    mockApi('cme')
    open('/alertes?liste=sous_seuil&evenement=7')
    expect(await screen.findByText('Fictif-1 Prénom 1')).toBeInTheDocument()
    expect(screen.queryByText('Cette alerte concerne un autre événement.')).toBeNull()
  })

  it('plus de 50 lignes : la suite sur demande, avec le focus', async () => {
    mockApi('cme', { [READ]: (call) => listed(call, { rows: Array.from({ length: 53 }, (_, i) => learner(i + 1)) }) })
    open()
    await screen.findByText('53 apprenants')
    expect(rows()).toHaveLength(50)
    click('Afficher les 3 suivants')
    expect(rows()).toHaveLength(53)
    expect(screen.getAllByRole('rowheader')[50]).toHaveFocus()
  })

  it('aucune ligne : phrase claire, avec rappel des filtres', async () => {
    mockApi('cme', { [READ]: (call) => listed(call, { rows: [] }) })
    open('/alertes?liste=sans_passage&campus=1')
    expect(await screen.findByText('Aucun apprenant concerné')).toBeInTheDocument()
    expect(screen.getByText(/Avec les filtres choisis/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Écrire à ces apprenants' })).toBeNull()
  })

  it.each([
    ['administrateur', true, true, true],
    ['cme', true, true, false],
    ['direction', false, false, false],
  ] as [RoleName, boolean, boolean, boolean][])('%s : boutons selon le rôle', async (role, notify, write, set) => {
    mockApi(role)
    open()
    await screen.findByText('Fictif-1 Prénom 1')
    expect(screen.queryByRole('button', { name: 'Vérifier et prévenir l’équipe' }) !== null).toBe(notify)
    expect(screen.queryByRole('button', { name: 'Écrire à ces apprenants' }) !== null).toBe(write)
    expect(screen.queryByRole('button', { name: 'Réglages' }) !== null).toBe(set)
    expect(screen.queryByText('Lecture seule') !== null).toBe(role === 'direction')
  })

  it('entreprise : renvoyée à son accueil, aucune lecture des alertes', async () => {
    const api = mockApi('entreprise')
    const router = open()
    await waitFor(() => expect(router.state.location.pathname).toBe('/entreprise'))
    expect(api.of(READ)).toHaveLength(0)
  })

  it('avant et après l’événement', async () => {
    mockApi('administrateur', { [READ]: (call) => listed(call, { phase: 'before', counts: null, rows: [] }) })
    open()
    expect(await screen.findByText('JobDating fictif : 22/12/2026')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Liste affichée' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Réglages' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Vérifier et prévenir l’équipe' })).toBeNull()
    cleanup()
    mockApi('cme', { [READ]: (call) => listed(call, { phase: 'after', next_check_at: null }) })
    open()
    await screen.findByText('Fictif-1 Prénom 1')
    expect(screen.queryByRole('button', { name: 'Vérifier et prévenir l’équipe' })).toBeNull()
    expect(screen.queryByText(/Prochaine|Plus de vérification/)).toBeNull()
  })

  it('premier chargement en échec, puis réessai ; échec suivant : dernière liste gardée', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mockApi('cme', { [READ]: (call, n) => (n === 2 ? listed(call) : json(503, { message: 'Service fictif arrêté' })) })
    open()
    expect(await screen.findByText('Service fictif arrêté')).toBeInTheDocument()
    click('Réessayer')
    await screen.findByText('Fictif-1 Prénom 1')
    await act(async () => { await vi.advanceTimersByTimeAsync(AUTO_REFRESH_MS) })
    expect(await screen.findByText(/vous voyez les dernières alertes chargées/)).toBeInTheDocument()
    expect(screen.getByText('Fictif-1 Prénom 1')).toBeInTheDocument()
  })
})

describe('prévenir l’équipe', () => {
  const ready = async () => {
    open()
    await screen.findByText('Fictif-1 Prénom 1')
    click('Vérifier et prévenir l’équipe')
  }

  it('nombres montrés, un seul envoi pour deux clics, puis nombre réel', async () => {
    const api = mockApi('cme')
    await ready()
    expect(await dialog().findByText(/n’ont encore aucun passage/)).toHaveTextContent('12 apprenants n’ont encore aucun passage.')
    expect(dialog().getByText(/sera envoyé à 5 personnes/)).toBeInTheDocument()
    const send = dialog().getByRole('button', { name: 'Envoyer' })
    // Deux clics avant que l'écran ait le temps de désactiver le bouton.
    act(() => {
      send.click()
      send.click()
    })
    expect(await screen.findByText('Message envoyé à 4 personnes.')).toBeInTheDocument()
    expect(api.of(NOTIFY)).toHaveLength(1)
    expect(api.of(NOTIFY)[0].body).toMatchObject({ event_id: 7, below: 1 })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(sessionStorage).toHaveLength(0)
    await waitFor(() => expect(api.of(READ)).toHaveLength(2))
  })

  it('réponse perdue : même envoi repris, même après fermeture ; nouvel envoi ensuite', async () => {
    const api = mockApi('cme', { [NOTIFY]: (_, n) => (n === 1 ? failure() : json(200, { data: { id: 1, recipients_count: 4 } })) })
    await ready()
    fireEvent.click(await dialog().findByRole('button', { name: 'Envoyer' }))
    expect(await dialog().findByText(/peut-être déjà parti/)).toBeInTheDocument()
    fireEvent.click(dialog().getByRole('button', { name: 'Fermer' }))
    // Tant que cet envoi n'est pas confirmé, aucun nouvel envoi n'est proposé.
    expect(screen.queryByRole('button', { name: 'Vérifier et prévenir l’équipe' })).toBeNull()
    click('Reprendre cet envoi')
    fireEvent.click(dialog().getByRole('button', { name: 'Reprendre cet envoi' }))
    await screen.findByText('Message envoyé à 4 personnes.')
    click('Vérifier et prévenir l’équipe')
    fireEvent.click(await dialog().findByRole('button', { name: 'Envoyer' }))
    await waitFor(() => expect(api.of(NOTIFY)).toHaveLength(3))
    const attempts = api.of(NOTIFY).map((c) => c.body?.attempt_id)
    expect(attempts[1]).toBe(attempts[0])
    expect(attempts[2]).not.toBe(attempts[0])
  })

  it.each([
    ['réponse perdue', () => failure()],
    ['demande encore en route', () => new Promise<Response>(() => {})],
  ] as [string, () => Promise<Response>][])('page rechargée, %s : même envoi repris sans aperçu, même hors du jour J', async (_, first) => {
    const api = mockApi('cme', { [NOTIFY]: (__, n) => (n === 1 ? first() : json(200, { data: { id: 1, recipients_count: 4 } })) })
    await ready()
    fireEvent.click(await dialog().findByRole('button', { name: 'Envoyer' }))
    await waitFor(() => expect(api.of(NOTIFY)).toHaveLength(1))
    cleanup()

    const after = mockApi('cme', { [READ]: (call) => listed(call, { phase: 'after', rows: [] }), [NOTIFY]: () => json(200, { data: { id: 1, recipients_count: 4 } }) })
    open()
    expect(await screen.findByText(/peut-être déjà parti/)).toBeInTheDocument()
    await screen.findByText('Aucun apprenant concerné')
    click('Reprendre cet envoi')
    fireEvent.click(dialog().getByRole('button', { name: 'Reprendre cet envoi' }))
    expect(await screen.findByText('Message envoyé à 4 personnes.')).toBeInTheDocument()
    expect(after.of(NOTIFY)[0].body).toEqual(api.of(NOTIFY)[0].body)
    expect(after.of(PREVIEW)).toHaveLength(0)
    expect(screen.queryByText(/peut-être déjà parti/)).toBeNull()
    expect(sessionStorage).toHaveLength(0)
  })

  it('reprise refusée : 409 prouve que rien n’est parti ; un autre refus garde l’envoi', async () => {
    sessionStorage.setItem('jobdating.alerte-en-attente.1', JSON.stringify({ id: PENDING, event_id: 7, below: 1 }))
    const api = mockApi('cme', { [NOTIFY]: (_, n) => (n === 1 ? json(429, { message: 'Refus fictif' }) : json(409, { message: 'Aucun apprenant fictif', code: 'alert_nobody' })) })
    open()
    await screen.findByText('Fictif-1 Prénom 1')
    click('Reprendre cet envoi')
    fireEvent.click(dialog().getByRole('button', { name: 'Reprendre cet envoi' }))
    expect(await dialog().findByText(/Refus fictif.*peut-être déjà parti/)).toBeInTheDocument()
    expect(sessionStorage).toHaveLength(1)
    fireEvent.click(dialog().getByRole('button', { name: 'Reprendre cet envoi' }))
    expect(await dialog().findByText('Aucun apprenant fictif')).toBeInTheDocument()
    expect(sessionStorage).toHaveLength(0)
    expect(api.of(NOTIFY).map((c) => c.body?.attempt_id)).toEqual([PENDING, PENDING])
    // Nouvel envoi de nouveau possible.
    fireEvent.click(dialog().getByRole('button', { name: 'Réessayer' }))
    expect(await dialog().findByRole('button', { name: 'Envoyer' })).toBeEnabled()
  })

  it('envoi en attente d’un autre compte, ou illisible : ignoré', async () => {
    keepAttempt(2, { id: PENDING, event_id: 7, below: 1 })
    expect([readAttempt(2)?.id, readAttempt(1)]).toEqual([PENDING, null])
    sessionStorage.setItem('jobdating.alerte-en-attente.1', '{"id":')
    mockApi('cme')
    await ready()
    expect(screen.queryByText(/peut-être déjà parti/)).toBeNull()
    expect(await dialog().findByRole('button', { name: 'Envoyer' })).toBeEnabled()
  })

  it.each([
    ['identifiant invalide', { id: 'abc', event_id: 7, below: 1 }],
    ['événement invalide', { id: PENDING, event_id: 0, below: 1 }],
    ['seuil invalide', { id: PENDING, event_id: 7, below: -1 }],
  ])('envoi gardé abîmé (%s) : ignoré, nouvel envoi possible', async (_, value) => {
    sessionStorage.setItem(KEY, JSON.stringify(value))
    mockApi('cme')
    await ready()
    expect(await dialog().findByRole('button', { name: 'Envoyer' })).toBeEnabled()
  })

  it('navigateur qui refuse de garder l’envoi : rien n’est envoyé, puis réessai', async () => {
    const api = mockApi('cme')
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Refus fictif', 'QuotaExceededError') })
    await ready()
    fireEvent.click(await dialog().findByRole('button', { name: 'Envoyer' }))
    expect(await dialog().findByText(/refuse de garder cet envoi en mémoire : rien n’a été envoyé/)).toBeInTheDocument()
    expect(screen.queryByText(/peut-être déjà parti/)).toBeNull()
    expect(api.of(NOTIFY)).toHaveLength(0)
    refuse.mockRestore()
    fireEvent.click(dialog().getByRole('button', { name: 'Envoyer' }))
    expect(await screen.findByText('Message envoyé à 4 personnes.')).toBeInTheDocument()
    expect(api.of(NOTIFY)).toHaveLength(1)
  })

  it('navigateur qui garde l’envoi sans pouvoir le relire : rien n’est envoyé, rien à reprendre ensuite', async () => {
    const api = mockApi('cme')
    await ready()
    await dialog().findByRole('button', { name: 'Envoyer' })
    const refuse = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Refus fictif', 'SecurityError') })
    fireEvent.click(dialog().getByRole('button', { name: 'Envoyer' }))
    expect(await dialog().findByText(/refuse de garder cet envoi en mémoire : rien n’a été envoyé/)).toBeInTheDocument()
    refuse.mockRestore()
    expect(api.of(NOTIFY)).toHaveLength(0)
    expect(sessionStorage).toHaveLength(0)
  })

  it.each([
    ['sans données', {}],
    ['vide', null],
    ['sans nombre', { data: { id: 1 } }],
  ])('réponse de succès incomplète (%s) : envoi gardé, repris avec le même identifiant', async (_, body) => {
    const api = mockApi('cme', { [NOTIFY]: (_call, n) => (n === 1 ? json(201, body) : json(200, { data: { id: 1, recipients_count: 4 } })) })
    await ready()
    fireEvent.click(await dialog().findByRole('button', { name: 'Envoyer' }))
    expect(await dialog().findByText(/peut-être déjà parti/)).toBeInTheDocument()
    expect(readAttempt(1)?.id).toBe(api.of(NOTIFY)[0].body?.attempt_id)
    fireEvent.click(await dialog().findByRole('button', { name: 'Reprendre cet envoi' }))
    expect(await screen.findByText('Message envoyé à 4 personnes.')).toBeInTheDocument()
    expect(api.of(NOTIFY)[1].body).toEqual(api.of(NOTIFY)[0].body)
    expect(sessionStorage).toHaveLength(0)
  })

  it('page restée sur l’ancien événement : aucun envoi avant une actualisation réussie', async () => {
    let page: 'ancienne' | 'panne' | 'nouvelle' = 'ancienne'
    const api = mockApi('cme', {
      [READ]: (call) => (page === 'panne' ? json(503, { message: 'Service fictif arrêté' }) : listed(call, page === 'nouvelle' ? { event: { id: 8, name: 'JobDating suivant', date: '2026-12-23' } } : {})),
      [PREVIEW]: () => json(200, preview({ event_id: 8, learners: 33 })),
    })
    open()
    await screen.findByRole('button', { name: 'Vérifier et prévenir l’équipe' })
    page = 'panne'
    click('Vérifier et prévenir l’équipe')
    expect(await dialog().findByText(/affiche un autre événement/)).toBeInTheDocument()
    expect(dialog().queryByText('33 apprenants')).toBeNull()
    expect(dialog().queryByRole('button', { name: 'Envoyer' })).toBeNull()
    const read = api.of(READ).length
    fireEvent.click(dialog().getByRole('button', { name: 'Actualiser' }))
    await waitFor(() => expect(api.of(READ).length).toBeGreaterThan(read))
    page = 'nouvelle'
    fireEvent.click(await dialog().findByRole('button', { name: 'Actualiser' }))
    expect(await dialog().findByRole('button', { name: 'Envoyer' })).toBeEnabled()
    expect(dialog().getByText('33 apprenants')).toBeInTheDocument()
    expect(screen.getByText(/JobDating suivant/)).toBeInTheDocument()
    expect(api.of(NOTIFY)).toHaveLength(0)
    fireEvent.click(dialog().getByRole('button', { name: 'Envoyer' }))
    expect(await screen.findByText('Message envoyé à 4 personnes.')).toBeInTheDocument()
    expect(api.of(NOTIFY)[0].body).toMatchObject({ event_id: 8, below: 1 })
  })

  it.each([
    ['envoi retrouvé', 200, { data: { id: 1, recipients_count: 4 } }, 'Message envoyé à 4 personnes.'],
    ['envoi refusé', 409, { message: 'Refus fictif', code: 'alert_not_today' }, 'Refus fictif'],
  ] as const)('page en panne : reprise possible quand même, %s', async (_, status, body, text) => {
    sessionStorage.setItem(KEY, JSON.stringify({ id: PENDING, event_id: 7, below: 1 }))
    const api = mockApi('cme', { [READ]: () => json(503, { message: 'Service fictif arrêté' }), [NOTIFY]: () => json(status, body) })
    open()
    await screen.findByText('Service fictif arrêté')
    click('Reprendre cet envoi')
    fireEvent.click(dialog().getByRole('button', { name: 'Reprendre cet envoi' }))
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(api.of(NOTIFY)[0].body).toEqual({ attempt_id: PENDING, event_id: 7, below: 1 })
    expect(sessionStorage).toHaveLength(0)
    if (status === 409) expect(dialog().getAllByRole('button')).toHaveLength(1)
  })

  it('alerte d’un autre événement : aucun nouvel envoi, même après une reprise refusée', async () => {
    sessionStorage.setItem(KEY, JSON.stringify({ id: PENDING, event_id: 3, below: 1 }))
    const api = mockApi('cme', { [NOTIFY]: () => json(409, { message: 'Événement fictif changé', code: 'alert_changed' }) })
    open('/alertes?liste=sous_seuil&evenement=3')
    await screen.findByText('Cette alerte concerne un autre événement.')
    click('Reprendre cet envoi')
    fireEvent.click(dialog().getByRole('button', { name: 'Reprendre cet envoi' }))
    expect(await dialog().findByText('Événement fictif changé')).toBeInTheDocument()
    await waitFor(() => expect(dialog().getByRole('button', { name: 'Fermer' })).toBeEnabled())
    expect(dialog().getAllByRole('button')).toHaveLength(1)
    expect(api.of(PREVIEW)).toHaveLength(0)
    fireEvent.click(dialog().getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByRole('button', { name: 'Vérifier et prévenir l’équipe' })).toBeNull()
    click('Voir l’événement courant')
    expect(await screen.findByRole('button', { name: 'Vérifier et prévenir l’équipe' })).toBeInTheDocument()
  })

  it('seuil changé depuis l’aperçu : nouveaux nombres, nouvelle confirmation avec un autre envoi', async () => {
    const api = mockApi('cme', {
      [PREVIEW]: (_, n) => json(200, n === 1 ? preview() : preview({ learners: 20, below: 2 })),
      [NOTIFY]: (_, n) => (n === 1 ? json(409, { message: 'Le seuil fictif a changé.', code: 'alert_changed' }) : json(201, { data: { id: 1, recipients_count: 4 } })),
    })
    await ready()
    fireEvent.click(await dialog().findByRole('button', { name: 'Envoyer' }))
    expect(await dialog().findByText(/ont moins de 2 passages/)).toHaveTextContent('20 apprenants ont moins de 2 passages.')
    expect(dialog().getByText('Le seuil fictif a changé.')).toBeInTheDocument()
    expect(api.of(NOTIFY)).toHaveLength(1)
    fireEvent.click(dialog().getByRole('button', { name: 'Envoyer' }))
    await screen.findByText('Message envoyé à 4 personnes.')
    const [first, second] = api.of(NOTIFY).map((c) => c.body)
    expect([first?.below, second?.below]).toEqual([1, 2])
    expect(second?.attempt_id).not.toBe(first?.attempt_id)
  })

  it('personne sous le seuil, ou personne à prévenir : aucun bouton d’envoi', async () => {
    mockApi('cme', { [PREVIEW]: (_, n) => json(200, preview(n === 1 ? { learners: 0 } : { learners: 1, recipients: 0 })) })
    await ready()
    expect(await dialog().findByText(/Aucun apprenant sous le seuil/)).toBeInTheDocument()
    expect(dialog().queryByRole('button', { name: 'Envoyer' })).toBeNull()
    fireEvent.click(dialog().getByRole('button', { name: 'Fermer' }))
    click('Vérifier et prévenir l’équipe')
    expect(await dialog().findByText('Aucun autre compte administrateur ou CME à prévenir.')).toBeInTheDocument()
    expect(dialog().queryByRole('button', { name: 'Envoyer' })).toBeNull()
  })

  it('refus du serveur : raison affichée, page relue ; aperçu en échec : réessai', async () => {
    const api = mockApi('cme', {
      [NOTIFY]: () => json(409, { message: 'Aucun apprenant sous le seuil : aucun message envoyé.', code: 'alert_nobody' }),
      [PREVIEW]: (_, n) => (n === 1 ? json(500, { message: 'Panne fictive' }) : json(200, preview({ learners: 1, recipients: 2 }))),
    })
    await ready()
    expect(await dialog().findByText('Panne fictive')).toBeInTheDocument()
    fireEvent.click(dialog().getByRole('button', { name: 'Réessayer' }))
    fireEvent.click(await dialog().findByRole('button', { name: 'Envoyer' }))
    expect(await dialog().findByText('Aucun apprenant sous le seuil : aucun message envoyé.')).toBeInTheDocument()
    expect(dialog().queryByRole('button', { name: 'Envoyer' })).toBeNull()
    await waitFor(() => expect(api.of(READ)).toHaveLength(2))
  })
})

describe('écrire aux apprenants d’une liste', () => {
  it('destinataires fixés par la liste et les filtres, sans choix possible', async () => {
    const api = mockApi('cme')
    open('/alertes?liste=peu_de_passages&campus=2&filieres=5')
    await screen.findByText('Fictif-1 Prénom 1')
    click('Écrire à ces apprenants')
    expect(dialog().getByText('Peu de passages · Campus Sud · JAV')).toBeInTheDocument()
    expect(dialog().queryByRole('combobox')).toBeNull()
    fireEvent.change(dialog().getByLabelText('Titre'), { target: { value: 'Titre fictif' } })
    fireEvent.change(dialog().getByLabelText('Message'), { target: { value: 'Texte fictif' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Continuer' }))
    await screen.findByRole('heading', { name: 'Envoyer à 11 personnes ?' })
    expect(Object.fromEntries(api.of(COUNT)[0].query)).toEqual({ target: 'alert_learners', event_id: '7', list: 'peu_de_passages', 'campus_ids[]': '2', 'filiere_ids[]': '5' })
    fireEvent.click(dialog().getByRole('button', { name: 'Envoyer' }))
    expect(await screen.findByText('Message envoyé à 10 personnes.')).toBeInTheDocument()
    expect(api.of(WRITE)[0].body).toMatchObject({ target: 'alert_learners', event_id: 7, list: 'peu_de_passages', campus_ids: [2], filiere_ids: [5], title: 'Titre fictif' })
    expect(api.of('GET /notifications/options')).toHaveLength(0)
  })

  it('listes liées aux évaluations et aux entreprises : aucun bouton', async () => {
    mockApi('cme')
    open('/alertes?liste=faiblement_evalues')
    await screen.findByText('Fictif-1 Prénom 1')
    expect(screen.queryByRole('button', { name: 'Écrire à ces apprenants' })).toBeNull()
    click(/Entreprises à relancer/)
    await screen.findByText('Entreprise fictive 1')
    expect(screen.queryByRole('button', { name: 'Écrire à ces apprenants' })).toBeNull()
  })
})

describe('réglages', () => {
  const ready = async () => {
    open()
    await screen.findByText('Fictif-1 Prénom 1')
    click('Réglages')
  }

  it('valeurs actuelles, heures recalculées, puis enregistrement et relecture', async () => {
    const api = mockApi('administrateur')
    await ready()
    expect(dialog().getByText('Vérifications à 8 h, 10 h, 12 h, 14 h, 16 h et 18 h.')).toBeInTheDocument()
    fireEvent.change(dialog().getByLabelText('Toutes les'), { target: { value: '4' } })
    expect(dialog().getByText('Vérifications à 8 h, 12 h et 16 h.')).toBeInTheDocument()
    fireEvent.change(dialog().getByLabelText(/Faiblement évalués/), { target: { value: '2.5' } })
    fireEvent.change(dialog().getByLabelText('Peu de passages : moins de'), { target: { value: '4' } })
    fireEvent.click(dialog().getByRole('switch', { name: 'Envois automatiques' }))
    expect(dialog().getByText(/Envois suspendus/)).toBeInTheDocument()
    fireEvent.click(dialog().getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText('Réglages enregistrés.')).toBeInTheDocument()
    expect(api.of(SAVE)[0].body).toEqual({ enabled: false, every_hours: '4', start_hour: '8', end_hour: '18', notify_below: '1', few_passages_below: '4', low_level: '2.5', rejected_rate: '75', to_evaluate_from: '5', company_passages_below: '3' })
    await waitFor(() => expect(api.of(READ)).toHaveLength(2))
  })

  it('refus du serveur : erreur sous le champ, focus, saisie gardée', async () => {
    mockApi('administrateur', { [SAVE]: () => json(422, { message: 'x', errors: { end_hour: ['L’heure de fin doit être après l’heure de début.'], rejected_rate: ['Écrivez un nombre entre 10 et 100.'] } }) })
    await ready()
    fireEvent.change(dialog().getByLabelText('À'), { target: { value: '7' } })
    fireEvent.change(dialog().getByLabelText(/Souvent « Non adéquat »/), { target: { value: '500' } })
    fireEvent.click(dialog().getByRole('button', { name: 'Enregistrer' }))
    expect(await dialog().findByText('Écrivez un nombre entre 10 et 100.')).toBeInTheDocument()
    await waitFor(() => expect(dialog().getByLabelText('À')).toHaveFocus())
    expect(dialog().getByLabelText('À')).toHaveAccessibleDescription('L’heure de fin doit être après l’heure de début.')
    expect(dialog().getByLabelText(/Souvent « Non adéquat »/)).toHaveValue('500')
    fireEvent.change(dialog().getByLabelText(/Souvent « Non adéquat »/), { target: { value: '50' } })
    expect(dialog().queryByText('Écrivez un nombre entre 10 et 100.')).toBeNull()
  })

  it('aucune relecture pendant la saisie des réglages', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const api = mockApi('administrateur')
    await ready()
    await act(async () => { await vi.advanceTimersByTimeAsync(AUTO_REFRESH_MS * 2) })
    expect(api.of(READ)).toHaveLength(1)
    fireEvent.click(dialog().getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(api.of(READ)).toHaveLength(2))
  })
})
