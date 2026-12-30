import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser, RoleName } from '../auth/types'
import { AUTO_REFRESH_MS } from '../lib/autoRefresh'
import type { ReceivedNotification, ReceivedPage, SentMessage } from './api'

/** Notifications internes (T-41 ; DECISIONS 16/12 et 22/12). Données fictives uniquement. */
const HOMES: Record<RoleName, string> = { administrateur: '/pilotage', cme: '/pilotage', direction: '/pilotage', entreprise: '/entreprise', apprenant: '/ma-journee' }
const SENDERS: RoleName[] = ['administrateur', 'cme', 'entreprise']
const user = (role: RoleName): CurrentUser => ({
  id: 1, first_name: 'Compte', last_name: 'Fictif', email: null, username: 'fictif', role, role_label: role, permissions: SENDERS.includes(role) ? ['notifications.send'] : [], home: HOMES[role],
})
const received = (id: number, extra: Partial<ReceivedNotification> = {}): ReceivedNotification => ({
  id, type: 'rappel', title: `Titre ${id}`, body: `Message ${id}`, sender: 'Équipe CME', sent_at: '2026-12-22T10:42:00+00:00', read: false, link: null, event_id: null, ...extra,
})
const page = (data: ReceivedNotification[], extra: Partial<ReceivedPage> = {}): ReceivedPage => ({ data, next_before: null, ...extra })
const message = (id: number, extra: Partial<SentMessage> = {}): SentMessage => ({
  id, type: 'annonce', title: `Envoi ${id}`, body: 'Texte', sender: 'Administration', target: 'event_learners', target_role: null, recipients_count: 224, sent_at: '2026-12-22T10:42:00+00:00', ...extra,
})

const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
type Call = { key: string; path: string; body?: Record<string, unknown> }
type Handler = (call: Call, n: number) => Response | Promise<Response>

/** Réponse d'envoi : le nombre RÉEL du serveur (223), différent du nombre annoncé (224). */
const SENT = { data: { id: 1, recipients_count: 223 } }

const COUNT = 'GET /notifications/unread-count'
const LIST = 'GET /notifications'
const SEND = 'POST /notifications'
const PEOPLE = 'GET /notifications/recipients-count'
const OPTIONS = 'GET /notifications/options'

function mockApi(role: RoleName, routes: Record<string, Handler> = {}) {
  const calls: Call[] = []
  const all: Record<string, Handler> = {
    [COUNT]: () => json(200, { unread: 0 }),
    [LIST]: () => json(200, page([])),
    [OPTIONS]: () => json(200, { event: { id: 7, name: 'JobDating fictif' } }),
    [PEOPLE]: () => json(200, { count: 224 }),
    [SEND]: () => json(201, SENT),
    ...routes,
  }
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.startsWith('/sanctum')) return json(204)
    if (url === '/api/v1/me') return json(200, { data: user(role) })
    const path = url.replace('/api/v1', '')
    const call: Call = { key: `${init?.method ?? 'GET'} ${path.split('?')[0]}`, path, body: init?.body ? JSON.parse(String(init.body)) : undefined }
    calls.push(call)
    const handler = all[call.key]
    if (!handler) throw new Error(`Appel inattendu : ${call.key}`)
    return handler(call, calls.filter((c) => c.key === call.key).length)
  }))
  return { of: (key: string) => calls.filter((c) => c.key === key), others: () => calls.filter((c) => !c.path.startsWith('/notifications')) }
}

function open(entry = '/notifications') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } })
  const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: [entry] })
  render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>)
  return router
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const dialog = () => within(screen.getByRole('dialog'))
const bells = () => screen.getAllByRole('link', { name: /^Notifications/ })

async function compose(button = 'Nouveau message') {
  fireEvent.click(await screen.findByRole('button', { name: button }))
  await screen.findByRole('dialog')
}
/** Saisie complète jusqu'à la confirmation. */
async function toConfirm(target = 'event_learners') {
  await compose()
  await waitFor(() => expect(screen.getByRole('option', { name: 'Apprenants inscrits à l’événement' })).toBeEnabled())
  type('Destinataires', target)
  type('Titre', '  Stand déplacé ')
  type('Message', 'Allée fictive')
  click('Continuer')
  await screen.findByRole('button', { name: 'Envoyer' })
}

beforeEach(() => {
  document.cookie = 'JOBDATING-XSRF=fictif'
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('cloche', () => {
  it.each(['administrateur', 'cme', 'direction', 'entreprise', 'apprenant'] as RoleName[])('%s : nombre de non lues et lien', async (role) => {
    mockApi(role, { [COUNT]: () => json(200, { unread: 2 }) })
    open('/profil')
    await waitFor(() => expect(bells()[0]).toHaveAccessibleName('Notifications, 2 non lues'))
    expect(bells()[0]).toHaveAttribute('href', '/notifications')
    // Une seule lecture, même avec une cloche par mise en page.
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/unread-count'))).toHaveLength(1)
  })

  it('« 99+ » au-delà de 99 ; aucun nombre à zéro ni en échec', async () => {
    const api = mockApi('apprenant', { [COUNT]: () => json(200, { unread: 130 }) })
    open('/profil')
    expect(await screen.findByText('99+')).toBeInTheDocument()
    expect(api.of(COUNT)).toHaveLength(1)
    cleanup()
    for (const response of [() => json(200, { unread: 0 }), () => json(500, {})]) {
      const zero = mockApi('apprenant', { [COUNT]: response })
      open('/profil')
      await screen.findByRole('link', { name: 'Notifications' })
      await waitFor(() => expect(zero.of(COUNT)).toHaveLength(1))
      expect(screen.queryByText('0')).not.toBeInTheDocument()
      cleanup()
    }
  })

  it('relue après 60 s sans recharger la page ; nombre retiré si la relecture échoue', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mockApi('apprenant', { [COUNT]: (_, n) => (n === 1 ? json(200, { unread: 1 }) : n === 2 ? json(200, { unread: 3 }) : json(500, {})) })
    open('/profil')
    expect(await screen.findByRole('link', { name: 'Notifications, 1 non lue' })).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(AUTO_REFRESH_MS + 50))
    expect(await screen.findByRole('link', { name: 'Notifications, 3 non lues' })).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(AUTO_REFRESH_MS + 50))
    expect(await screen.findByRole('link', { name: 'Notifications' })).toBeInTheDocument()
  })

  it('liste lente : elle n’efface jamais un nombre plus récent', async () => {
    let release: () => void = () => undefined
    const api = mockApi('apprenant', {
      [COUNT]: () => json(200, { unread: 1 }),
      [LIST]: () => new Promise<Response>((resolve) => { release = () => resolve(json(200, { ...page([]), unread: 0 })) }),
    })
    open()
    expect(await screen.findByRole('link', { name: 'Notifications, 1 non lue' })).toBeInTheDocument()
    await act(async () => release())
    await screen.findByText('Aucune notification')
    // La cloche est relue après la liste : les deux s'accordent sans attendre 60 s.
    await waitFor(() => expect(api.of(COUNT)).toHaveLength(2))
    expect(screen.getByRole('link', { name: 'Notifications, 1 non lue' })).toBeInTheDocument()
  })

  it('saisie en cours : relecture reportée, faite dès la fin de la saisie', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const api = mockApi('apprenant')
    open('/profil')
    const input = (await screen.findAllByLabelText(/mot de passe/i)).find((el) => el instanceof HTMLInputElement)!
    act(() => input.focus())
    await act(() => vi.advanceTimersByTimeAsync(AUTO_REFRESH_MS + 50))
    expect(api.of(COUNT)).toHaveLength(1)
    act(() => input.blur())
    await act(() => vi.advanceTimersByTimeAsync(50))
    expect(api.of(COUNT)).toHaveLength(2)
  })
})

describe('notifications reçues', () => {
  it('Direction et apprenant : liste sans bouton d’envoi ni onglet', async () => {
    for (const role of ['direction', 'apprenant'] as RoleName[]) {
      mockApi(role, { [LIST]: () => json(200, page([received(2), received(1, { type: 'alerte', read: true })])) })
      open()
      const list = within(await screen.findByRole('list', { name: 'Notifications reçues' }))
      expect(list.getAllByRole('listitem')).toHaveLength(2)
      expect(list.getByText('Alerte')).toBeInTheDocument()
      expect(list.getAllByText('Non lue')).toHaveLength(1)
      expect(screen.queryByRole('button', { name: /message|Écrire/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Envoyées' })).not.toBeInTheDocument()
      cleanup()
    }
  })

  it('une lue : carte et compteur à jour ; échec : carte toujours non lue', async () => {
    let unread = 2
    let fail = true
    mockApi('apprenant', {
      [COUNT]: () => json(200, { unread }),
      [LIST]: () => json(200, page([received(2), received(1)])),
      'PATCH /notifications/2/read': () => {
        if (fail) return json(500, { message: 'Panne fictive' })
        unread = 1
        return json(204)
      },
    })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Marquer comme lue : Titre 2' }))
    expect(await screen.findByText('Panne fictive')).toBeInTheDocument()
    expect(screen.getAllByText('Non lue')).toHaveLength(2)
    fail = false
    click('Marquer comme lue : Titre 2')
    await waitFor(() => expect(screen.getAllByText('Non lue')).toHaveLength(1))
    expect(screen.queryByRole('button', { name: 'Marquer comme lue : Titre 2' })).not.toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Notifications, 1 non lue' })).toBeInTheDocument()
  })

  it('dernière non lue marquée : « Tout marquer comme lu » disparaît ; il reste si une plus ancienne n’est pas affichée', async () => {
    for (const left of [0, 1]) {
      let unread = left + 1
      mockApi('apprenant', {
        [COUNT]: () => json(200, { unread }),
        [LIST]: () => json(200, page([received(2)], { next_before: left ? 2 : null })),
        'PATCH /notifications/2/read': () => {
          unread = left
          return json(204)
        },
      })
      open()
      fireEvent.click(await screen.findByRole('button', { name: 'Marquer comme lue : Titre 2' }))
      await screen.findByRole('link', { name: left ? 'Notifications, 1 non lue' : 'Notifications' })
      expect(screen.queryByText('Non lue')).not.toBeInTheDocument()
      expect(screen.queryAllByRole('button', { name: 'Tout marquer comme lu' })).toHaveLength(left)
      cleanup()
    }
  })

  it('« Tout marquer comme lu » s’arrête à la plus récente affichée', async () => {
    let unread = 2
    const api = mockApi('apprenant', {
      [COUNT]: () => json(200, { unread }),
      [LIST]: () => json(200, page([received(9), received(4)])),
      'POST /notifications/read-all': () => {
        unread = 1 // un message est arrivé entre-temps
        return json(204)
      },
    })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Tout marquer comme lu' }))
    await waitFor(() => expect(screen.queryByText('Non lue')).not.toBeInTheDocument())
    expect(api.of('POST /notifications/read-all')[0].body).toEqual({ up_to: 9 })
    expect(await screen.findByRole('link', { name: 'Notifications, 1 non lue' })).toBeInTheDocument()
  })

  it('messages plus anciens ; échec de la suite : liste gardée et reprise', async () => {
    const api = mockApi('apprenant', {
      [LIST]: (call, n) => (call.path.endsWith('?before=5') ? (n === 2 ? json(500, {}) : json(200, page([received(3)]))) : json(200, page([received(5)], { next_before: 5 }))),
    })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Afficher les messages plus anciens' }))
    expect(await screen.findByText('La suite n’a pas pu être chargée.')).toBeInTheDocument()
    expect(screen.getByText('Titre 5')).toBeInTheDocument()
    click('Réessayer')
    expect(await screen.findByText('Titre 3')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Afficher les messages plus anciens' })).not.toBeInTheDocument()
    expect(api.of(LIST)).toHaveLength(3)
  })

  it('vide, puis échec du premier chargement et reprise', async () => {
    mockApi('direction')
    open()
    expect(await screen.findByText('Aucune notification')).toBeInTheDocument()
    cleanup()
    mockApi('direction', { [LIST]: (_, n) => (n === 1 ? json(500, { message: 'Panne fictive' }) : json(200, page([received(1)]))) })
    open()
    expect(await screen.findByText('Panne fictive')).toBeInTheDocument()
    click('Réessayer')
    expect(await screen.findByText('Titre 1')).toBeInTheDocument()
  })
})

describe('envoi', () => {
  it('CME : confirmation avec le nombre, puis envoi du texte confirmé', async () => {
    const api = mockApi('cme')
    open()
    await toConfirm()
    expect(api.of(PEOPLE)[0].path).toBe('/notifications/recipients-count?target=event_learners&event_id=7')
    // Focus posé juste après l'affichage : attendu, sinon échec possible sur une machine chargée.
    await waitFor(() => expect(dialog().getByRole('heading', { name: 'Envoyer à 224 personnes ?' })).toHaveFocus())
    expect(dialog().getByText('Un message envoyé ne peut pas être annulé.')).toBeInTheDocument()
    expect(api.of(SEND)).toHaveLength(0)
    click('Envoyer')
    expect(await screen.findByText('Message envoyé à 223 personnes.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.of(SEND)[0].body).toEqual({ attempt_id: expect.any(String), type: 'annonce', title: 'Stand déplacé', body: 'Allée fictive', target: 'event_learners', event_id: 7 })
    // Formulaire vidé pour le message suivant.
    await compose()
    expect(screen.getByLabelText('Titre')).toHaveValue('')
  })

  it('cibles « rôle » et « tous » sans événement', async () => {
    const api = mockApi('administrateur')
    open()
    await toConfirm('role:direction')
    click('Modifier')
    type('Destinataires', 'all')
    click('Continuer')
    await screen.findByRole('button', { name: 'Envoyer' })
    expect(api.of(PEOPLE).map((c) => c.path.split('?')[1])).toEqual(['target=role&target_role=direction', 'target=all'])
  })

  it('entreprise : aucun choix de destinataire, équipe CME seulement', async () => {
    const api = mockApi('entreprise', { [PEOPLE]: () => json(200, { count: 7 }) })
    open()
    await compose('Écrire à l’équipe CME')
    expect(screen.queryByLabelText('Destinataires')).not.toBeInTheDocument()
    type('Titre', 'Chaise')
    type('Message', 'Stand fictif')
    click('Continuer')
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer' }))
    expect(await screen.findByText('Message envoyé à l’équipe CME.')).toBeInTheDocument()
    expect(api.of(SEND)[0].body).toMatchObject({ target: 'role', target_role: 'cme' })
    expect(api.of(OPTIONS)).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Envoyées' })).not.toBeInTheDocument()
  })

  it('champs vides et aucun destinataire : rien ne part', async () => {
    const api = mockApi('cme', { [PEOPLE]: () => json(200, { count: 0 }) })
    open()
    await compose()
    for (const [expected, fill] of [
      ['Choisissez les destinataires.', () => type('Destinataires', 'all')],
      ['Écrivez un titre.', () => type('Titre', 'Titre')],
      ['Écrivez un message.', () => type('Message', 'Texte')],
    ] as const) {
      click('Continuer')
      expect(dialog().getByRole('alert')).toHaveTextContent(expected)
      expect(api.of(PEOPLE)).toHaveLength(0)
      fill()
    }
    click('Continuer')
    expect(await dialog().findByText('Aucun destinataire pour ce choix.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Envoyer' })).not.toBeInTheDocument()
  })

  it('double clic : un seul envoi', async () => {
    const api = mockApi('cme')
    open()
    await toConfirm()
    const button = screen.getByRole('button', { name: 'Envoyer' })
    act(() => {
      button.click()
      button.click()
    })
    await screen.findByText('Message envoyé à 223 personnes.')
    expect(api.of(SEND)).toHaveLength(1)
  })

  it('réponse perdue : fenêtre rouverte sur le même envoi, repris sans recompter les destinataires', async () => {
    const api = mockApi('cme', {
      [PEOPLE]: (_, n) => json(200, { count: n === 1 ? 224 : 0 }),
      [SEND]: (_, n) => { if (n <= 2) throw new TypeError('réseau'); return json(200, SENT) },
    })
    open()
    await toConfirm()
    click('Envoyer')
    expect(await dialog().findByText(/il ne sera envoyé qu’une seule fois/)).toBeInTheDocument()
    click('Réessayer')
    await waitFor(() => expect(api.of(SEND)).toHaveLength(2))
    await screen.findByRole('button', { name: 'Réessayer' })
    click('Fermer')
    await compose()
    expect(dialog().getByText(/peut-être déjà parti/)).toBeInTheDocument()
    // Détour par le formulaire sans rien changer : toujours le même envoi, sans nouveau comptage.
    click('Modifier')
    expect(screen.getByLabelText('Titre')).toHaveValue('  Stand déplacé ')
    click('Continuer')
    click('Réessayer')
    await screen.findByText('Message envoyé à 223 personnes.')
    expect(api.of(PEOPLE)).toHaveLength(1)
    expect(new Set(api.of(SEND).map((c) => JSON.stringify(c.body))).size).toBe(1)
    await compose()
    expect(screen.getByLabelText('Titre')).toHaveValue('')
  })

  // Contre-revue T-41, N2 et N4 : 503 → Modifier → autre édition → fermer → rouvrir.
  it('envoi sans réponse et brouillon modifié : la reprise nomme et envoie toujours l’édition d’origine', async () => {
    const api = mockApi('cme', {
      [OPTIONS]: (_, n) => json(200, { event: n === 1 ? { id: 7, name: 'Édition A' } : { id: 8, name: 'Édition B' } }),
      [PEOPLE]: (_, n) => json(200, { count: n === 1 ? 224 : 0 }),
      [SEND]: (_, n) => (n === 1 ? json(503, {}) : json(200, SENT)),
    })
    open()
    await toConfirm()
    click('Envoyer')
    await dialog().findByText(/peut-être déjà parti/)
    click('Fermer')
    await compose()
    // Focus posé juste après l'affichage : attendu, sinon échec possible sur une machine chargée.
    await waitFor(() => expect(dialog().getByRole('heading', { name: 'Envoyer à 224 personnes ?' })).toHaveFocus())
    click('Modifier')
    expect(await dialog().findByText(/L’événement courant a changé/)).toBeInTheDocument()
    type('Destinataires', 'event_learners')
    type('Message', 'Autre texte')
    click('Continuer')
    expect(await dialog().findByText('Aucun destinataire pour ce choix.')).toBeInTheDocument()
    expect(dialog().getByText(/Envoi sans réponse : « Stand déplacé »/)).toBeInTheDocument()
    click('Fermer')
    await compose()
    expect(dialog().getByText(/\(Édition A\)/)).toBeInTheDocument()
    expect(dialog().queryByText(/Édition B/)).not.toBeInTheDocument()
    click('Modifier')
    click('Reprendre cet envoi')
    const heading = dialog().getByRole('heading', { name: 'Envoyer à 224 personnes ?' })
    expect(heading).toHaveFocus()
    expect(dialog().getByText(/\(Édition A\)/)).toBeInTheDocument()
    expect(dialog().getByText('Allée fictive')).toBeInTheDocument()
    click('Réessayer')
    await screen.findByText('Message envoyé à 223 personnes.')
    const [first, second] = api.of(SEND)
    expect(second.body).toEqual(first.body)
    expect(second.body).toMatchObject({ event_id: 7, body: 'Allée fictive' })
    // La version modifiée n'est pas perdue ; elle partirait comme un nouveau message.
    await compose()
    expect(screen.getByLabelText('Message')).toHaveValue('Autre texte')
    expect(screen.queryByRole('button', { name: 'Reprendre cet envoi' })).not.toBeInTheDocument()
  })

  it('réponse perdue puis refus certain : l’envoi suivant est compté comme un nouveau', async () => {
    const api = mockApi('cme', { [SEND]: (_, n) => (n === 1 ? json(503, {}) : n === 2 ? json(422, { message: 'x', errors: { target: ['Aucun destinataire pour ce choix.'] } }) : json(201, SENT)) })
    open()
    await toConfirm()
    click('Envoyer')
    await dialog().findByText(/peut-être déjà parti/)
    click('Réessayer')
    expect(await dialog().findByText('Aucun destinataire pour ce choix.')).toBeInTheDocument()
    click('Continuer')
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer' }))
    await screen.findByText('Message envoyé à 223 personnes.')
    expect(api.of(PEOPLE)).toHaveLength(2)
  })

  // Contre-revue 2, C1 : ce refus arrive avant la recherche du premier envoi, il ne prouve rien sur lui.
  it('version modifiée refusée pour son texte : l’envoi sans réponse reste à reprendre', async () => {
    const api = mockApi('cme', { [SEND]: (_, n) => (n === 1 ? json(503, {}) : n === 2 ? json(422, { message: 'x', errors: { title: ['Écrivez un titre.'] } }) : json(200, SENT)) })
    open()
    await toConfirm()
    click('Envoyer')
    await dialog().findByText(/peut-être déjà parti/)
    click('Modifier')
    type('Titre', '\u200B')
    click('Continuer')
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer' }))
    expect(await dialog().findByText('Écrivez un titre.')).toBeInTheDocument()
    click('Fermer')
    await compose()
    click('Réessayer')
    await screen.findByText('Message envoyé à 223 personnes.')
    expect(api.of(SEND)[2].body).toEqual(api.of(SEND)[0].body)
  })

  // Contre-revue 2, C3.
  it('reprise refusée car son événement a changé : la cible choisie pour le nouvel événement reste', async () => {
    mockApi('cme', {
      [OPTIONS]: (_, n) => json(200, { event: n === 1 ? { id: 7, name: 'Édition A' } : { id: 8, name: 'Édition B' } }),
      [SEND]: (_, n) => (n === 1 ? json(503, {}) : json(409, { code: 'event_not_current', message: 'Refus fictif' })),
    })
    open()
    await toConfirm()
    click('Envoyer')
    await dialog().findByText(/peut-être déjà parti/)
    click('Fermer')
    await compose()
    click('Modifier')
    expect(await dialog().findByText(/L’événement courant a changé/)).toBeInTheDocument()
    type('Destinataires', 'event_learners')
    type('Message', 'Autre texte')
    click('Reprendre cet envoi')
    click('Réessayer')
    expect(await dialog().findByText('Refus fictif')).toBeInTheDocument()
    expect(screen.getByLabelText('Destinataires')).toHaveValue('event_learners')
    expect(screen.getByLabelText('Message')).toHaveValue('Autre texte')
    expect(screen.queryByRole('button', { name: 'Reprendre cet envoi' })).not.toBeInTheDocument()
  })

  it('brouillon écrit pour un événement, rouvert sous le suivant : cible à choisir de nouveau, texte gardé', async () => {
    const api = mockApi('cme', { [OPTIONS]: (_, n) => json(200, { event: n === 1 ? { id: 7, name: 'Édition A' } : { id: 8, name: 'Édition B' } }) })
    open()
    await toConfirm()
    expect(dialog().getByText(/\(Édition A\)/)).toBeInTheDocument()
    click('Fermer')
    await compose()
    expect(await dialog().findByText(/L’événement courant a changé/)).toBeInTheDocument()
    expect(screen.getByLabelText('Destinataires')).toHaveValue('')
    expect(screen.getByLabelText('Message')).toHaveValue('Allée fictive')
    click('Continuer')
    expect(dialog().getByRole('alert')).toHaveTextContent('L’événement courant a changé')
    expect(api.of(PEOPLE)).toHaveLength(1)
    type('Destinataires', 'event_learners')
    click('Continuer')
    expect(await dialog().findByText(/\(Édition B\)/)).toBeInTheDocument()
    click('Envoyer')
    await screen.findByText('Message envoyé à 223 personnes.')
    expect(api.of(SEND)[0].body).toMatchObject({ event_id: 8 })
  })

  it('texte changé alors que le premier est parti : signalé, second envoi seulement si confirmé', async () => {
    const api = mockApi('cme', { [SEND]: (_, n) => (n === 1 ? json(503, {}) : n === 2 ? json(409, { code: 'attempt_conflict', message: 'Refus' }) : json(201, SENT)) })
    open()
    await toConfirm()
    click('Envoyer')
    await dialog().findByText(/peut-être déjà parti/)
    click('Modifier')
    type('Message', 'Autre texte')
    click('Continuer')
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer' }))
    expect(await dialog().findByText(/premier message est bien parti/)).toBeInTheDocument()
    expect(api.of(SEND)).toHaveLength(2)
    click('Réessayer')
    await screen.findByText('Message envoyé à 223 personnes.')
    const ids = api.of(SEND).map((c) => c.body?.attempt_id)
    expect([ids[0] === ids[1], ids[1] === ids[2]]).toEqual([true, false])
  })

  it('événement changé : retour au formulaire, texte gardé, destinataires à choisir de nouveau', async () => {
    // Il n'y a plus aucun événement courant quand les choix sont relus.
    const api = mockApi('cme', { [SEND]: () => json(409, { code: 'event_not_current', message: 'L’événement courant a changé.' }), [OPTIONS]: (_, n) => json(200, { event: n === 1 ? { id: 7, name: 'JobDating fictif' } : null }) })
    open()
    await toConfirm()
    click('Envoyer')
    expect(await dialog().findByText('L’événement courant a changé.')).toBeInTheDocument()
    expect(screen.getByLabelText('Destinataires')).toHaveValue('')
    expect(screen.getByLabelText('Message')).toHaveValue('Allée fictive')
    await waitFor(() => expect(api.of(OPTIONS)).toHaveLength(2))
    expect(await dialog().findByText(/Aucun événement courant/)).toBeInTheDocument()
    expect(screen.getByLabelText('Destinataires')).toHaveValue('')
  })

  it('aucun événement courant : cibles d’événement indisponibles ; échec : reprise possible', async () => {
    mockApi('cme', { [OPTIONS]: (_, n) => (n === 1 ? json(500, {}) : json(200, { event: null })) })
    open()
    await compose()
    expect(await dialog().findByText(/n’a pas pu être chargé/)).toBeInTheDocument()
    click('Réessayer')
    expect(await dialog().findByText(/Aucun événement courant/)).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Apprenants inscrits à l’événement' })).toBeDisabled()
    expect(screen.getByRole('option', { name: 'Tous les utilisateurs' })).toBeEnabled()
  })
})

describe('messages envoyés', () => {
  it('cible et nombre de personnes', async () => {
    mockApi('administrateur', {
      'GET /notifications/sent': () => json(200, { data: [message(3), message(2, { target: 'role', target_role: 'cme', recipients_count: 7 }), message(1, { target: 'all', recipients_count: 1 })], next_before: null }),
    })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyées' }))
    const rows = within(await screen.findByRole('list', { name: 'Messages envoyés' })).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Apprenants inscrits à l’événement · 224 personnes')
    expect(rows[1]).toHaveTextContent('Équipe CME · 7 personnes')
    expect(rows[2]).toHaveTextContent('Tous les utilisateurs · 1 personne')
  })
})

describe('clavier : le focus ne se perd jamais', () => {
  it('une lue : focus sur la carte ; échec : focus gardé sur le bouton', async () => {
    let fail = true
    mockApi('apprenant', { [LIST]: () => json(200, page([received(2), received(1)])), 'PATCH /notifications/2/read': () => (fail ? json(500, { message: 'Panne fictive' }) : json(204)) })
    open()
    const button = await screen.findByRole('button', { name: 'Marquer comme lue : Titre 2' })
    button.focus()
    fireEvent.click(button)
    await screen.findByText('Panne fictive')
    expect(button).toHaveFocus()
    fail = false
    fireEvent.click(button)
    await waitFor(() => expect(screen.getAllByRole('listitem')[0]).toHaveFocus())
  })

  it('tout lu : focus sur le titre ; jamais repris à un autre champ', async () => {
    let release: () => void = () => undefined
    const api = mockApi('apprenant', {
      [LIST]: () => json(200, page([received(2)])),
      'POST /notifications/read-all': () => new Promise<Response>((resolve) => { release = () => resolve(json(204)) }),
    })
    for (const elsewhere of [false, true]) {
      open()
      const button = await screen.findByRole('button', { name: 'Tout marquer comme lu' })
      button.focus()
      fireEvent.click(button)
      await waitFor(() => expect(api.of('POST /notifications/read-all')).toHaveLength(elsewhere ? 2 : 1))
      if (elsewhere) act(() => bells()[0].focus())
      await act(async () => release())
      await waitFor(() => expect(screen.queryByText('Non lue')).not.toBeInTheDocument())
      expect(elsewhere ? bells()[0] : screen.getByRole('heading', { name: 'Notifications' })).toHaveFocus()
      cleanup()
    }
  })

  it('suite affichée : focus sur le premier message ajouté ; options relues : focus sur les destinataires', async () => {
    mockApi('cme', {
      [LIST]: (call) => json(200, call.path.endsWith('?before=5') ? page([received(3)]) : page([received(5)], { next_before: 5 })),
      [OPTIONS]: (_, n) => (n === 1 ? json(500, {}) : json(200, { event: null })),
    })
    open()
    const older = await screen.findByRole('button', { name: 'Afficher les messages plus anciens' })
    older.focus()
    fireEvent.click(older)
    await screen.findByText('Titre 3')
    await waitFor(() => expect(screen.getAllByRole('listitem').at(-1)).toHaveFocus())
    await compose()
    const retry = await dialog().findByRole('button', { name: 'Réessayer' })
    retry.focus()
    fireEvent.click(retry)
    await waitFor(() => expect(screen.getByLabelText('Destinataires')).toHaveFocus())
  })
})

describe('alertes et rappels automatiques (T-42)', () => {
  it('bouton vers la liste ou le suivi filtré ; message marqué comme lu', async () => {
    const api = mockApi('cme', {
      [LIST]: () => json(200, page([received(3, { link: 'alerts', event_id: 7 }), received(2, { link: 'follow_ups', event_id: 7, read: true }), received(1)])),
      'PATCH /notifications/3/read': () => json(204),
    })
    const router = open()
    expect(await screen.findByRole('link', { name: 'Ouvrir le suivi' })).toHaveAttribute('href', '/suivi-passages?event_ids=7&statuses=en_cours')
    expect(screen.getAllByRole('link', { name: /Voir la liste|Ouvrir le suivi/ })).toHaveLength(2)
    fireEvent.click(screen.getByRole('link', { name: 'Voir la liste' }))
    await waitFor(() => expect(router.state.location).toMatchObject({ pathname: '/alertes', search: '?liste=sous_seuil&evenement=7' }))
    expect(api.of('PATCH /notifications/3/read')).toHaveLength(1)
  })

  it('messages envoyés : destinataires des alertes en clair', async () => {
    mockApi('cme', { 'GET /notifications/sent': () => json(200, { data: [
      message(3, { target: 'staff' }), message(2, { target: 'alert_learners', target_list: 'sans_passage' }), message(1, { target: 'alert_learners', target_list: 'peu_de_passages' }),
    ], next_before: null }) })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyées' }))
    await screen.findByText('Administrateur et équipe CME · 224 personnes')
    expect(screen.getAllByText(/ · 224 personnes$/).map((p) => p.textContent)).toEqual([
      'Administrateur et équipe CME · 224 personnes', 'Apprenants sans aucun passage · 224 personnes', 'Apprenants avec peu de passages · 224 personnes',
    ])
  })
})
