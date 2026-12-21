import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser, RoleName } from '../auth/types'
import type { EventItem } from './api'
import type { ProgramItem, ProgramView } from './program'

/** Programme de l'événement (ADM-08, T-15). Données fictives ; API simulée. */

function user(role: RoleName, permissions: string[], home: string): CurrentUser {
  return { id: 1, first_name: 'Compte', last_name: 'Fictif', email: 'compte@example.test', username: null, role, role_label: role, permissions, home }
}

const ADMIN = user('administrateur', ['events.manage', 'program.manage', 'program.view'], '/pilotage')
const CME = user('cme', ['program.manage', 'program.view', 'locations.manage'], '/pilotage')
const DIRECTION = user('direction', ['program.view', 'learners.view'], '/pilotage')
const COMPANY = user('entreprise', ['program.view'], '/entreprise')
const LEARNER = user('apprenant', ['program.view'], '/ma-journee')

function item(id: number, start: string, end: string, label: string, extra: Partial<ProgramItem> = {}): ProgramItem {
  return { id, starts_at: start, ends_at: end, label, description: null, room: null, speakers: null, ...extra }
}

function eventItem(id: number, extra: Partial<EventItem> = {}): EventItem {
  return {
    id, name: 'JobDating', school_year: '2026/2027', full_name: `JobDating ${id}`, date: '2027-01-28', created_on: '2026-11-23',
    location: 'Campus Fictif', latitude: null, longitude: null, description: null, is_current: false, archived: false, status: 'a_venir',
    passages: 0, date_locked: false, ...extra,
  }
}

function view(eventId: number, items: ProgramItem[], extra: Partial<ProgramView['event']> = {}): ProgramView {
  return {
    event: { id: eventId, name: `JobDating ${eventId}`, date: '2027-01-28', location: 'Campus Fictif', status: 'a_venir', is_current: true, archived: false, ...extra },
    items,
  }
}

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

interface Call {
  method: string
  url: string
  body: unknown
}

function mockApi(me: CurrentUser, handler: (call: Call) => Response | Promise<Response> | undefined) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const call: Call = { method: init?.method ?? 'GET', url: String(input), body: init?.body ? JSON.parse(String(init.body)) : undefined }
      calls.push(call)
      if (call.url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (call.url === '/api/v1/me') return json(200, { data: me })
      const response = await handler(call)
      if (response) return response
      if (call.url === '/api/v1/me/company-event') return json(200, { data: null })
      throw new Error(`Appel inattendu : ${call.method} ${call.url}`)
    }),
  )
  return calls
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return queryClient
}

function labels(): string[] {
  const list = screen.getByRole('list', { name: 'Programme de la journée' })
  return within(list)
    .getAllByRole('listitem')
    .map((li) => li.querySelector('p.break-words')?.textContent ?? '')
}

function fill(values: Record<string, string>) {
  const fields: Record<string, string> = { starts_at: 'Heure de début', ends_at: 'Heure de fin', label: 'Libellé', room: 'Salle (facultative)', speakers: 'Intervenants (facultatif)', description: 'Description (facultative)' }
  for (const [name, value] of Object.entries(values)) fireEvent.change(screen.getByLabelText(fields[name]), { target: { value } })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Programme : page « Programme » de la CME', () => {
  it('liste dans l’ordre du serveur, ajout avec relecture, puis message', async () => {
    let items = [item(1, '09:00', '09:30', 'Accueil', { room: 'Hall', speakers: 'Équipe CME', description: 'Café' }), item(2, '14:15', '16:00', 'Entretiens')]
    const calls = mockApi(CME, (call) => {
      if (call.url === '/api/v1/events/current/program') return json(200, { data: view(5, items) })
      if (call.method === 'POST' && call.url === '/api/v1/events/5/program') {
        items = [items[0], item(3, '12:45', '14:15', 'Déjeuner'), items[1]]
        return json(201, { data: items[1] })
      }
      return undefined
    })
    renderAt('/programme')

    await screen.findByText('Accueil')
    expect(labels()).toEqual(['Accueil', 'Entretiens'])
    expect(screen.getByText('Salle : Hall · Intervenants : Équipe CME')).toBeInTheDocument()
    expect(screen.getByText(/Il n’intervient ni dans les passages ni dans les statistiques/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '+ Ajouter un créneau' }))
    fill({ starts_at: '12:45', ends_at: '14:15', label: 'Déjeuner', room: '  ' })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText('Créneau ajouté.')).toBeInTheDocument()
    await waitFor(() => expect(labels()).toEqual(['Accueil', 'Déjeuner', 'Entretiens']))
    expect(screen.queryByRole('form', { name: 'Nouveau créneau' })).not.toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ starts_at: '12:45', ends_at: '14:15', label: 'Déjeuner', room: null, speakers: null, description: null })
  })

  it('chevauchement refusé : message sur le formulaire, saisie conservée ; double clic = un seul envoi', async () => {
    let answer: (() => void) | null = null
    const calls = mockApi(CME, (call) => {
      if (call.url === '/api/v1/events/current/program') return json(200, { data: view(5, [item(1, '10:00', '11:00', 'Table ronde')]) })
      if (call.method === 'POST') {
        return new Promise<Response>((resolve) => {
          answer = () => resolve(json(422, { message: 'Erreur', errors: { starts_at: ['Ce créneau chevauche « Table ronde » (10:00 – 11:00).'] } }))
        })
      }
      return undefined
    })
    renderAt('/programme')

    fireEvent.click(await screen.findByRole('button', { name: '+ Ajouter un créneau' }))
    fill({ starts_at: '10:30', ends_at: '11:30', label: 'Atelier' })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrement…' }))
    await waitFor(() => expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1))

    await act(async () => {
      answer?.()
    })
    expect(await screen.findByText('Ce créneau chevauche « Table ronde » (10:00 – 11:00).')).toBeInTheDocument()
    expect(screen.getByLabelText('Libellé')).toHaveValue('Atelier')
    expect(screen.getByLabelText('Heure de début')).toHaveValue('10:30')
    expect(screen.getByLabelText('Heure de début')).toHaveAttribute('aria-invalid', 'true')
  })

  it('modification puis suppression avec confirmation', async () => {
    let items = [item(1, '09:00', '10:00', 'Accueil'), item(2, '12:30', '13:30', 'Déjeuner')]
    const calls = mockApi(CME, (call) => {
      if (call.url === '/api/v1/events/current/program') return json(200, { data: view(5, items) })
      if (call.method === 'PATCH' && call.url === '/api/v1/events/5/program/2') {
        items = [item(2, '08:00', '09:00', 'Petit-déjeuner'), items[0]]
        return json(200, { data: items[0] })
      }
      if (call.method === 'DELETE' && call.url === '/api/v1/events/5/program/1') {
        items = items.filter((i) => i.id !== 1)
        return new Response(null, { status: 204 })
      }
      return undefined
    })
    renderAt('/programme')

    fireEvent.click(await screen.findByRole('button', { name: 'Modifier Déjeuner' }))
    expect(screen.getByLabelText('Heure de début')).toHaveValue('12:30')
    fill({ starts_at: '08:00', ends_at: '09:00', label: 'Petit-déjeuner' })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText('Créneau modifié.')).toBeInTheDocument()
    await waitFor(() => expect(labels()).toEqual(['Petit-déjeuner', 'Accueil']))

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Accueil' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Confirmer la suppression du créneau' })
    expect(within(dialog).getByText(/Supprimer le créneau « Accueil » \(09:00 – 10:00\)/)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }))
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Accueil' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression' }))
    expect(await screen.findByText('Créneau supprimé.')).toBeInTheDocument()
    await waitFor(() => expect(labels()).toEqual(['Petit-déjeuner']))
  })

  it('écriture réussie puis relecture en échec : réussite annoncée, dernières informations signalées', async () => {
    let failReads = false
    mockApi(CME, (call) => {
      if (call.url === '/api/v1/events/current/program') return failReads ? json(503, { message: 'Indisponible' }) : json(200, { data: view(5, [item(1, '09:00', '10:00', 'Accueil')]) })
      if (call.method === 'POST') {
        failReads = true
        return json(201, { data: item(2, '11:00', '12:00', 'Atelier') })
      }
      return undefined
    })
    renderAt('/programme')

    fireEvent.click(await screen.findByRole('button', { name: '+ Ajouter un créneau' }))
    fill({ starts_at: '11:00', ends_at: '12:00', label: 'Atelier' })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText('Créneau ajouté.')).toBeInTheDocument()
    expect(await screen.findByText(/Actualisation impossible : vous voyez les dernières informations connues/)).toBeInTheDocument()
    expect(screen.queryByText('Le programme n’a pas pu être chargé.')).not.toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Nouveau créneau' })).not.toBeInTheDocument()
  })

  it('événement archivé entre-temps (409) : message, saisie conservée', async () => {
    mockApi(CME, (call) => {
      if (call.url === '/api/v1/events/current/program') return json(200, { data: view(5, []) })
      if (call.method === 'POST') return json(409, { message: 'Cet événement est archivé : désarchivez-le pour le modifier.', code: 'event_archived' })
      return undefined
    })
    renderAt('/programme')

    expect(await screen.findByText('Aucun créneau pour le moment.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '+ Ajouter un créneau' }))
    fill({ starts_at: '09:00', ends_at: '10:00', label: 'Accueil' })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    const form = screen.getByRole('form', { name: 'Nouveau créneau' })
    expect(await within(form).findByText('Cet événement est archivé : désarchivez-le pour le modifier.')).toBeInTheDocument()
    expect(screen.getByLabelText('Libellé')).toHaveValue('Accueil')
  })

  it('changement d’événement courant pendant la saisie : formulaire remis à zéro', async () => {
    let current = 5
    mockApi(CME, (call) => {
      if (call.url === '/api/v1/events/current/program') return json(200, { data: view(current, [item(current, '09:00', '10:00', `Accueil ${current}`)]) })
      return undefined
    })
    const queryClient = renderAt('/programme')

    fireEvent.click(await screen.findByRole('button', { name: '+ Ajouter un créneau' }))
    fill({ label: 'Brouillon de 5' })
    current = 6
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['program', 'current'] })
    })

    expect(await screen.findByText('Accueil 6')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Nouveau créneau' })).not.toBeInTheDocument()
    expect(screen.queryByDisplayValue('Brouillon de 5')).not.toBeInTheDocument()
  })

  it('aucun événement courant, puis erreur : une seule alerte et un seul Réessayer, puis succès', async () => {
    let answer: () => Response = () => json(200, { data: null })
    mockApi(CME, (call) => (call.url === '/api/v1/events/current/program' ? answer() : undefined))
    const queryClient = renderAt('/programme')

    expect(await screen.findByText('Aucun événement courant pour le moment.')).toBeInTheDocument()
    answer = () => json(503, { message: 'Indisponible' })
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['program', 'current'] }).catch(() => undefined)
    })
    expect(await screen.findByText('Le programme n’a pas pu être chargé.')).toBeInTheDocument()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Réessayer' })).toHaveLength(1)
    expect(screen.queryByText('Aucun événement courant pour le moment.')).not.toBeInTheDocument()

    answer = () => json(200, { data: view(5, [item(1, '09:00', '10:00', 'Accueil')]) })
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('Accueil')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('Programme : revue du code T-15', () => {
  it('constat 1 : archivé par un autre (409) → lecture seule d’après le programme relu, liste des événements rechargée', async () => {
    let archived = false
    const calls = mockApi(ADMIN, (call) => {
      // La liste reste « non archivée » : l'écran doit suivre l'état renvoyé avec le programme.
      if (call.url === '/api/v1/events') return json(200, { data: [eventItem(7)] })
      if (call.method === 'GET' && call.url === '/api/v1/events/7/program') return json(200, { data: view(7, [item(1, '09:00', '10:00', 'Accueil')], { archived, is_current: false }) })
      if (call.method === 'POST' && call.url === '/api/v1/events/7/program') {
        archived = true
        return json(409, { message: 'Cet événement est archivé : désarchivez-le pour le modifier.', code: 'event_archived' })
      }
      return undefined
    })
    renderAt('/evenements')

    fireEvent.click(await screen.findByRole('button', { name: '+ Ajouter un créneau' }))
    fill({ starts_at: '11:00', ends_at: '12:00', label: 'Atelier' })
    fireEvent.click(within(screen.getByRole('form', { name: 'Nouveau créneau' })).getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByText('Événement archivé : le programme est en lecture seule.')).toBeInTheDocument()
    expect(screen.getByText('Cet événement est archivé : désarchivez-le pour le modifier.')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Nouveau créneau' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Modifier Accueil' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Ajouter un créneau' })).not.toBeInTheDocument()
    await waitFor(() => expect(calls.filter((c) => c.method === 'GET' && c.url === '/api/v1/events').length).toBeGreaterThanOrEqual(2))
  })

  it('constat 2 : blocs ouverts sous la ligne, focus dedans, puis rendu au bouton d’origine', async () => {
    let items = [item(1, '09:00', '10:00', 'Accueil'), item(2, '10:00', '11:00', 'Table ronde'), item(3, '11:00', '12:00', 'Atelier')]
    mockApi(CME, (call) => {
      if (call.url === '/api/v1/events/current/program') return json(200, { data: view(5, items) })
      if (call.method === 'PATCH' && call.url === '/api/v1/events/5/program/1') return json(200, { data: items[0] })
      if (call.method === 'DELETE' && call.url === '/api/v1/events/5/program/1') {
        items = items.slice(1)
        return new Response(null, { status: 204 })
      }
      return undefined
    })
    renderAt('/programme')
    const rows = () => within(screen.getByRole('list', { name: 'Programme de la journée' })).getAllByRole('listitem')

    // Modifier : formulaire dans la PREMIÈRE ligne, focus sur l'heure de début ; Annuler → retour au bouton.
    const edit = await screen.findByRole('button', { name: 'Modifier Accueil' })
    edit.focus()
    fireEvent.click(edit)
    const form = within(rows()[0]).getByRole('form', { name: 'Modifier le créneau' })
    expect(document.activeElement).toBe(within(form).getByLabelText('Heure de début'))
    fireEvent.click(within(form).getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Modifier Accueil' })))

    // Enregistrer → focus rendu au bouton « Modifier ».
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Accueil' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText('Créneau modifié.')).toBeInTheDocument()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Modifier Accueil' })))

    // Supprimer : confirmation dans la ligne, focalisée ; Annuler → retour au bouton « Supprimer ».
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Accueil' }))
    const dialog = within(rows()[0]).getByRole('alertdialog', { name: 'Confirmer la suppression du créneau' })
    expect(document.activeElement).toBe(dialog)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Supprimer Accueil' })))

    // Suppression confirmée → focus sur « Ajouter un créneau ».
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Accueil' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression' }))
    expect(await screen.findByText('Créneau supprimé.')).toBeInTheDocument()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '+ Ajouter un créneau' })))

    // Ajouter : focus sur l'heure de début ; Annuler → retour à « Ajouter un créneau ».
    fireEvent.click(screen.getByRole('button', { name: '+ Ajouter un créneau' }))
    expect(document.activeElement).toBe(screen.getByLabelText('Heure de début'))
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '+ Ajouter un créneau' })))
  })
})

describe('Programme : contre-revue du code T-15', () => {
  it('relecture retardée après enregistrement puis suppression : curseur rendu dès que le bouton redevient actif', async () => {
    let items = [item(1, '09:00', '10:00', 'Accueil'), item(2, '10:00', '11:00', 'Atelier')]
    let hold = false
    let release: (() => void) | null = null
    mockApi(CME, (call) => {
      if (call.url === '/api/v1/events/current/program') {
        const answer = () => json(200, { data: view(5, items) })
        if (!hold) return answer()
        return new Promise<Response>((resolve) => {
          release = () => resolve(answer())
        })
      }
      if (call.method === 'PATCH') return json(200, { data: items[0] })
      if (call.method === 'DELETE') {
        items = items.slice(1)
        return new Response(null, { status: 204 })
      }
      return undefined
    })
    renderAt('/programme')

    // Modification : pendant la relecture, « Modifier » est grisé ; le curseur y revient à la fin.
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier Accueil' }))
    hold = true
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText('Créneau modifié.')).toBeInTheDocument()
    await waitFor(() => expect(release).not.toBeNull())
    expect(screen.getByRole('button', { name: 'Modifier Accueil' })).toBeDisabled()
    hold = false
    await act(async () => {
      release?.()
    })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Modifier Accueil' })).toBeEnabled())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Modifier Accueil' })))

    // Suppression : même chose pour « Ajouter un créneau ».
    release = null
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer Accueil' }))
    hold = true
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression' }))
    expect(await screen.findByText('Créneau supprimé.')).toBeInTheDocument()
    await waitFor(() => expect(release).not.toBeNull())
    expect(screen.getByRole('button', { name: '+ Ajouter un créneau' })).toBeDisabled()
    hold = false
    await act(async () => {
      release?.()
    })
    await waitFor(() => expect(screen.getByRole('button', { name: '+ Ajouter un créneau' })).toBeEnabled())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '+ Ajouter un créneau' })))
  })
})

describe('Programme : lecture seule et menu', () => {
  it('Direction : lecture seule, aucun bouton de gestion ; menu « Programme de la journée »', async () => {
    mockApi(DIRECTION, (call) => (call.url === '/api/v1/events/current/program' ? json(200, { data: view(5, [item(1, '09:00', '10:00', 'Accueil')]) }) : undefined))
    renderAt('/programme')

    expect(await screen.findByText('Accueil')).toBeInTheDocument()
    expect(screen.getByText('Programme de l’événement courant, en lecture seule.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ajouter un créneau|Modifier|Supprimer/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Programme de la journée' })).toBeInTheDocument()
  })

  it('administrateur : événement archivé en lecture seule dans « Événement et programme »', async () => {
    mockApi(ADMIN, (call) => {
      if (call.url === '/api/v1/events') return json(200, { data: [eventItem(7, { archived: true })] })
      if (call.url === '/api/v1/events/7/program') return json(200, { data: view(7, [item(1, '09:00', '10:00', 'Accueil')], { archived: true, is_current: false }) })
      return undefined
    })
    renderAt('/evenements')

    expect(await screen.findByText('Accueil')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Ajouter un créneau' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Modifier Accueil' })).not.toBeInTheDocument()
    // Le menu de l'administrateur n'a pas l'entrée « Programme » : il gère depuis « Événement et programme ».
    expect(screen.queryByRole('link', { name: 'Programme de la journée' })).not.toBeInTheDocument()
  })

  it('administrateur : changer d’événement ne montre jamais les créneaux de l’autre', async () => {
    let releaseFirst: (() => void) | null = null
    mockApi(ADMIN, (call) => {
      if (call.url === '/api/v1/events') return json(200, { data: [eventItem(7, { is_current: true }), eventItem(8)] })
      if (call.url === '/api/v1/events/7/program') return new Promise<Response>((resolve) => (releaseFirst = () => resolve(json(200, { data: view(7, [item(1, '09:00', '10:00', 'Créneau de 7')]) }))))
      if (call.url === '/api/v1/events/8/program') return json(200, { data: view(8, [item(2, '11:00', '12:00', 'Créneau de 8')], { is_current: false }) })
      return undefined
    })
    renderAt('/evenements')

    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir' }))
    expect(await screen.findByText('Créneau de 8')).toBeInTheDocument()
    await act(async () => {
      releaseFirst?.()
    })
    expect(screen.queryByText('Créneau de 7')).not.toBeInTheDocument()
    expect(screen.getByText('Créneau de 8')).toBeInTheDocument()
  })

  it.each([
    ['entreprise', COMPANY],
    ['apprenant', LEARNER],
  ])('%s : pas d’entrée « Programme » ; /programme redirige', async (_role, me) => {
    mockApi(me, (call) => {
      if (call.url === '/api/v1/me/learner-event') return json(200, { data: null })
      return undefined
    })
    renderAt('/programme')

    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Programme de la journée', level: 1 })).not.toBeInTheDocument())
    await screen.findAllByRole('link')
    expect(screen.queryByRole('link', { name: 'Programme de la journée' })).not.toBeInTheDocument()
  })
})

describe('Programme : participants', () => {
  it('« Ma journée » : programme trié et textes longs ; programme vide : bientôt publié', async () => {
    let program = [item(1, '09:00', '09:30', 'Accueil des entreprises', { room: 'Salle-sans-espace-'.repeat(8) }), item(2, '12:30', '12:45', 'Pause')]
    mockApi(LEARNER, (call) =>
      call.url === '/api/v1/me/learner-event'
        ? json(200, {
            data: {
              event: { id: 1, name: 'JobDating 2026/2027', date: '2027-01-28', location: 'Campus Fictif', description: null, status: 'a_venir' },
              companies: [],
              program,
            },
          })
        : undefined,
    )
    const queryClient = renderAt('/ma-journee')

    expect(await screen.findByText('Accueil des entreprises')).toBeInTheDocument()
    expect(labels()).toEqual(['Accueil des entreprises', 'Pause'])
    expect(screen.queryByRole('button', { name: /Modifier|Supprimer|Ajouter/ })).not.toBeInTheDocument()

    program = []
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['me', 'learner-event'] })
    })
    expect(await screen.findByText('Le programme sera bientôt publié.')).toBeInTheDocument()
  })

  it('accueil entreprise : programme ; puis actualisation en erreur → dernières informations, puis succès', async () => {
    let answer: () => Response = () =>
      json(200, { data: { id: 1, name: 'JobDating 2026/2027', date: '2027-01-28', location: 'Campus Fictif', floor: '1', table_label: 'B12', program: [item(1, '09:00', '10:00', 'Ouverture des portes')] } })
    mockApi(COMPANY, (call) => (call.url === '/api/v1/me/company-event' ? answer() : undefined))
    const queryClient = renderAt('/entreprise')

    expect(await screen.findByText('Ouverture des portes')).toBeInTheDocument()
    answer = () => json(503, { message: 'Indisponible' })
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['me', 'company-event'] }).catch(() => undefined)
    })
    expect(await screen.findByText(/Actualisation impossible : vous voyez les dernières informations connues/)).toBeInTheDocument()
    expect(screen.getByText('Ouverture des portes')).toBeInTheDocument()
    expect(screen.queryByText('L’événement n’a pas pu être chargé.')).not.toBeInTheDocument()

    answer = () => json(200, { data: null })
    // Bouton de l'encadré de l'événement (le résumé des passages, non simulé ici, a le sien : T-33).
    const stale = screen.getByText(/Actualisation impossible : vous voyez les dernières informations connues/).closest('[role="alert"]') as HTMLElement
    fireEvent.click(within(stale).getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText(/ne participe pas à l’événement de cette année/)).toBeInTheDocument()
    expect(screen.queryByText('Ouverture des portes')).not.toBeInTheDocument()
    expect(screen.queryByText(/Actualisation impossible/)).not.toBeInTheDocument()
  })
})
