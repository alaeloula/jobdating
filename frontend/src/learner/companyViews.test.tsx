import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser } from '../auth/types'
import type { LearnerDay } from '../events/api'

/** Page « Entreprises » de l'apprenant : Cartes par défaut, bascule Liste (T-47). Données fictives ; API simulée. */

const LEARNER: CurrentUser = {
  id: 7, first_name: 'Yasmine', last_name: 'Fictive', email: 'yasmine@example.test', username: null,
  role: 'apprenant', role_label: 'Apprenant', permissions: ['cv.view', 'program.view'], home: '/ma-journee',
}

type Company = LearnerDay['companies'][number]

function company(id: number, name: string, extra: Partial<Company> = {}): Company {
  return { id, name, sector: null, floor: null, table_label: null, suggested: false, reasons: { filiere: null, competences: [] }, met: false, ...extra }
}

const COMPANIES = [
  company(1, 'Entreprise Démo', { sector: 'ERP', floor: '1', table_label: 'B12', suggested: true, reasons: { filiere: null, competences: ['.NET'] } }),
  company(2, 'Atlas Fictif Conseil', { floor: '2', table_label: 'C03' }),
  company(3, 'Banque Imaginaire', { sector: 'Banque' }),
]

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function renderAt(path: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (url === '/api/v1/me') return json(200, { data: LEARNER })
      if (url === '/api/v1/me/learner-event') {
        return json(200, { data: { event: { id: 1, name: 'JobDating 2026/2027', date: '2027-01-28', location: 'Campus Fictif', description: null, status: 'a_venir' }, companies: COMPANIES, program: [] } })
      }
      if (url === '/api/v1/me/cv') return json(200, { data: null })
      throw new Error(`Appel inattendu : ${url}`)
    }),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('Vue Cartes (T-47)', () => {
  it('cartes par défaut : bascule « Cartes » active, aucune liste compacte', async () => {
    renderAt('/ma-journee/entreprises')

    const cards = await screen.findByRole('list', { name: 'Entreprises présentes' })
    expect(within(cards).getAllByRole('listitem')).toHaveLength(3)
    expect(cards).not.toHaveClass('lg:hidden')
    const toggle = screen.getByRole('group', { name: 'Affichage' })
    expect(toggle).toHaveClass('hidden', 'lg:inline-flex')
    expect(within(toggle).getByRole('button', { name: 'Cartes' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('list', { name: 'Entreprises présentes, vue en liste' })).not.toBeInTheDocument()
  })

  it('contenu d’une carte : emplacement en grand, secteur, suggestion et raison ; sans emplacement : « à venir »', async () => {
    renderAt('/ma-journee/entreprises')

    const [suggested, atlas, bank] = within(await screen.findByRole('list', { name: 'Entreprises présentes' })).getAllByRole('listitem')
    expect(within(suggested).getByText('Suggérée pour vous')).toBeInTheDocument()
    expect(within(suggested).getByText('Votre compétence : .NET')).toBeInTheDocument()
    expect(within(suggested).getByText('ERP')).toBeInTheDocument()
    expect(within(suggested).getByText('Étage').nextElementSibling).toHaveTextContent('1')
    expect(within(suggested).getByText('Table').nextElementSibling).toHaveTextContent('B12')

    expect(within(atlas).getByText('Secteur non renseigné')).toBeInTheDocument()
    expect(within(atlas).queryByText('Suggérée pour vous')).not.toBeInTheDocument()
    expect(within(bank).getByText('Emplacement à venir')).toBeInTheDocument()
  })

  it('Liste : lignes compactes, cartes cachées sur ordinateur (gardées sur mobile), choix mémorisé', async () => {
    const first = renderAt('/ma-journee/entreprises')

    fireEvent.click(await screen.findByRole('button', { name: 'Liste' }))
    const rows = screen.getByRole('list', { name: 'Entreprises présentes, vue en liste' })
    expect(rows).toHaveClass('hidden', 'lg:block')
    expect(within(rows).getAllByRole('listitem')).toHaveLength(3)
    expect(within(rows).getByText('Étage 1 · B12')).toBeInTheDocument()
    expect(within(rows).getByText('À venir')).toBeInTheDocument()
    expect(within(rows).getByText('Suggérée')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Entreprises présentes' })).toHaveClass('lg:hidden')
    expect(screen.getByRole('button', { name: 'Liste' })).toHaveAttribute('aria-pressed', 'true')
    expect(localStorage.getItem('jobdating.entreprises.vue')).toBe('list')

    // Nouvelle visite : le choix est repris.
    first.unmount()
    renderAt('/ma-journee/entreprises')
    expect(await screen.findByRole('list', { name: 'Entreprises présentes, vue en liste' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cartes' }))
    expect(screen.queryByRole('list', { name: 'Entreprises présentes, vue en liste' })).not.toBeInTheDocument()
    expect(localStorage.getItem('jobdating.entreprises.vue')).toBe('cards')
  })

  it('stockage indisponible : cartes par défaut, la bascule fonctionne quand même', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Stockage bloqué')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Stockage bloqué')
    })
    renderAt('/ma-journee/entreprises')

    expect(await screen.findByRole('button', { name: 'Cartes' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Liste' }))
    expect(screen.getByRole('list', { name: 'Entreprises présentes, vue en liste' })).toBeInTheDocument()
  })

  it('« Ma journée » : les 3 entreprises du résumé utilisent la même carte', async () => {
    renderAt('/ma-journee')

    const list = await screen.findByRole('list', { name: 'Entreprises présentes' })
    expect(list).toHaveClass('grid')
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(within(items[0]).getByText('Table').nextElementSibling).toHaveTextContent('B12')
    expect(within(items[2]).getByText('Emplacement à venir')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Affichage' })).not.toBeInTheDocument()
  })
})

describe('Revue du code T-47', () => {
  it('constat 1 : en vue Liste, la colonne emplacement est bornée et peut rétrécir (valeurs de 50 caractères)', async () => {
    renderAt('/ma-journee/entreprises')
    fireEvent.click(await screen.findByRole('button', { name: 'Liste' }))

    const row = within(screen.getByRole('list', { name: 'Entreprises présentes, vue en liste' })).getAllByRole('listitem')[0]
    const place = within(row).getByText('Étage 1 · B12')
    expect(place).toHaveClass('min-w-0', 'max-w-[35%]', 'break-words')
    expect(place).not.toHaveClass('shrink-0')
  })

  it('constat 2 : libellés « Étage » et « Table » assez contrastés (slate-600)', async () => {
    renderAt('/ma-journee/entreprises')
    const card = within(await screen.findByRole('list', { name: 'Entreprises présentes' })).getAllByRole('listitem')[0]
    expect(within(card).getByText('Étage')).toHaveClass('text-slate-600')
    expect(within(card).getByText('Table')).toHaveClass('text-slate-600')
  })
})

describe('Contre-revue du code T-47', () => {
  it('raison de suggestion : peut rétrécir et passer à la ligne dans la carte (mot très long)', async () => {
    renderAt('/ma-journee/entreprises')
    const card = within(await screen.findByRole('list', { name: 'Entreprises présentes' })).getAllByRole('listitem')[0]
    expect(within(card).getByText('Votre compétence : .NET')).toHaveClass('min-w-0', 'break-words')
  })
})
