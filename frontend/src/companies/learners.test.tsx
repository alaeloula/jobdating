import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser } from '../auth/types'
import type { EventLearner, EventLearnersResponse } from './learnersApi'

/** « Apprenants » de l'espace entreprise (T-23, ENT-02). Données fictives ; API simulée. */

const COMPANY: CurrentUser = {
  id: 9, first_name: 'Entreprise', last_name: 'Fictive', email: null, username: 'entreprise-fictive',
  role: 'entreprise', role_label: 'Entreprise', permissions: ['learners.view', 'cv.view'], home: '/entreprise',
}

const ref = (id: number, label: string) => ({ id, label })

function learner(id: number, extra: Partial<EventLearner> = {}): EventLearner {
  return {
    id, first_name: `Prénom${id}`, last_name: `Nom${id}`, email: `apprenant${id}@example.test`,
    filiere: ref(1, 'JAVA'), campus: ref(1, 'YouCode Fictif'), school_class: ref(1, 'Classe Fictive'), promotion: ref(1, 'Promotion Fictive'),
    has_cv: false, meetings: 0, ...extra,
  }
}

function open(rows: EventLearner[], meta = { current_page: 1, last_page: 1, total: rows.length }, eventId = 1): EventLearnersResponse {
  return {
    state: 'open',
    event: { id: eventId, name: `JobDating Fictif ${eventId}`, date: '2026-12-15', location: 'Campus Fictif' },
    placement: { floor: '1', table_label: 'B12' },
    data: rows,
    meta,
  }
}

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function mockApi(list: (url: string) => Response | Promise<Response>) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (url === '/api/v1/me') return json(200, { data: COMPANY })
      if (url.startsWith('/api/v1/referentials/filieres/options')) {
        return json(200, { data: [{ id: 1, label: 'JAVA', active: true }, { id: 2, label: 'COBOL', active: false }] })
      }
      if (url.startsWith('/api/v1/referentials/')) return json(200, { data: [] })
      if (url.startsWith('/api/v1/me/event-learners')) {
        calls.push(url.replace('/api/v1/me/event-learners', ''))
        return list(url)
      }
      throw new Error(`Appel inattendu : ${url}`)
    }),
  )
  return calls
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/entreprise/apprenants']}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return queryClient
}

const searchBox = () => screen.findByLabelText('Nom, prénom ou e-mail du badge')

// Ces tests vérifient aussi le tableau : il est choisi d'avance (cartes par défaut depuis T-48).
beforeEach(() => {
  localStorage.setItem('jobdating.apprenants.vue', 'table')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.removeItem('jobdating.apprenants.vue')
})

describe('Apprenants (espace entreprise)', () => {
  it('liste, compteur, en-tête issu de la réponse, initiales, e-mail et CV dans les deux présentations', async () => {
    const leak = { ...learner(1, { has_cv: true }), cnie: 'ZZ987654', phone: '0611223344' } as EventLearner
    mockApi(() => json(200, open([leak, learner(2)])))
    renderPage()

    expect(await screen.findByText('2 apprenants inscrits correspondent')).toBeInTheDocument()
    expect(screen.getByText('JobDating Fictif 1 · 15/12/2026')).toBeInTheDocument()
    expect(screen.getByText('Étage 1, table B12')).toBeInTheDocument()
    const cards = screen.getByRole('list', { name: 'Apprenants inscrits' })
    const table = screen.getByRole('table', { name: 'Apprenants inscrits' })
    for (const view of [cards, table]) {
      expect(within(view).getByText('Prénom1 Nom1')).toBeInTheDocument()
      expect(within(view).getByText('apprenant1@example.test')).toBeInTheDocument()
      expect(within(view).getAllByText('CV disponible')).toHaveLength(1)
      expect(within(view).getAllByText('PN')).toHaveLength(2)
    }
    expect(screen.queryByText(/ZZ987654|0611223344/)).not.toBeInTheDocument()
    // Chaque ligne ouvre la fiche (T-24) : un bouton par apprenant dans chaque présentation.
    expect(within(cards).getByRole('button', { name: 'Voir la fiche de Prénom1 Nom1' })).toBeInTheDocument()
    expect(within(table).getByRole('button', { name: 'Voir la fiche de Prénom1 Nom1' })).toBeInTheDocument()
  })

  it('recherche lancée une seule fois après la pause de frappe', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const calls = mockApi((url) => json(200, open(url.includes('search=') ? [learner(3)] : [learner(1), learner(2)])))
    renderPage()

    const box = await searchBox()
    await screen.findByText('2 apprenants inscrits correspondent')
    for (const value of ['s', 'sa', 'sar', 'sara']) fireEvent.change(box, { target: { value } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350)
    })
    expect(await screen.findByText('1 apprenant inscrit correspond')).toBeInTheDocument()
    expect(calls).toEqual(['', '?search=sara'])
  })

  it('réponse tardive d’une ancienne saisie ignorée', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let releaseOld: (r: Response) => void = () => undefined
    mockApi((url) => {
      if (url.includes('search=sara')) return new Promise<Response>((resolve) => (releaseOld = resolve))
      if (url.includes('search=karim')) return json(200, open([learner(5, { first_name: 'Karim', last_name: 'Fictif' })]))
      return json(200, open([learner(1)]))
    })
    renderPage()

    const box = await searchBox()
    await screen.findByText('1 apprenant inscrit correspond')
    fireEvent.change(box, { target: { value: 'sara' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350)
    })
    fireEvent.change(box, { target: { value: 'karim' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350)
    })
    expect(await screen.findAllByText('Karim Fictif')).toHaveLength(2)
    await act(async () => {
      releaseOld(json(200, open([learner(7, { first_name: 'Sara', last_name: 'Fictive' })])))
    })
    expect(screen.getAllByText('Karim Fictif')).toHaveLength(2)
    expect(screen.queryByText('Sara Fictive')).not.toBeInTheDocument()
  })

  it('autre événement courant dans la réponse : retour en page 1', async () => {
    const calls = mockApi((url) =>
      url.includes('page=2')
        ? json(200, open([learner(80)], { current_page: 2, last_page: 2, total: 51 }, 2))
        : json(200, open([learner(1)], { current_page: 1, last_page: 2, total: 51 }, calls.length > 1 ? 2 : 1)),
    )
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Suivant' }))
    await waitFor(() => expect(calls).toEqual(['', '?page=2', '']))
    expect(await screen.findByText(/JobDating Fictif 2/)).toBeInTheDocument()
    expect(screen.getByText('Page 1 sur 2')).toBeInTheDocument()
  })

  it('revue constat 1 : page 1 du nouvel événement en échec → pas de retour en page 2, Réessayer relit la page 1', async () => {
    let pageOneCalls = 0
    const calls = mockApi((url) => {
      if (url.includes('page=2')) return json(200, open([learner(80)], { current_page: 2, last_page: 2, total: 51 }, 2))
      pageOneCalls += 1
      if (pageOneCalls === 1) return json(200, open([learner(1)], { current_page: 1, last_page: 2, total: 51 }, 1))
      if (pageOneCalls === 2) return json(500, { message: 'Erreur serveur.' })
      return json(200, open([learner(2, { first_name: 'Nouvel', last_name: 'Événement' })], { current_page: 1, last_page: 2, total: 51 }, 2))
    })
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Suivant' }))
    expect(await screen.findByText(/n’a pas pu être mise à jour/)).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(calls).toEqual(['', '?page=2', ''])
    // Jamais les lignes de l'ancien événement.
    expect(screen.queryByText('Prénom1 Nom1')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findAllByText('Nouvel Événement')).toHaveLength(2)
    expect(calls).toEqual(['', '?page=2', '', ''])
    expect(screen.getByText('Page 1 sur 2')).toBeInTheDocument()
  })

  it('revue constat 2 : page devenue hors limites → retour à la dernière page valide', async () => {
    const calls = mockApi((url) =>
      url.includes('page=2')
        ? json(200, open([], { current_page: 2, last_page: 1, total: 49 }))
        : json(200, open([learner(1)], calls.length > 1 ? { current_page: 1, last_page: 1, total: 49 } : { current_page: 1, last_page: 2, total: 51 })),
    )
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Suivant' }))
    expect(await screen.findByText('49 apprenants inscrits correspondent')).toBeInTheDocument()
    await waitFor(() => expect(calls).toEqual(['', '?page=2', '']))
    expect(await screen.findAllByText('Prénom1 Nom1')).toHaveLength(2)
    expect(screen.queryByText(/Aucun résultat/)).not.toBeInTheDocument()
  })

  it('revue constat 3 : « Mise à jour… » pendant la relecture de la même liste', async () => {
    let release: (r: Response) => void = () => undefined
    let calls = 0
    mockApi(() => {
      calls += 1
      return calls === 1 ? json(200, open([learner(1)])) : new Promise<Response>((resolve) => (release = resolve))
    })
    const queryClient = renderPage()

    await screen.findByText('1 apprenant inscrit correspond')
    await act(async () => {
      void queryClient.invalidateQueries({ queryKey: ['event-learners'] })
    })
    expect(await screen.findByText(/Mise à jour…/)).toBeInTheDocument()
    expect(screen.getAllByText('Prénom1 Nom1')).toHaveLength(2)
    await act(async () => {
      release(json(200, open([learner(1)])))
    })
    await waitFor(() => expect(screen.queryByText(/Mise à jour…/)).not.toBeInTheDocument())
  })

  it('filtres (inactives marquées) et « CV disponible » : retour en page 1', async () => {
    const calls = mockApi((url) => json(200, open([learner(1)], { current_page: url.includes('page=2') ? 2 : 1, last_page: 2, total: 51 })))
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Suivant' }))
    await screen.findByText('Page 2 sur 2')
    const filiere = screen.getByRole('combobox', { name: 'Filière' })
    expect(await within(filiere).findByRole('option', { name: 'COBOL (inactive)' })).toBeInTheDocument()
    fireEvent.change(filiere, { target: { value: '2' } })
    await screen.findByText('Page 1 sur 2')
    fireEvent.click(screen.getByRole('button', { name: 'CV disponible' }))
    await waitFor(() => expect(calls.at(-1)).toBe('?filiere_id=2&cv=with'))
    expect(screen.getByRole('button', { name: 'CV disponible' })).toHaveAttribute('aria-pressed', 'true')
    expect(calls).toEqual(['', '?page=2', '?filiere_id=2', '?filiere_id=2&cv=with'])
  })

  it('« Mise à jour… » pendant le rechargement d’une liste déjà affichée', async () => {
    let release: (r: Response) => void = () => undefined
    mockApi((url) => (url.includes('cv=with') ? new Promise<Response>((resolve) => (release = resolve)) : json(200, open([learner(1)]))))
    renderPage()

    await screen.findByText('1 apprenant inscrit correspond')
    fireEvent.click(screen.getByRole('button', { name: 'CV disponible' }))
    expect(await screen.findByText(/Mise à jour…/)).toBeInTheDocument()
    await act(async () => {
      release(json(200, open([])))
    })
    expect(await screen.findByText('0 apprenant inscrit correspond')).toBeInTheDocument()
    expect(screen.queryByText(/Mise à jour…/)).not.toBeInTheDocument()
  })

  it('erreur puis Réessayer', async () => {
    let attempts = 0
    mockApi(() => {
      attempts += 1
      return attempts === 1 ? json(500, { message: 'Erreur serveur.' }) : json(200, open([learner(1)]))
    })
    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('Erreur serveur.')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('1 apprenant inscrit correspond')).toBeInTheDocument()
  })

  it('aucun résultat : message vers l’équipe CME', async () => {
    mockApi(() => json(200, open([])))
    renderPage()

    expect(await screen.findByText(/L’apprenant n’est peut-être pas inscrit à l’événement : orientez-le vers l’équipe CME/)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('entreprise non participante : message, aucune ligne ni compteur', async () => {
    mockApi(() => json(200, { state: 'not_participating', event: null, placement: null, data: [], meta: null }))
    renderPage()

    expect(await screen.findByText(/Votre entreprise ne participe pas à l’événement de cette année/)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByText(/inscrits? correspond/)).not.toBeInTheDocument()
  })
})
