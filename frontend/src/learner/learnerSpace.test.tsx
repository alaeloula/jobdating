import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import { useEffect } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import { meQueryKey } from '../auth/queries'
import type { CurrentUser } from '../auth/types'
import type { LearnerDay } from '../events/api'
import { applyFilters, floorOptions, normalize, sectorOptions } from './companyFilters'

/** Espace apprenant : « Ma journée » et « Entreprises » (T-40). Données fictives ; API simulée. */

const LEARNER: CurrentUser = {
  id: 7, first_name: 'Yasmine', last_name: 'Fictive', email: 'yasmine@example.test', username: null,
  role: 'apprenant', role_label: 'Apprenant', permissions: ['cv.view', 'program.view'], home: '/ma-journee',
}

type Company = LearnerDay['companies'][number]
const none = { filiere: null, competences: [] }

function company(id: number, name: string, extra: Partial<Company> = {}): Company {
  return { id, name, sector: null, floor: null, table_label: null, suggested: false, reasons: none, met: false, ...extra }
}

function day(companies: Company[]): LearnerDay {
  return { event: { id: 1, name: 'JobDating 2026/2027', date: '2027-01-28', location: 'Campus Fictif', description: null, status: 'a_venir' }, companies, program: [] }
}

const CV = { version: 'v1', source: 'plateforme_cme', added_at: '2026-11-20T10:00:00Z' }

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

type Answer = () => Response | Promise<Response>

function mockApi(event: Answer, cv: Answer = () => json(200, { data: null })) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (url === '/api/v1/me') return json(200, { data: LEARNER })
      if (url === '/api/v1/me/learner-event') return event()
      if (url === '/api/v1/me/cv') return cv()
      throw new Error(`Appel inattendu : ${url}`)
    }),
  )
  return calls
}

let location = ''
function LocationProbe() {
  const current = useLocation()
  useEffect(() => {
    location = `${current.pathname}${current.search}`
  }, [current])
  return null
}

function renderAt(path: string, cached?: LearnerDay) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  // Liste déjà en cache (visite de « Ma journée ») : relue à l'ouverture de la page. La session aussi
  // (déjà connue dans l'application), pour que la page s'affiche même hors connexion.
  if (cached) {
    queryClient.setQueryData(['me', 'learner-event'], cached)
    queryClient.setQueryData(meQueryKey, LEARNER)
  }
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return queryClient
}

function names(): string[] {
  const list = screen.getByRole('list', { name: 'Entreprises présentes' })
  return within(list)
    .getAllByRole('listitem')
    .map((li) => li.querySelector('p')?.textContent ?? '')
}

/** Cinq entreprises (plus que le résumé de 3), suggérées d'abord comme le serveur les envoie. */
const FIVE = [
  company(5, 'Zeta Conseil', { suggested: true, reasons: { filiere: null, competences: ['Docker'] }, sector: 'Banque', floor: '1', table_label: 'B12' }),
  company(1, 'Alpha Assurances', { sector: 'Assurance', floor: '2', table_label: 'C03' }),
  company(2, 'Béta Banque', { sector: ' banque ', floor: null, table_label: 'B14' }),
  company(3, 'École Numérique', { sector: null, floor: 'Étage A', table_label: null }),
  company(4, 'Gamma Data', { sector: 'Assurance', floor: 'etage  a', table_label: 'A1' }),
]

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Filtres (fonctions)', () => {
  it('normalisation : accents, majuscules, espaces des bords et internes', () => {
    expect(normalize('  École   NUMÉRIQUE ')).toBe('ecole numerique')
  })

  it('options sur la liste complète : variantes regroupées, valeur manquante en dernier, sans collision', () => {
    const list = [...FIVE, company(6, 'Delta', { floor: 'Étage non renseigné' })]
    expect(sectorOptions(list)).toEqual([
      { value: 's:assurance', label: 'Assurance' },
      { value: 's:banque', label: 'Banque' },
      { value: 'aucun', label: 'Secteur non renseigné' },
    ])
    // Table seule (Béta) et rien du tout (Delta n'a qu'un étage nommé comme l'option) : « Étage non renseigné ».
    expect(floorOptions(list)).toEqual([
      { value: 'f:1', label: '1' },
      { value: 'f:2', label: '2' },
      { value: 'f:etage a', label: 'Étage A' },
      { value: 'f:etage non renseigne', label: 'Étage non renseigné' },
      { value: 'aucun', label: 'Étage non renseigné' },
    ])
    expect(applyFilters(list, { q: '', sector: '', floor: 'aucun' }).map((c) => c.name)).toEqual(['Béta Banque'])
    expect(applyFilters(list, { q: '', sector: '', floor: 'f:etage non renseigne' }).map((c) => c.name)).toEqual(['Delta'])
    expect(applyFilters(list, { q: '', sector: 's:banque', floor: '' }).map((c) => c.name)).toEqual(['Zeta Conseil', 'Béta Banque'])
  })
})

describe('« Ma journée » (T-40)', () => {
  it('3 premières dans l’ordre du serveur, « Tout voir (5) » vers « Entreprises » ; CV disponible avec date', async () => {
    mockApi(() => json(200, { data: day(FIVE) }), () => json(200, { data: CV }))
    renderAt('/ma-journee')

    await screen.findByText('Zeta Conseil')
    expect(names()).toEqual(['Zeta Conseil', 'Alpha Assurances', 'Béta Banque'])
    expect(screen.getByText('dont 1 suggérée pour vous')).toBeInTheDocument()
    expect(await screen.findByText('CV disponible pour les entreprises · ajouté le 20/11/2026')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Tout voir (5)' }))
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises'))
    expect(await screen.findByRole('heading', { name: 'Entreprises présentes', level: 1 })).toBeInTheDocument()
    expect(names()).toEqual(FIVE.map((c) => c.name))
  })

  it('moins de 3 entreprises ; aucune ; CV manquant', async () => {
    let companies = [company(1, 'Alpha')]
    mockApi(() => json(200, { data: day(companies) }))
    const queryClient = renderAt('/ma-journee')

    expect(await screen.findByText('Alpha')).toBeInTheDocument()
    expect(names()).toEqual(['Alpha'])
    expect(await screen.findByText('CV manquant : contactez l’équipe CME')).toBeInTheDocument()

    companies = []
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['me', 'learner-event'] })
    })
    expect(await screen.findByText('Les entreprises seront bientôt annoncées.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Tout voir/ })).not.toBeInTheDocument()
  })

  it('sans événement : l’état du CV reste affiché', async () => {
    mockApi(() => json(200, { data: null }), () => json(200, { data: CV }))
    renderAt('/ma-journee')

    expect(await screen.findByText('Aucun événement ne vous concerne pour le moment.')).toBeInTheDocument()
    expect(await screen.findByText(/CV disponible pour les entreprises/)).toBeInTheDocument()
  })

  it('deux requêtes indépendantes : événement en erreur / CV réussi, puis CV en erreur / événement réussi ; reprises ciblées', async () => {
    let event: Answer = () => json(503, { message: 'Indisponible' })
    let cv: Answer = () => json(200, { data: CV })
    const calls = mockApi(() => event(), () => cv())
    renderAt('/ma-journee')

    expect(await screen.findByText('Votre journée n’a pas pu être chargée.')).toBeInTheDocument()
    expect(await screen.findByText(/CV disponible pour les entreprises/)).toBeInTheDocument()

    // Réessayer de la journée : ne relance que la journée.
    event = () => json(200, { data: day([company(1, 'Alpha')]) })
    const cvCalls = calls.filter((u) => u === '/api/v1/me/cv').length
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('Alpha')).toBeInTheDocument()
    expect(calls.filter((u) => u === '/api/v1/me/cv').length).toBe(cvCalls)
  })

  it('CV en erreur seul : la journée reste affichée ; l’erreur remplace l’ancien état ; reprise du CV seul', async () => {
    let cv: Answer = () => json(200, { data: CV })
    const calls = mockApi(() => json(200, { data: day(FIVE) }), () => cv())
    const queryClient = renderAt('/ma-journee')

    expect(await screen.findByText(/CV disponible pour les entreprises/)).toBeInTheDocument()
    cv = () => json(503, { message: 'Indisponible' })
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['me', 'cv'] }).catch(() => undefined)
    })
    expect(await screen.findByText('L’état de votre CV n’a pas pu être vérifié.')).toBeInTheDocument()
    // Ni ancienne disponibilité, ni faux « manquant ».
    expect(screen.queryByText(/CV disponible pour les entreprises/)).not.toBeInTheDocument()
    expect(screen.queryByText(/CV manquant/)).not.toBeInTheDocument()
    expect(screen.getByText('Zeta Conseil')).toBeInTheDocument()

    // CV retiré entre-temps : la reprise montre « manquant » ; la journée n'est pas relancée.
    cv = () => json(200, { data: null })
    const eventCalls = calls.filter((u) => u === '/api/v1/me/learner-event').length
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('CV manquant : contactez l’équipe CME')).toBeInTheDocument()
    expect(screen.queryByText('L’état de votre CV n’a pas pu être vérifié.')).not.toBeInTheDocument()
    expect(calls.filter((u) => u === '/api/v1/me/learner-event').length).toBe(eventCalls)

    // « manquant » → erreur → disponible.
    cv = () => json(503, { message: 'Indisponible' })
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['me', 'cv'] }).catch(() => undefined)
    })
    expect(await screen.findByText('L’état de votre CV n’a pas pu être vérifié.')).toBeInTheDocument()
    expect(screen.queryByText(/CV manquant/)).not.toBeInTheDocument()
    cv = () => json(200, { data: CV })
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText(/CV disponible pour les entreprises/)).toBeInTheDocument()
  })

  it('réponse retardée de l’une sans bloquer l’autre', async () => {
    let releaseCv: (() => void) | null = null
    mockApi(
      () => json(200, { data: day([company(1, 'Alpha')]) }),
      () =>
        new Promise<Response>((resolve) => {
          releaseCv = () => resolve(json(200, { data: CV }))
        }),
    )
    renderAt('/ma-journee')

    expect(await screen.findByText('Alpha')).toBeInTheDocument()
    expect(screen.getByText('Vérification de votre CV…')).toBeInTheDocument()
    await act(async () => {
      releaseCv?.()
    })
    expect(await screen.findByText(/CV disponible pour les entreprises/)).toBeInTheDocument()
  })
})

describe('« Entreprises » (T-40)', () => {
  it('menu : onglet « Entreprises » actif, « Ma journée » non actif', async () => {
    mockApi(() => json(200, { data: day(FIVE) }))
    renderAt('/ma-journee/entreprises')

    const nav = await screen.findByRole('navigation', { name: 'Navigation principale' })
    await screen.findByText('Zeta Conseil')
    expect(within(nav).getByRole('link', { name: 'Entreprises' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Ma journée' })).not.toHaveAttribute('aria-current')
  })

  it('liste complète avec badge ; recherche sans accents ni majuscules ; filtres secteur et étage ; aucun résultat puis Effacer', async () => {
    mockApi(() => json(200, { data: day(FIVE) }))
    renderAt('/ma-journee/entreprises')

    await screen.findByText('Zeta Conseil')
    expect(names()).toEqual(FIVE.map((c) => c.name))
    expect(screen.getByText('Suggérée pour vous')).toBeInTheDocument()
    expect(screen.getByText('5 entreprises')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Rechercher une entreprise'), { target: { value: '  ECOLE ' } })
    expect(names()).toEqual(['École Numérique'])
    expect(screen.getByText('1 résultat sur 5')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }))
    fireEvent.change(screen.getByLabelText('Secteur'), { target: { value: 's:banque' } })
    expect(names()).toEqual(['Zeta Conseil', 'Béta Banque'])
    fireEvent.change(screen.getByLabelText('Étage'), { target: { value: 'aucun' } })
    expect(names()).toEqual(['Béta Banque'])
    expect(location).toBe('/ma-journee/entreprises?secteur=s%3Abanque&etage=aucun')

    fireEvent.change(screen.getByLabelText('Secteur'), { target: { value: 'aucun' } })
    expect(screen.getByText('Aucune entreprise ne correspond à votre recherche.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }))
    expect(names()).toHaveLength(5)
    expect(location).toBe('/ma-journee/entreprises')

    fireEvent.change(screen.getByLabelText('Étage'), { target: { value: 'f:etage a' } })
    expect(names()).toEqual(['École Numérique', 'Gamma Data'])
  })

  it('lien direct avec réponse retardée : filtres gardés ; valeur inconnue retirée sans perdre la recherche', async () => {
    let release: (() => void) | null = null
    mockApi(
      () =>
        new Promise<Response>((resolve) => {
          release = () => resolve(json(200, { data: day(FIVE) }))
        }),
    )
    renderAt('/ma-journee/entreprises?q=a&secteur=s%3AAssurance&etage=f%3A9')

    expect(await screen.findByText('Chargement…')).toBeInTheDocument()
    await waitFor(() => expect(release).not.toBeNull())
    expect(location).toBe('/ma-journee/entreprises?q=a&secteur=s%3AAssurance&etage=f%3A9')
    await act(async () => {
      release?.()
    })
    await screen.findByText('Alpha Assurances')
    await waitFor(() => expect(location).toBe('/ma-journee/entreprises?q=a&secteur=s%3AAssurance'))
    expect(screen.getByLabelText('Secteur')).toHaveValue('s:assurance')
    expect(screen.getByLabelText('Rechercher une entreprise')).toHaveValue('a')
    expect(names()).toEqual(['Alpha Assurances', 'Gamma Data'])
  })

  it('revue du code, constat 1 : ancienne liste en cache, relecture retardée → filtres valides pour la nouvelle liste gardés', async () => {
    const oldList = day([company(1, 'Alpha banque', { sector: 'Banque', floor: '1' })])
    const newList = day([company(2, 'Alpha industrie', { sector: 'Industrie', floor: '2' }), company(1, 'Alpha banque', { sector: 'Banque', floor: '1' })])
    let release: (() => void) | null = null
    mockApi(
      () =>
        new Promise<Response>((resolve) => {
          release = () => resolve(json(200, { data: newList }))
        }),
    )
    const url = '/ma-journee/entreprises?q=Alpha&secteur=s%3Aindustrie&etage=f%3A2'
    renderAt(url, oldList)

    await waitFor(() => expect(release).not.toBeNull())
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    // Pendant la relecture, l'ancienne liste ne sert pas à juger les filtres.
    expect(location).toBe(url)
    await act(async () => {
      release?.()
    })
    await waitFor(() => expect(names()).toEqual(['Alpha industrie']))
    expect(location).toBe(url)
    expect(screen.getByLabelText('Secteur')).toHaveValue('s:industrie')
    expect(screen.getByLabelText('Étage')).toHaveValue('f:2')
  })

  it('revue du code, constat 1 : ancienne liste en cache, relecture en échec → adresse inchangée', async () => {
    mockApi(() => json(503, { message: 'Indisponible' }))
    const url = '/ma-journee/entreprises?secteur=s%3Aindustrie'
    renderAt(url, day([company(1, 'Alpha banque', { sector: 'Banque', floor: '1' })]))

    expect(await screen.findByText(/Actualisation impossible : vous voyez les dernières informations connues/)).toBeInTheDocument()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(location).toBe(url)
  })

  it('contre-revue : ancienne liste en cache, lecture suspendue hors connexion → adresse inchangée, filtres gardés au retour du réseau', async () => {
    const newList = day([company(2, 'Alpha industrie', { sector: 'Industrie', floor: '2' }), company(1, 'Alpha banque', { sector: 'Banque', floor: '1' })])
    const calls = mockApi(() => json(200, { data: newList }))
    onlineManager.setOnline(false)
    try {
      const url = '/ma-journee/entreprises?q=Alpha&secteur=s%3Aindustrie&etage=f%3A2'
      renderAt(url, day([company(1, 'Alpha banque', { sector: 'Banque', floor: '1' })]))

      await screen.findByLabelText('Secteur')
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50))
      })
      // Lecture suspendue : aucun appel, l'ancienne liste ne sert pas à juger les filtres.
      expect(calls.filter((u) => u === '/api/v1/me/learner-event')).toHaveLength(0)
      expect(location).toBe(url)

      await act(async () => {
        onlineManager.setOnline(true)
      })
      await waitFor(() => expect(names()).toEqual(['Alpha industrie']))
      expect(location).toBe(url)
    } finally {
      onlineManager.setOnline(true)
    }
  })

  it('erreur ou aucun événement : l’adresse n’est pas modifiée', async () => {
    mockApi(() => json(503, { message: 'Indisponible' }))
    renderAt('/ma-journee/entreprises?etage=f%3A9')

    expect(await screen.findByText('Les entreprises n’ont pas pu être chargées.')).toBeInTheDocument()
    // Laisse passer une éventuelle navigation déclenchée après l'affichage (contrôle négatif).
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(location).toBe('/ma-journee/entreprises?etage=f%3A9')
  })

  it('aucun événement puis erreur : une seule alerte et un seul Réessayer, puis succès', async () => {
    let answer: Answer = () => json(200, { data: null })
    mockApi(() => answer())
    const queryClient = renderAt('/ma-journee/entreprises')

    expect(await screen.findByText('Aucun événement ne vous concerne pour le moment.')).toBeInTheDocument()
    answer = () => json(503, { message: 'Indisponible' })
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['me', 'learner-event'] }).catch(() => undefined)
    })
    expect(await screen.findByText('Les entreprises n’ont pas pu être chargées.')).toBeInTheDocument()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Réessayer' })).toHaveLength(1)

    answer = () => json(200, { data: day(FIVE) })
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('Zeta Conseil')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('actualisation en erreur avec données : dernières informations signalées, liste gardée', async () => {
    let answer: Answer = () => json(200, { data: day(FIVE) })
    mockApi(() => answer())
    const queryClient = renderAt('/ma-journee/entreprises')

    await screen.findByText('Zeta Conseil')
    answer = () => json(503, { message: 'Indisponible' })
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['me', 'learner-event'] }).catch(() => undefined)
    })
    expect(await screen.findByText(/Actualisation impossible : vous voyez les dernières informations connues/)).toBeInTheDocument()
    expect(names()).toHaveLength(5)
    expect(screen.queryByText('Les entreprises n’ont pas pu être chargées.')).not.toBeInTheDocument()
  })
})
