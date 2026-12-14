import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser, RoleName } from '../auth/types'
import type { AuditLogEntry } from './api'

function user(role: RoleName, permissions: string[]): CurrentUser {
  return {
    id: 1, first_name: 'Prénom', last_name: 'Fictif', email: 'compte@example.test', username: null,
    role, role_label: role, permissions, home: role === 'apprenant' ? '/ma-journee' : '/pilotage',
  }
}

const ENTRY: AuditLogEntry = {
  id: 7,
  created_at: '2026-11-16T10:42:00+01:00',
  actor: { id: 1, label: 'Admin Fictif (admin@example.test)' },
  action: 'account.role_changed',
  action_label: 'Rôle modifié',
  category: 'comptes',
  category_label: 'Comptes et mots de passe',
  subject: { type: 'user', id: 9, label: 'Cible Fictive (cible@example.test)' },
  old_values: { role: 'cme' },
  new_values: { role: 'direction' },
  ip: '10.0.0.1',
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** fetch simulé : routage par début d'URL ; renvoie la liste des URL appelées. */
function mockApi(me: CurrentUser) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url === '/api/v1/me') return json(200, { data: me })
      if (url === '/api/v1/audit-logs/filters') {
        return json(200, {
          data: {
            authors: [{ id: 1, label: 'Admin Fictif (admin@example.test)' }],
            categories: [
              { value: 'connexions', label: 'Connexions' },
              { value: 'comptes', label: 'Comptes et mots de passe' },
            ],
          },
        })
      }
      if (url.startsWith('/api/v1/audit-logs?')) {
        return json(200, { data: [ENTRY], meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 } })
      }
      throw new Error(`Appel inattendu : ${url}`)
    }),
  )
  return calls
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Journal d’audit', () => {
  it("l'administrateur voit le journal et le lien de navigation", async () => {
    mockApi(user('administrateur', ['audit.view']))
    renderAt('/journal-audit')

    expect(await screen.findByRole('heading', { name: 'Journal d’audit' })).toBeInTheDocument()
    expect(await screen.findByText('Rôle modifié')).toBeInTheDocument()
    expect(screen.getByText('Admin Fictif (admin@example.test)', { selector: 'td' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Journal d’audit' })).toBeInTheDocument()
  })

  it('un filtre de catégorie relance la recherche avec ce filtre', async () => {
    const calls = mockApi(user('administrateur', ['audit.view']))
    renderAt('/journal-audit')

    fireEvent.click(await screen.findByRole('button', { name: 'Connexions' }))

    await waitFor(() => expect(calls.some((u) => u.includes('category=connexions'))).toBe(true))
    expect(screen.getByRole('button', { name: 'Connexions' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('le détail affiche les valeurs avant et après', async () => {
    mockApi(user('administrateur', ['audit.view']))
    renderAt('/journal-audit')

    fireEvent.click(await screen.findByRole('button', { name: /Cible Fictive/ }))

    expect(await screen.findByRole('columnheader', { name: 'Avant' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'cme' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'direction' })).toBeInTheDocument()
    expect(screen.getByText(/Adresse IP : 10\.0\.0\.1/)).toBeInTheDocument()
  })

  it("un autre rôle n'a ni le lien ni l'accès à l'écran", async () => {
    const calls = mockApi(user('cme', []))
    renderAt('/journal-audit')

    expect(await screen.findByRole('heading', { name: 'Tableau de bord de pilotage' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent("Vous n'avez pas accès à cette page.")
    expect(screen.queryByRole('link', { name: 'Journal d’audit' })).not.toBeInTheDocument()
    expect(calls.some((u) => u.startsWith('/api/v1/audit-logs'))).toBe(false)
  })
})

describe('Journal d’audit : export et onglet « Exports » (T-61)', () => {
  const EXPORT_LOG = {
    id: 3, created_at: '2026-12-08T13:05:00+00:00', actor: { id: 2, label: 'Cme Fictive' }, type: 'statistiques', type_label: 'Statistiques',
    view: 'complet', format: 'xlsx', filters: [{ label: 'Événement', values: ['JobDating 2026/2027 (courant)'] }, { label: 'Campus', values: ['Campus Nord'] }], row_count: 142,
  }

  function mockAll(me: CurrentUser) {
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url === '/api/v1/me') return json(200, { data: me })
      if (url === '/api/v1/audit-logs/filters') return json(200, { data: { authors: [{ id: 1, label: 'Admin Fictif' }], categories: [{ value: 'comptes', label: 'Comptes et mots de passe' }] } })
      if (url.startsWith('/api/v1/audit-logs?')) return json(200, { data: [ENTRY], meta: { current_page: 1, last_page: 3, per_page: 50, total: 120 } })
      if (url.startsWith('/api/v1/audit-logs/export?')) return json(429, { message: 'Too Many Attempts.' })
      if (url === '/api/v1/export-logs/filters') {
        return json(200, { data: { authors: [{ id: 2, label: 'Cme Fictive' }], types: [{ value: 'statistiques', label: 'Statistiques' }, { value: 'mes_passages', label: 'Mes passages' }, { value: 'journal_audit', label: 'Journal d’audit' }] } })
      }
      if (url.startsWith('/api/v1/export-logs?')) {
        return json(200, { data: url.includes('type=mes_passages') ? [] : [EXPORT_LOG], meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 } })
      }
      throw new Error(`Appel inattendu : ${url}`)
    }))
    return calls
  }

  it('Exporter reprend les filtres actifs sans la page ; erreur affichée', async () => {
    const calls = mockAll(user('administrateur', ['audit.view', 'exports.create']))
    renderAt('/journal-audit')
    await screen.findByText('Rôle modifié')
    fireEvent.click(await screen.findByRole('button', { name: 'Comptes et mots de passe' }))
    // Pagination affichée seulement une fois le nouveau filtre chargé (contre-revue, constat 3).
    fireEvent.click(await screen.findByRole('button', { name: 'Suivant' }))
    await waitFor(() => expect(calls.some((c) => c.includes('category=comptes&page=2'))).toBe(true))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))

    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV/ }))
    expect(await screen.findByText('Trop d’exports à la suite. Réessayez dans une minute.')).toBeInTheDocument()
    expect(calls.filter((c) => c.includes('/audit-logs/export'))).toEqual(['/api/v1/audit-logs/export?category=comptes&format=csv'])
  })

  it('sans exports.create : pas de bouton ; onglet « Exports » : lignes, filtre par type, liste vide', async () => {
    const calls = mockAll(user('administrateur', ['audit.view']))
    renderAt('/journal-audit')
    await screen.findByText('Rôle modifié')
    expect(screen.queryByRole('button', { name: /Exporter/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Exports' }))
    expect(screen.getByRole('tab', { name: 'Exports' })).toHaveAttribute('aria-selected', 'true')
    const row = (await screen.findByText('Cme Fictive', { selector: 'td' })).closest('tr') as HTMLElement
    expect(row).toHaveTextContent('Statistiquesxlsx')
    expect(row).toHaveTextContent('Classeur complet')
    expect(row).toHaveTextContent('Événement : JobDating 2026/2027 (courant) · Campus : Campus Nord')
    expect(row).toHaveTextContent('142')

    fireEvent.change(await screen.findByRole('combobox', { name: 'Type' }), { target: { value: 'mes_passages' } })
    expect(await screen.findByText('Aucun export pour ces filtres.')).toBeInTheDocument()
    expect(calls).toContain('/api/v1/export-logs?type=mes_passages&page=1&per_page=50')
  })
})

describe('Journal d’audit : export pendant un changement de filtre (revue T-61, constat 2)', () => {
  it('liste en cours de chargement : anciennes lignes masquées, export indisponible ; puis export avec le nouveau filtre', async () => {
    let release: (r: Response) => void = () => undefined
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url === '/api/v1/me') return json(200, { data: user('administrateur', ['audit.view', 'exports.create']) })
      if (url === '/api/v1/audit-logs/filters') return json(200, { data: { authors: [], categories: [{ value: 'connexions', label: 'Connexions' }, { value: 'comptes', label: 'Comptes et mots de passe' }] } })
      if (url.startsWith('/api/v1/audit-logs?') && url.includes('category=connexions')) {
        return new Promise<Response>((resolve) => {
          release = resolve
        })
      }
      if (url.startsWith('/api/v1/audit-logs?')) return json(200, { data: [ENTRY], meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 } })
      if (url.startsWith('/api/v1/audit-logs/export?')) return json(429, { message: 'Too Many Attempts.' })
      throw new Error(`Appel inattendu : ${url}`)
    }))
    renderAt('/journal-audit')
    await screen.findByText('Rôle modifié')

    fireEvent.click(await screen.findByRole('button', { name: 'Connexions' }))
    // Ancienne action (catégorie « Comptes ») plus montrée ; export indisponible, aucun appel.
    await waitFor(() => expect(screen.queryByText('Rôle modifié')).not.toBeInTheDocument())
    expect(screen.getByRole('status')).toHaveTextContent('Chargement…')
    const button = screen.getByRole('button', { name: 'Exporter' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    // Raison visible sous le bouton et lue avec lui ; bouton toujours atteignable au clavier (contre-revue, constat 4).
    expect(button).toHaveAccessibleDescription('Mise à jour de la liste…')
    const reason = screen.getByText('Mise à jour de la liste…')
    expect(reason).toBeVisible()
    expect(button.getAttribute('aria-describedby')).toBe(reason.id)
    expect(button).not.toHaveAttribute('title')
    expect(button).not.toBeDisabled()
    fireEvent.click(button)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(calls.some((c) => c.includes('/audit-logs/export'))).toBe(false)

    act(() => release(json(200, { data: [], meta: { current_page: 1, last_page: 1, per_page: 50, total: 0 } })))
    expect(await screen.findByText('Aucune action pour ces filtres.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))
    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV/ }))
    await screen.findByText('Trop d’exports à la suite. Réessayez dans une minute.')
    expect(calls.filter((c) => c.includes('/audit-logs/export'))).toEqual(['/api/v1/audit-logs/export?category=connexions&format=csv'])
  })
})

describe('Journal d’audit : liste toujours à jour avant un export (contre-revue T-61, constats 2 et 3)', () => {
  const entry = (id: number, label: string): AuditLogEntry => ({ ...ENTRY, id, action: 'export.prepared', action_label: label, category: 'imports_exports', category_label: 'Imports et exports' })
  const page = (rows: AuditLogEntry[], total = rows.length, last = 1) => json(200, { data: rows, meta: { current_page: 1, last_page: last, per_page: 50, total } })
  const csv = () => new Response('﻿x\n', { status: 200, headers: { 'Content-Type': 'text/csv', 'X-Export-Size': '5', 'Content-Disposition': 'attachment; filename="jobdating-journal-audit-20261211-1000.csv"' } })

  beforeEach(() => {
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:fictif'), revokeObjectURL: vi.fn() })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  })

  it('deux exports successifs : la liste est rechargée après le premier, le second part sur la liste à jour', async () => {
    let actions = 1
    let reload: (r: Response) => void = () => undefined
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url === '/api/v1/me') return json(200, { data: user('administrateur', ['audit.view', 'exports.create']) })
      if (url === '/api/v1/audit-logs/filters') return json(200, { data: { authors: [], categories: [] } })
      if (url.startsWith('/api/v1/audit-logs?')) {
        const rows = Array.from({ length: actions }, (_, i) => entry(i + 1, `Export préparé ${i + 1}`))
        // Rechargement qui suit le premier export : suspendu pour observer l'état du bouton.
        if (actions === 2 && calls.filter((c) => c.startsWith('/api/v1/audit-logs?')).length === 2) {
          return new Promise<Response>((resolve) => {
            reload = () => resolve(page(rows))
          })
        }
        return page(rows)
      }
      if (url.startsWith('/api/v1/audit-logs/export?')) {
        actions++ // l'export ajoute son action « Export préparé » au journal
        return csv()
      }
      throw new Error(`Appel inattendu : ${url}`)
    }))
    renderAt('/journal-audit')
    await screen.findByText('Export préparé 1')

    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV/ }))
    // Après le premier fichier : liste rechargée ; export indisponible tant qu'elle n'est pas à jour.
    await waitFor(() => expect(calls.filter((c) => c.startsWith('/api/v1/audit-logs?'))).toHaveLength(2))
    expect(screen.getByRole('button', { name: 'Exporter' })).toHaveAttribute('aria-disabled', 'true')
    // Confirmation affichée ET raison toujours liée au bouton (2e contre-revue, constat 4).
    expect(screen.getByRole('status')).toHaveTextContent('Fichier enregistré')
    expect(screen.getByRole('button', { name: 'Exporter' })).toHaveAccessibleDescription('Mise à jour de la liste…')
    act(() => reload(page([])))
    expect(await screen.findByText('Export préparé 2')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))
    expect(screen.getAllByText(/^Export préparé \d$/)).toHaveLength(2)
  })

  it('changement de filtre en attente : ni ancienne pagination ni anciennes lignes, dans les deux onglets', async () => {
    let releaseJournal: (r: Response) => void = () => undefined
    let releaseExports: (r: Response) => void = () => undefined
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/api/v1/me') return json(200, { data: user('administrateur', ['audit.view']) })
      if (url === '/api/v1/audit-logs/filters') return json(200, { data: { authors: [], categories: [{ value: 'connexions', label: 'Connexions' }] } })
      if (url.startsWith('/api/v1/audit-logs?') && url.includes('category=connexions')) {
        return new Promise<Response>((resolve) => {
          releaseJournal = resolve
        })
      }
      if (url.startsWith('/api/v1/audit-logs?')) return page([ENTRY], 61, 2)
      if (url === '/api/v1/export-logs/filters') return json(200, { data: { authors: [{ id: 1, label: 'Alice Fictive' }, { id: 2, label: 'Bob Fictif' }], types: [] } })
      if (url.startsWith('/api/v1/export-logs?') && url.includes('user_id=2')) {
        return new Promise<Response>((resolve) => {
          releaseExports = resolve
        })
      }
      if (url.startsWith('/api/v1/export-logs?')) {
        return json(200, { data: [{ id: 1, created_at: '2026-12-08T13:05:00+00:00', actor: { id: 1, label: 'Alice Fictive' }, type: 'statistiques', type_label: 'Statistiques', view: 'complet', format: 'xlsx', filters: [], row_count: 3 }], meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 } })
      }
      throw new Error(`Appel inattendu : ${url}`)
    }))
    renderAt('/journal-audit')
    expect(await screen.findByText(/Page 1 \/ 2 · 61 actions/)).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: 'Connexions' }))
    await waitFor(() => expect(screen.queryByText(/61 actions/)).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Suivant' })).not.toBeInTheDocument()
    act(() => releaseJournal(page([], 0)))
    expect(await screen.findByText('Aucune action pour ces filtres.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Exports' }))
    expect(await screen.findByText('Alice Fictive', { selector: 'td' })).toBeInTheDocument()
    fireEvent.change(await screen.findByRole('combobox', { name: 'Auteur' }), { target: { value: '2' } })
    await waitFor(() => expect(screen.queryByText('Alice Fictive', { selector: 'td' })).not.toBeInTheDocument())
    expect(screen.getByText('Chargement…')).toBeInTheDocument()
    act(() => releaseExports(json(200, { data: [], meta: { current_page: 1, last_page: 1, per_page: 50, total: 0 } })))
    expect(await screen.findByText('Aucun export pour ces filtres.')).toBeInTheDocument()
  })
})

describe('Journal d’audit : fichier refusé et relance (2e contre-revue T-61, constats 1 et 3)', () => {
  it('fichier tronqué : erreur affichée, liste relue, export indisponible pendant la relecture', async () => {
    let actions = 1
    let listCalls = 0
    let reload: () => void = () => undefined
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/api/v1/me') return json(200, { data: user('administrateur', ['audit.view', 'exports.create']) })
      if (url === '/api/v1/audit-logs/filters') return json(200, { data: { authors: [], categories: [] } })
      if (url.startsWith('/api/v1/audit-logs?')) {
        listCalls++
        const body = { data: Array.from({ length: actions }, (_, i) => ({ ...ENTRY, id: i + 1, action_label: `Action ${i + 1}` })), meta: { current_page: 1, last_page: 1, per_page: 50, total: actions } }
        if (listCalls === 2) {
          return new Promise<Response>((resolve) => {
            reload = () => resolve(json(200, body))
          })
        }
        return json(200, body)
      }
      if (url.startsWith('/api/v1/audit-logs/export?')) {
        actions++ // préparé et tracé côté serveur…
        return new Response('court', { status: 200, headers: { 'Content-Type': 'text/csv', 'X-Export-Size': '5000' } }) // …mais reçu incomplet
      }
      throw new Error(`Appel inattendu : ${url}`)
    }))
    renderAt('/journal-audit')
    await screen.findByText('Action 1')
    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV/ }))

    expect(await screen.findByText('Le fichier reçu est incomplet. Rien n’a été enregistré ; réessayez.')).toBeInTheDocument()
    await waitFor(() => expect(listCalls).toBe(2))
    expect(screen.getByRole('button', { name: 'Exporter' })).toHaveAttribute('aria-disabled', 'true')
    act(() => reload())
    expect(await screen.findByText('Action 2')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))
  })

  it('relecture en échec : « Réessayer » relance avec les mêmes filtres, puis l’export revient', async () => {
    let fail = true
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url === '/api/v1/me') return json(200, { data: user('administrateur', ['audit.view', 'exports.create']) })
      if (url === '/api/v1/audit-logs/filters') return json(200, { data: { authors: [], categories: [{ value: 'comptes', label: 'Comptes et mots de passe' }] } })
      if (url.startsWith('/api/v1/audit-logs?')) {
        if (url.includes('category=comptes') && fail) return json(500, { message: 'Erreur fictive.' })
        return json(200, { data: [ENTRY], meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 } })
      }
      throw new Error(`Appel inattendu : ${url}`)
    }))
    renderAt('/journal-audit')
    await screen.findByText('Rôle modifié')
    fireEvent.click(await screen.findByRole('button', { name: 'Comptes et mots de passe' }))
    expect(await screen.findByText('Erreur fictive.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exporter' })).toHaveAttribute('aria-disabled', 'true')

    fail = false
    const before = calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('Rôle modifié')).toBeInTheDocument()
    expect(calls.slice(before).some((c) => c.startsWith('/api/v1/audit-logs?category=comptes&page=1'))).toBe(true)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter' })).not.toHaveAttribute('aria-disabled'))
  })
})
