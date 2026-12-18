import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser } from '../auth/types'
import type { LearnerDay } from './api'

/** « Suggérée pour vous » dans « Ma journée » (T-45). Données fictives ; API simulée. */

const LEARNER: CurrentUser = {
  id: 7, first_name: 'Yasmine', last_name: 'Fictive', email: 'yasmine@example.test', username: null,
  role: 'apprenant', role_label: 'Apprenant', permissions: ['cv.view'], home: '/ma-journee',
}

type Company = LearnerDay['companies'][number]
const none = { filiere: null, competences: [] }

function company(id: number, name: string, extra: Partial<Company> = {}): Company {
  return { id, name, sector: 'Banque', floor: '1', table_label: `B${id}`, suggested: false, reasons: none, met: false, ...extra }
}

function day(companies: Company[]): LearnerDay {
  return { event: { id: 1, name: 'JobDating 2026/2027', date: '2026-12-15', location: 'Campus Fictif', description: null, status: 'a_venir' }, companies, program: [] }
}

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function mockApi(data: LearnerDay | (() => Response)) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (url === '/api/v1/me') return json(200, { data: LEARNER })
      if (url === '/api/v1/me/learner-event') return typeof data === 'function' ? data() : json(200, { data })
      if (url.startsWith('/api/v1/')) return json(200, { data: null })
      throw new Error(`Appel inattendu : ${url}`)
    }),
  )
}

function renderDay() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/ma-journee']}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return queryClient
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Suggestions d’entreprises (Ma journée)', () => {
  it('suggérées en premier (ordre du serveur), badge, raisons et compteur', async () => {
    mockApi(
      day([
        company(3, 'Zeta Conseil', { suggested: true, reasons: { filiere: 'JAV – Java', competences: ['Docker', 'Python'] } }),
        company(2, 'Alpha Banque', { suggested: true, reasons: { filiere: null, competences: ['Docker'] } }),
        company(1, 'Beta Assurances'),
      ]),
    )
    renderDay()

    const list = await screen.findByRole('list', { name: 'Entreprises présentes' })
    const items = within(list).getAllByRole('listitem')
    expect(items.map((li) => li.querySelector('p')?.textContent)).toEqual(['Zeta Conseil', 'Alpha Banque', 'Beta Assurances'])
    expect(screen.getByText('dont 2 suggérées pour vous')).toBeInTheDocument()
    expect(within(items[0]).getByText('Suggérée pour vous')).toBeInTheDocument()
    expect(within(items[0]).getByText('Votre filière : JAV – Java · Vos compétences : Docker, Python')).toBeInTheDocument()
    expect(within(items[1]).getByText('Votre compétence : Docker')).toBeInTheDocument()
    expect(within(items[2]).queryByText('Suggérée pour vous')).not.toBeInTheDocument()
  })

  it('aucune suggestion : liste complète, ni badge ni compteur', async () => {
    mockApi(day([company(1, 'Alpha'), company(2, 'Beta')]))
    renderDay()

    const list = await screen.findByRole('list', { name: 'Entreprises présentes' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.queryByText('Suggérée pour vous')).not.toBeInTheDocument()
    expect(screen.queryByText(/suggérées? pour vous/)).not.toBeInTheDocument()
  })

  it('revue constat 1 : actualisation en erreur → dernières informations signalées ; Réessayer en erreur, puis succès', async () => {
    let answer: () => Response = () => json(200, { data: day([company(1, 'Alpha', { suggested: true, reasons: { filiere: null, competences: ['Docker'] } })]) })
    mockApi(() => answer())
    const queryClient = renderDay()

    expect(await screen.findByText('Suggérée pour vous')).toBeInTheDocument()
    answer = () => json(503, { message: 'Indisponible' })
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['me', 'learner-event'] }).catch(() => undefined)
    })
    expect(await screen.findByText(/Actualisation impossible : vous voyez les dernières informations connues/)).toBeInTheDocument()
    expect(screen.getByText('Alpha')).toBeInTheDocument()
    expect(screen.queryByText('Votre journée n’a pas pu être chargée.')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText(/Actualisation impossible/)).toBeInTheDocument()

    answer = () => json(200, { data: day([company(2, 'Beta')]) })
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('Beta')).toBeInTheDocument()
    expect(screen.queryByText('Alpha')).not.toBeInTheDocument()
    expect(screen.queryByText(/Actualisation impossible/)).not.toBeInTheDocument()
    expect(screen.queryByText('Suggérée pour vous')).not.toBeInTheDocument()
  })

  it('contre-revue : « aucun événement » puis actualisation en erreur → une seule alerte et un seul Réessayer', async () => {
    let answer: () => Response = () => json(200, { data: null })
    mockApi(() => answer())
    const queryClient = renderDay()

    expect(await screen.findByText('Aucun événement ne vous concerne pour le moment.')).toBeInTheDocument()
    answer = () => json(503, { message: 'Indisponible' })
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['me', 'learner-event'] }).catch(() => undefined)
    })
    expect(await screen.findByText('Votre journée n’a pas pu être chargée.')).toBeInTheDocument()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Réessayer' })).toHaveLength(1)
    expect(screen.queryByText(/Actualisation impossible/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await screen.findByText('Votre journée n’a pas pu être chargée.')
    expect(screen.getAllByRole('alert')).toHaveLength(1)

    answer = () => json(200, { data: null })
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('Aucun événement ne vous concerne pour le moment.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('événement sans entreprise : message, sans compteur', async () => {
    mockApi(day([]))
    renderDay()

    expect(await screen.findByText('Les entreprises seront bientôt annoncées.')).toBeInTheDocument()
    expect(screen.queryByText(/suggérées? pour vous/)).not.toBeInTheDocument()
  })
})
