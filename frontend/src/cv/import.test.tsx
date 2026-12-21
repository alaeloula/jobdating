import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser } from '../auth/types'
import type { Learner } from '../learners/api'
import type { CvImportSummary } from './api'

/** Import depuis la plateforme CME (T-22). Données fictives uniquement ; API simulée. */

const CME: CurrentUser = {
  id: 2, first_name: 'Membre', last_name: 'Fictif', email: 'cme@example.test', username: null,
  role: 'cme', role_label: 'Équipe CME', permissions: ['learners.view', 'cv.view', 'cv.upload', 'cv.history'], home: '/pilotage',
}

const ref = (id: number, label: string) => ({ id, label, active: true })

function learner(id: number): Learner {
  return {
    id, first_name: `Prénom${id}`, last_name: 'Fictif', email: `apprenant${id}@example.test`,
    campus: ref(1, 'YouCode Fictif'), promotion: ref(1, 'Promotion Fictive'), school_class: ref(1, 'Classe Fictive'), filiere: ref(1, 'JAVA'),
    competences: [], status: 'actif', cv: null,
  }
}

const IMPORTED = { version: '00000000-0000-4000-8000-00000000000b', source: 'plateforme_cme' as const, added_at: '2026-11-27T10:00:00Z', added_by_name: 'Membre Fictif', size: 2048 }

function summary(id: number, status: CvImportSummary['status'], counts: Partial<CvImportSummary['counts']> = {}, total = 3): CvImportSummary {
  const c = { imported: 0, unchanged: 0, failed: 0, ...counts }
  return {
    id, status, error: status === 'echec' ? 'Import interrompu' : null, total,
    counts: { ...c, not_processed: total - c.imported - c.unchanged - c.failed, ...counts },
    author: 'Membre Fictif', created_at: '2026-11-27T10:00:00Z', finished_at: status === 'termine' || status === 'echec' ? '2026-11-27T10:05:00Z' : null,
  }
}

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

interface Call {
  method: string
  url: string
  body: Record<string, unknown> | undefined
}

const LIST = { data: [learner(1), learner(2), learner(3)], meta: { current_page: 1, last_page: 1, total: 3 }, counts: { without_cv: 3 } }

/** API simulée : la liste et le dernier import ont une réponse par défaut, `handler` décide du reste. */
function mockApi(handler: (call: Call) => Response | Promise<Response> | undefined, latest: () => unknown = () => ({ data: null, enabled: true })) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const raw = init?.body
      const call: Call = { method: init?.method ?? 'GET', url: String(input), body: raw ? JSON.parse(String(raw)) : undefined }
      calls.push(call)
      if (call.url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (call.url === '/api/v1/me') return json(200, { data: CME })
      if (call.url.startsWith('/api/v1/referentials/')) return json(200, { data: [] })
      const response = await handler(call)
      if (response) return response
      if (call.url === '/api/v1/learners/search') return json(200, LIST)
      if (call.url === '/api/v1/cv-imports/latest') return json(200, latest())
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
}

const importButton = (name: string) => screen.findByRole('button', { name: `Importer le CV de ${name} depuis la plateforme CME` })
const banner = () => screen.getByRole('region', { name: 'Dernier import de groupe' })

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('Import des CV depuis la plateforme CME', () => {
  it('interrupteur désactivé : mention affichée, aucun bouton ni case à cocher', async () => {
    mockApi(() => undefined, () => ({ data: null, enabled: false }))
    renderAt('/cv')

    expect(await screen.findByText('Import depuis la plateforme CME non activé.')).toBeInTheDocument()
    expect(await screen.findByText('Prénom1 Fictif')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Importer/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('lecture du dernier import en échec : message et Réessayer, puis boutons affichés', async () => {
    let fails = true
    mockApi((call) => {
      if (call.url === '/api/v1/cv-imports/latest' && fails) {
        fails = false
        return json(500, { message: 'Erreur serveur.' })
      }
      return undefined
    })
    renderAt('/cv')

    expect(await screen.findByText('L’état de l’import depuis la plateforme CME n’a pas pu être chargé.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Importer/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await importButton('Prénom1 Fictif')).toBeInTheDocument()
    expect(screen.queryByText('L’état de l’import depuis la plateforme CME n’a pas pu être chargé.')).not.toBeInTheDocument()
  })

  it('un apprenant : chaque résultat, un seul appel par double clic, puis 503', async () => {
    const answers: Response[] = [
      json(200, { status: 'created', data: IMPORTED }),
      json(200, { status: 'replaced', data: IMPORTED }),
      json(200, { status: 'unchanged', data: IMPORTED }),
      json(200, { status: 'missing', data: null }),
      json(503, { message: 'La plateforme CME est indisponible. Réessayez plus tard.', code: 'cme_unavailable' }),
    ]
    const calls = mockApi((call) => (call.method === 'POST' && call.url === '/api/v1/learners/1/cv/import' ? answers.shift() : undefined))
    renderAt('/cv')

    const expected = [
      'CV importé depuis la plateforme CME.',
      'CV remplacé par celui de la plateforme CME.',
      'CV de la plateforme CME identique au CV actuel : rien n’a changé.',
      'Aucun CV validé sur la plateforme CME pour cet apprenant.',
      'La plateforme CME est indisponible. Réessayez plus tard.',
    ]
    for (const [i, text] of expected.entries()) {
      const button = await importButton('Prénom1 Fictif')
      await waitFor(() => expect(button).toBeEnabled())
      fireEvent.click(button)
      if (i === 0) fireEvent.click(button)
      expect(await screen.findByText(text)).toBeInTheDocument()
    }
    expect(calls.filter((c) => c.url === '/api/v1/learners/1/cv/import')).toHaveLength(5)
  })

  it('un apprenant : fichier reçu invalide → message d’erreur, CV actuel conservé (revue Codex, constat 2)', async () => {
    mockApi((call) => {
      if (call.url === '/api/v1/learners/search') return json(200, { ...LIST, data: [{ ...learner(1), cv: IMPORTED }] })
      if (call.method === 'POST' && call.url === '/api/v1/learners/1/cv/import') return json(200, { status: 'invalid', data: null })
      return undefined
    })
    renderAt('/cv')

    fireEvent.click(await importButton('Prénom1 Fictif'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Fichier reçu invalide : le CV actuel est conservé.')
    expect(screen.getByText('Plateforme CME · 27/11/2026')).toBeInTheDocument()
  })

  it('réponse tardive d’une création abandonnée : le bandeau garde le nouvel import (revue Codex, constat 3)', async () => {
    let releaseOld: (r: Response) => void = () => undefined
    let posts = 0
    mockApi(
      (call) => {
        if (call.url === '/api/v1/cv-imports/count') return json(200, { data: { count: 3 } })
        if (call.method === 'POST' && call.url === '/api/v1/cv-imports') {
          posts += 1
          if (posts === 1) return new Promise<Response>((resolve) => (releaseOld = resolve))
          return json(201, { data: summary(42, 'en_attente') })
        }
        return undefined
      },
      () => ({ data: posts >= 2 ? summary(42, 'en_attente') : null, enabled: true }),
    )
    renderAt('/cv')

    fireEvent.click(await screen.findByRole('button', { name: 'Importer tout le filtre (3)' }))
    fireEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Confirmer l’import' }))
    await waitFor(() => expect(posts).toBe(1))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annuler' }))

    fireEvent.click(screen.getByRole('button', { name: 'Importer tout le filtre (3)' }))
    fireEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Confirmer l’import' }))
    expect(await screen.findByText('Import en attente : 3 apprenant(s) à traiter.')).toBeInTheDocument()

    await act(async () => {
      releaseOld(json(200, { data: summary(41, 'termine', { imported: 3 }) }))
    })
    await waitFor(() => expect(banner()).toHaveTextContent('Import en attente : 3 apprenant(s) à traiter.'))
    expect(screen.queryByText(/Dernier import terminé/)).not.toBeInTheDocument()
  })

  it('sélection : comptage serveur, confirmation, création avec request_key, bandeau en attente', async () => {
    const calls = mockApi((call) => {
      if (call.url === '/api/v1/cv-imports/count') return json(200, { data: { count: 2 } })
      if (call.method === 'POST' && call.url === '/api/v1/cv-imports') return json(201, { data: summary(7, 'en_attente', {}, 2) })
      return undefined
    })
    renderAt('/cv')

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Sélectionner Prénom1 Fictif' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sélectionner Prénom3 Fictif' }))
    fireEvent.click(screen.getByRole('button', { name: 'Importer depuis la plateforme CME (2 sélectionné(s))' }))
    const dialog = await screen.findByRole('dialog', { name: 'Confirmer l’import depuis la plateforme CME' })
    expect(await within(dialog).findByText(/2 apprenant\(s\) à importer/)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmer l’import' }))

    expect(await screen.findByText('Import lancé pour 2 apprenant(s).')).toBeInTheDocument()
    expect(banner()).toHaveTextContent('Import en attente : 2 apprenant(s) à traiter.')
    expect(screen.getByRole('checkbox', { name: 'Sélectionner Prénom1 Fictif' })).not.toBeChecked()
    expect(calls.find((c) => c.url === '/api/v1/cv-imports/count')?.body).toEqual({ ids: [1, 3] })
    const created = calls.find((c) => c.method === 'POST' && c.url === '/api/v1/cv-imports')?.body
    expect(created?.ids).toEqual([1, 3])
    expect(created?.request_key).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('tout le filtre : filtres envoyés ; réponse perdue puis nouvel essai avec la MÊME request_key', async () => {
    let attempts = 0
    const calls = mockApi((call) => {
      if (call.url === '/api/v1/cv-imports/count') return json(200, { data: { count: 3 } })
      if (call.method === 'POST' && call.url === '/api/v1/cv-imports') {
        attempts += 1
        if (attempts === 1) throw new TypeError('Failed to fetch')
        return json(200, { data: summary(8, 'en_attente') })
      }
      return undefined
    })
    renderAt('/cv')

    fireEvent.click(await screen.findByRole('button', { name: 'Importer tout le filtre (3)' }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText(/3 apprenant\(s\) à importer/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Sélectionner Prénom2 Fictif' })).toBeChecked()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmer l’import' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Connexion au serveur impossible')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmer l’import' }))

    expect(await screen.findByText('Import lancé pour 3 apprenant(s).')).toBeInTheDocument()
    const posts = calls.filter((c) => c.method === 'POST' && c.url === '/api/v1/cv-imports')
    expect(posts).toHaveLength(2)
    expect(posts[0].body?.filters).toEqual({ status: 'actif' })
    expect(posts[1].body?.request_key).toBe(posts[0].body?.request_key)
  })

  it('409 et 422 : message affiché, sélection conservée', async () => {
    const answers = [
      json(409, { message: 'Un import est déjà en cours. Attendez sa fin.', code: 'import_running' }),
      json(422, { message: 'Réduisez la sélection.', errors: { ids: ['Réduisez la sélection : 2000 apprenants au plus par import.'] } }),
    ]
    mockApi((call) => {
      if (call.url === '/api/v1/cv-imports/count') return json(200, { data: { count: 1 } })
      if (call.method === 'POST' && call.url === '/api/v1/cv-imports') return answers.shift()
      return undefined
    })
    renderAt('/cv')

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Sélectionner Prénom2 Fictif' }))
    fireEvent.click(screen.getByRole('button', { name: 'Importer depuis la plateforme CME (1 sélectionné(s))' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Confirmer l’import' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Un import est déjà en cours. Attendez sa fin.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmer l’import' }))
    expect(await within(dialog).findByText('Réduisez la sélection : 2000 apprenants au plus par import.')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Sélectionner Prénom2 Fictif' })).toBeChecked()
  })

  it('comptage refusé (503 désactivé) : message dans la confirmation, état relu', async () => {
    let enabled = true
    const calls = mockApi(
      (call) => {
        if (call.url === '/api/v1/cv-imports/count') {
          enabled = false
          return json(503, { message: 'Import depuis la plateforme CME désactivé.', code: 'cme_disabled' })
        }
        return undefined
      },
      () => ({ data: null, enabled }),
    )
    renderAt('/cv')

    fireEvent.click(await screen.findByRole('button', { name: 'Importer tout le filtre (3)' }))
    expect(await screen.findByText('Import depuis la plateforme CME non activé.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Importer/ })).not.toBeInTheDocument()
    expect(calls.filter((c) => c.url === '/api/v1/cv-imports/latest').length).toBeGreaterThanOrEqual(2)
  })

  it('bandeau : titre « Dernier import de groupe », Masquer à l’état final, retour au prochain import', async () => {
    let latest = summary(20, 'echec', { imported: 0 }, 32)
    mockApi((call) => {
      if (call.url === '/api/v1/cv-imports/count') return json(200, { data: { count: 3 } })
      if (call.method === 'POST' && call.url === '/api/v1/cv-imports') {
        latest = summary(21, 'en_attente')
        return json(201, { data: latest })
      }
      return undefined
    }, () => ({ data: latest, enabled: true }))
    renderAt('/cv')

    expect(await screen.findByText('Dernier import de groupe · 27/11/2026 · Membre Fictif')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Masquer le bandeau du dernier import' }))
    expect(screen.queryByRole('region', { name: 'Dernier import de groupe' })).not.toBeInTheDocument()
    expect(localStorage.getItem('jobdating.cv-import.hidden')).toBe('20')

    fireEvent.click(screen.getByRole('button', { name: 'Importer tout le filtre (3)' }))
    fireEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Confirmer l’import' }))
    expect(await screen.findByText('Import en attente : 3 apprenant(s) à traiter.')).toBeInTheDocument()
    // Import en cours : pas de « Masquer ».
    expect(screen.queryByRole('button', { name: 'Masquer le bandeau du dernier import' })).not.toBeInTheDocument()
  })

  it('bandeau masqué : reste masqué après rechargement de la page', async () => {
    localStorage.setItem('jobdating.cv-import.hidden', '30')
    mockApi(() => undefined, () => ({ data: summary(30, 'termine', { imported: 3 }), enabled: true }))
    renderAt('/cv')

    expect(await importButton('Prénom1 Fictif')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Dernier import de groupe' })).not.toBeInTheDocument()
  })

  it('message « Import lancé » effacé quand l’import se termine', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let latest: CvImportSummary | null = null
    mockApi((call) => {
      if (call.url === '/api/v1/cv-imports/count') return json(200, { data: { count: 3 } })
      if (call.method === 'POST' && call.url === '/api/v1/cv-imports') {
        latest = summary(40, 'termine', { imported: 3 })
        return json(201, { data: summary(40, 'en_attente') })
      }
      return undefined
    }, () => ({ data: latest, enabled: true }))
    renderAt('/cv')

    fireEvent.click(await screen.findByRole('button', { name: 'Importer tout le filtre (3)' }))
    fireEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Confirmer l’import' }))
    expect(await screen.findByText('Import lancé pour 3 apprenant(s).')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100)
    })
    expect(await screen.findByText(/Dernier import terminé le 27\/11\/2026 : 3 importé\(s\)/)).toBeInTheDocument()
    expect(screen.queryByText('Import lancé pour 3 apprenant(s).')).not.toBeInTheDocument()
  })

  it('bandeau : en cours puis terminé, relu toutes les 3 s ; liste relue à la fin', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const states = [summary(9, 'en_cours', { imported: 1 }), summary(9, 'termine', { imported: 2, failed: 1 })]
    const calls = mockApi(() => undefined, () => ({ data: states.length > 1 ? states.shift() : states[0], enabled: true }))
    renderAt('/cv')

    expect(await screen.findByText('Import en cours : 1 / 3 traité(s) (1 importé(s), 0 inchangé(s), 0 échec(s)).')).toBeInTheDocument()
    const listCalls = calls.filter((c) => c.url === '/api/v1/learners/search').length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100)
    })
    expect(await screen.findByText('Dernier import terminé le 27/11/2026 : 2 importé(s), 0 inchangé(s), 1 échec(s).')).toBeInTheDocument()
    await waitFor(() => expect(calls.filter((c) => c.url === '/api/v1/learners/search').length).toBeGreaterThan(listCalls))

    // État final : plus d'interrogation.
    const latestCalls = calls.filter((c) => c.url === '/api/v1/cv-imports/latest').length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7000)
    })
    expect(calls.filter((c) => c.url === '/api/v1/cv-imports/latest')).toHaveLength(latestCalls)
  })

  it('import interrompu : compteurs, motif et rapport des échecs paginé', async () => {
    const failed = summary(10, 'echec', { imported: 1, failed: 1 }, 25)
    const calls = mockApi((call) => {
      if (call.url.startsWith('/api/v1/cv-imports/10')) {
        const page = call.url.endsWith('page=2') ? 2 : 1
        return json(200, {
          data: failed, enabled: true,
          failures: [{ learner_id: page, name: `Prénom${page} Fictif`, reason: 'Aucun CV validé sur la plateforme CME ou apprenant introuvable' }],
          meta: { current_page: page, last_page: 2, total: 21 },
        })
      }
      return undefined
    }, () => ({ data: failed, enabled: true }))
    renderAt('/cv')

    expect(await screen.findByText('Import interrompu : 1 importé(s), 23 non traité(s).')).toBeInTheDocument()
    expect(banner()).toHaveTextContent('Motif : Import interrompu')
    fireEvent.click(within(banner()).getByRole('button', { name: 'Voir les échecs (1)' }))
    const table = await within(banner()).findByRole('table', { name: 'Apprenants en échec' })
    expect(await within(table).findByText('Prénom1 Fictif')).toBeInTheDocument()
    fireEvent.click(within(banner()).getByRole('button', { name: 'Suivant' }))
    expect(await within(banner()).findByText('Prénom2 Fictif')).toBeInTheDocument()
    expect(calls.some((c) => c.url === '/api/v1/cv-imports/10?page=2')).toBe(true)
  })

  it('réponse tardive d’un import précédent ignorée', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    mockApi((call) => {
      if (call.url === '/api/v1/cv-imports/count') return json(200, { data: { count: 3 } })
      if (call.method === 'POST' && call.url === '/api/v1/cv-imports') return json(201, { data: summary(12, 'en_attente') })
      return undefined
    }, () => ({ data: summary(11, 'termine', { imported: 3 }), enabled: true }))
    renderAt('/cv')

    expect(await screen.findByText(/Dernier import terminé le 27\/11\/2026 : 3 importé\(s\)/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Importer tout le filtre (3)' }))
    fireEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Confirmer l’import' }))
    expect(await screen.findByText('Import en attente : 3 apprenant(s) à traiter.')).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100)
    })
    // Le serveur (simulé) renvoie encore l'import n° 11 : le bandeau garde l'import n° 12.
    expect(banner()).toHaveTextContent('Import en attente : 3 apprenant(s) à traiter.')
  })

  it('panneau CV de la page Apprenants : bouton « Importer (CME) » si activé', async () => {
    const calls = mockApi((call) => {
      if (call.method === 'POST' && call.url === '/api/v1/learners/1/cv/import') return json(200, { status: 'created', data: IMPORTED })
      return undefined
    })
    renderAt('/apprenants')

    fireEvent.click((await screen.findAllByRole('button', { name: 'CV' }))[0])
    fireEvent.click(await importButton('Prénom1 Fictif'))
    expect(await screen.findByText('CV importé depuis la plateforme CME.')).toBeInTheDocument()
    expect(calls.filter((c) => c.url === '/api/v1/learners/1/cv/import')).toHaveLength(1)
  })
})
