import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser } from '../auth/types'
import { loadPdfjs } from '../cv/pdf'
import { eventLearnerKey, type EventLearner, type EventLearnersResponse, type EventLearnerSheet } from './learnersApi'

/**
 * Fiche apprenant côté entreprise (T-24). VRAIE visionneuse `CvViewer` : seuls pdf.js et les octets du
 * PDF sont simulés (plan T-24 v1.1, § 4). Données fictives.
 */
vi.mock('../cv/pdf', async (original) => ({ ...(await original<typeof import('../cv/pdf')>()), loadPdfjs: vi.fn(), reloadPage: vi.fn() }))

const COMPANY: CurrentUser = {
  id: 9, first_name: 'Entreprise', last_name: 'Fictive', email: null, username: 'entreprise-fictive',
  role: 'entreprise', role_label: 'Entreprise', permissions: ['learners.view', 'cv.view'], home: '/entreprise',
}

const ref = (id: number, label: string) => ({ id, label })

function row(id: number): EventLearner {
  return {
    id, first_name: `Prénom${id}`, last_name: `Nom${id}`, email: `apprenant${id}@example.test`,
    filiere: ref(1, 'JAVA'), campus: ref(1, 'Campus Fictif'), school_class: ref(1, 'Classe Fictive'), promotion: ref(1, 'Promotion Fictive'), has_cv: true, meetings: 0,
  }
}

function sheet(id: number, version: string | null = 'v1'): EventLearnerSheet {
  const { has_cv: _ignored, ...base } = row(id)
  return {
    ...base,
    competences: [{ id: 2, label: 'Docker' }, { id: 1, label: 'Python' }],
    cv: version ? { version, added_at: '2026-11-26T10:00:00Z', source: 'plateforme_cme' } : null,
  }
}

function list(rows: EventLearner[], meta = { current_page: 1, last_page: 1, total: rows.length }): EventLearnersResponse {
  return { state: 'open', event: { id: 1, name: 'JobDating Fictif', date: '2026-12-15', location: 'Campus Fictif' }, placement: { floor: null, table_label: null }, data: rows, meta }
}

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
const pdf = () => new Response(new Uint8Array([37, 80, 68, 70]), { status: 200, headers: { 'Content-Type': 'application/pdf' } })

interface Handlers {
  list?: (url: string) => Response
  sheet?: (id: number) => Response | Promise<Response>
}

function mockApi(handlers: Handlers = {}) {
  const calls: string[] = []
  let links = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (url === '/api/v1/me') return json(200, { data: COMPANY })
      if (url.startsWith('/api/v1/referentials/filieres/options')) return json(200, { data: [{ id: 1, label: 'JAVA', active: true }] })
      if (url.startsWith('/api/v1/referentials/')) return json(200, { data: [] })
      const linkMatch = url.match(/^\/api\/v1\/me\/event-learners\/(\d+)\/cv\/link$/)
      if (linkMatch) {
        links += 1
        return json(200, { url: `/api/v1/cv-files/${linkMatch[1]}?user=9&version=v1&expires=1&signature=s${links}`, expires_at: '2026-11-30T10:15:00Z', version: 'v1' })
      }
      const sheetMatch = url.match(/^\/api\/v1\/me\/event-learners\/(\d+)$/)
      if (sheetMatch) return (handlers.sheet ?? ((id: number) => json(200, { data: sheet(id) })))(Number(sheetMatch[1]))
      if (url.startsWith('/api/v1/me/event-learners')) return (handlers.list ?? (() => json(200, list([row(5), row(6)]))))(url)
      if (url.startsWith('/api/v1/cv-files/')) return pdf()
      throw new Error(`Appel inattendu : ${url}`)
    }),
  )
  return { calls, links: () => links }
}

function fakePdfjs() {
  vi.mocked(loadPdfjs).mockResolvedValue({
    AnnotationMode: { ENABLE: 1 },
    getDocument: vi.fn(() => ({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({
          getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale, scale }),
          render: () => ({ promise: Promise.resolve(), cancel: () => undefined }),
          streamTextContent: () => ({}),
        }),
      }),
      destroy: vi.fn(async () => undefined),
    })),
    TextLayer: class {
      async render() {}
      cancel() {}
    },
  } as never)
}

function setDesktop(desktop: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: desktop, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }))
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { queryClient, ...utils }
}

const escape = () => fireEvent.keyDown(document, { key: 'Escape' })
const inertChildren = () => [...document.body.children].filter((el) => (el as HTMLElement).inert).length

beforeEach(() => {
  // Tableau choisi d'avance pour ces parcours (cartes par défaut depuis T-48, testé à part).
  localStorage.setItem('jobdating.apprenants.vue', 'table')
  fakePdfjs()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:fictif'), revokeObjectURL: vi.fn() }))
})
afterEach(() => {
  localStorage.removeItem('jobdating.apprenants.vue')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.mocked(loadPdfjs).mockReset()
})

describe('Fiche apprenant (entreprise)', () => {
  it('ordinateur : fenêtre au clavier, contenu, entretien désactivé, Fermer et Échap rendent le focus', async () => {
    setDesktop(true)
    const leak = { ...sheet(5), cnie: 'ZZ987654', phone: '0611223344' } as EventLearnerSheet
    mockApi({ sheet: () => json(200, { data: leak }) })
    renderAt('/entreprise/apprenants')

    const table = await screen.findByRole('table', { name: 'Apprenants inscrits' })
    const opener = within(table).getByRole('button', { name: 'Voir la fiche de Prénom5 Nom5' })
    opener.focus()
    fireEvent.click(opener)
    const dialog = await screen.findByRole('dialog', { name: 'Prénom5 Nom5' })
    expect(within(dialog).getByText('Classe Fictive')).toBeInTheDocument()
    expect(within(dialog).getByText('Promotion Fictive')).toBeInTheDocument()
    expect(within(dialog).getByText('apprenant5@example.test')).toBeInTheDocument()
    expect(within(within(dialog).getByRole('list', { name: 'Compétences de Prénom5 Nom5' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Docker', 'Python'])
    expect(within(dialog).getByRole('button', { name: 'Démarrer l’entretien' })).toBeDisabled()
    expect(within(dialog).getByText('Les entretiens s’enregistrent le jour de l’événement.')).toBeInTheDocument()
    expect(screen.queryByText(/ZZ987654|0611223344/)).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Fermer' })).toHaveFocus()
    expect(inertChildren()).toBeGreaterThan(0)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Fermer' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(opener).toHaveFocus()
    expect(inertChildren()).toBe(0)

    fireEvent.click(opener)
    await screen.findByRole('dialog', { name: 'Prénom5 Nom5' })
    escape()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(opener).toHaveFocus()
  })

  it('retour des tests fonctionnels : toute la ligne ouvre la fiche (curseur main), focus rendu au bouton de la ligne', async () => {
    setDesktop(true)
    mockApi()
    renderAt('/entreprise/apprenants')

    const table = await screen.findByRole('table', { name: 'Apprenants inscrits' })
    const button = within(table).getByRole('button', { name: 'Voir la fiche de Prénom6 Nom6' })
    const tableRow = button.closest('tr') as HTMLElement
    expect(tableRow.className).toContain('cursor-pointer')
    fireEvent.click(within(tableRow).getByText('Campus Fictif'))
    await screen.findByRole('dialog', { name: 'Prénom6 Nom6' })
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(button).toHaveFocus()
  })

  it('T-48 : cartes par défaut sans choix mémorisé ; carte cliquable ; « Tableau » gardé au rechargement', async () => {
    setDesktop(true)
    localStorage.removeItem('jobdating.apprenants.vue')
    mockApi()
    const first = renderAt('/entreprise/apprenants')

    const cards = await screen.findByRole('list', { name: 'Apprenants inscrits, vue en cartes' })
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cartes' })).toHaveAttribute('aria-pressed', 'true')

    const button = within(cards).getByRole('button', { name: 'Voir la fiche de Prénom6 Nom6' })
    fireEvent.click(within(button.closest('article') as HTMLElement).getByText('Classe Fictive'))
    await screen.findByRole('dialog', { name: 'Prénom6 Nom6' })
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(button).toHaveFocus()

    // Choix « Tableau » : gardé à la visite suivante.
    fireEvent.click(screen.getByRole('button', { name: 'Tableau' }))
    expect(await screen.findByRole('table', { name: 'Apprenants inscrits' })).toBeInTheDocument()
    expect(localStorage.getItem('jobdating.apprenants.vue')).toBe('table')
    first.unmount()
    renderAt('/entreprise/apprenants')
    expect(await screen.findByRole('table', { name: 'Apprenants inscrits' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tableau' })).toHaveAttribute('aria-pressed', 'true')
  })

  it.each([
    ['« Cartes » mémorisé', 'cards'],
    ['valeur inconnue', 'grille'],
  ])('T-48 (revue) : %s → cartes', async (_label, stored) => {
    setDesktop(true)
    localStorage.setItem('jobdating.apprenants.vue', stored)
    mockApi()
    renderAt('/entreprise/apprenants')

    expect(await screen.findByRole('list', { name: 'Apprenants inscrits, vue en cartes' })).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cartes' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('T-48 (revue) : écriture du stockage en échec → la bascule fonctionne quand même', async () => {
    setDesktop(true)
    localStorage.removeItem('jobdating.apprenants.vue')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Stockage plein')
    })
    mockApi()
    renderAt('/entreprise/apprenants')

    await screen.findByRole('list', { name: 'Apprenants inscrits, vue en cartes' })
    fireEvent.click(screen.getByRole('button', { name: 'Tableau' }))
    expect(await screen.findByRole('table', { name: 'Apprenants inscrits' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tableau' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('T-48 : stockage indisponible → cartes par défaut', async () => {
    setDesktop(true)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Stockage bloqué')
    })
    mockApi()
    renderAt('/entreprise/apprenants')

    expect(await screen.findByRole('list', { name: 'Apprenants inscrits, vue en cartes' })).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('plein écran du CV depuis la fenêtre : 1er Échap ferme le plein écran, 2e la fenêtre ; Tab reste dans la couche du dessus', async () => {
    setDesktop(true)
    mockApi()
    renderAt('/entreprise/apprenants')

    const opener = within(await screen.findByRole('table', { name: 'Apprenants inscrits' })).getByRole('button', { name: 'Voir la fiche de Prénom5 Nom5' })
    fireEvent.click(opener)
    const sheetDialog = await screen.findByRole('dialog', { name: 'Prénom5 Nom5' })
    const open = await within(sheetDialog).findByRole('button', { name: 'Ouvrir en plein écran' })
    fireEvent.click(open)
    const full = await screen.findByRole('dialog', { name: 'CV de Prénom5 Nom5 en plein écran' })
    const quit = within(full).getByRole('button', { name: 'Quitter le plein écran' })
    await waitFor(() => expect(quit).toHaveFocus())
    // La fenêtre de fiche est inerte pendant le plein écran.
    expect(sheetDialog.closest('[inert]') ?? (sheetDialog.parentElement?.inert ? sheetDialog.parentElement : null)).not.toBeNull()

    // Tab depuis le dernier élément du plein écran revient au premier (piège du plein écran seul).
    const items = [...full.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')]
    items[items.length - 1].focus()
    fireEvent.keyDown(full, { key: 'Tab' })
    expect(items[0]).toHaveFocus()

    escape()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'CV de Prénom5 Nom5 en plein écran' })).not.toBeInTheDocument())
    expect(screen.getByRole('dialog', { name: 'Prénom5 Nom5' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ouvrir en plein écran' })).toHaveFocus())

    escape()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(opener).toHaveFocus()
    expect(inertChildren()).toBe(0)
  })

  it('démontage pendant le plein écran : couches retirées, arrière-plan rétabli', async () => {
    setDesktop(true)
    mockApi()
    const { unmount } = renderAt('/entreprise/apprenants')

    fireEvent.click(within(await screen.findByRole('table', { name: 'Apprenants inscrits' })).getByRole('button', { name: 'Voir la fiche de Prénom5 Nom5' }))
    fireEvent.click(await within(await screen.findByRole('dialog', { name: 'Prénom5 Nom5' })).findByRole('button', { name: 'Ouvrir en plein écran' }))
    await screen.findByRole('dialog', { name: 'CV de Prénom5 Nom5 en plein écran' })
    unmount()
    expect(inertChildren()).toBe(0)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('mobile : recherche + filtre + page 2 → fiche → Retour garde tout ; arrivée directe → retour vers la liste', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    setDesktop(false)
    const { calls } = mockApi({ list: (url) => json(200, list([row(5)], { current_page: url.includes('page=2') ? 2 : 1, last_page: 2, total: 51 })) })
    renderAt('/entreprise/apprenants')

    fireEvent.change(await screen.findByLabelText('Nom, prénom ou e-mail du badge'), { target: { value: 'nom5' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(350)
    })
    const filiere = screen.getByRole('combobox', { name: 'Filière' })
    await within(filiere).findByRole('option', { name: 'JAVA' })
    fireEvent.change(filiere, { target: { value: '1' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Suivant' }))
    await waitFor(() => expect(calls.some((c) => c.includes('search=nom5') && c.includes('filiere_id=1') && c.includes('page=2'))).toBe(true))

    fireEvent.click(within(screen.getByRole('list', { name: 'Apprenants inscrits' })).getByRole('button', { name: 'Voir la fiche de Prénom5 Nom5' }))
    expect(await screen.findByRole('heading', { name: 'Prénom5 Nom5' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Retour' }))
    expect(await screen.findByLabelText('Nom, prénom ou e-mail du badge')).toHaveValue('nom5')
    expect(screen.getByRole('combobox', { name: 'Filière' })).toHaveValue('1')
    expect(await screen.findByText('Page 2 sur 2')).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('mobile : arrivée directe sur la fiche, Retour vers la liste', async () => {
    setDesktop(false)
    mockApi()
    renderAt('/entreprise/apprenants/6')

    expect(await screen.findByRole('heading', { name: 'Prénom6 Nom6' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }))
    expect(await screen.findByRole('heading', { name: 'Apprenants' })).toBeInTheDocument()
  })

  it('CV absent : « CV non disponible », aucun lien demandé', async () => {
    setDesktop(false)
    const api = mockApi({ sheet: (id) => json(200, { data: sheet(id, null) }) })
    renderAt('/entreprise/apprenants/5')

    expect(await screen.findByText('CV non disponible')).toBeInTheDocument()
    expect(api.links()).toBe(0)
  })

  it('relecture de la fiche sans changement de version : aucun nouveau chargement ; version remplacée : visionneuse remontée', async () => {
    setDesktop(false)
    let version = 'v1'
    const api = mockApi({ sheet: (id) => json(200, { data: sheet(id, version) }) })
    const { queryClient } = renderAt('/entreprise/apprenants/5')

    await screen.findByRole('button', { name: 'Ouvrir en plein écran' })
    expect(api.links()).toBe(1)
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: eventLearnerKey(5) })
    })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(api.links()).toBe(1)

    version = 'v2'
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: eventLearnerKey(5) })
    })
    await waitFor(() => expect(api.links()).toBe(2))
  })

  it('apprenant devenu indisponible (404, y compris à la relecture) : message, liste relue, plus d’ancienne fiche', async () => {
    setDesktop(true)
    let gone = false
    const { calls } = mockApi({ sheet: (id) => (gone ? json(404, { message: 'Ressource introuvable.' }) : json(200, { data: sheet(id) })) })
    const { queryClient } = renderAt('/entreprise/apprenants')

    fireEvent.click(within(await screen.findByRole('table', { name: 'Apprenants inscrits' })).getByRole('button', { name: 'Voir la fiche de Prénom5 Nom5' }))
    const dialog = await screen.findByRole('dialog', { name: 'Prénom5 Nom5' })
    const listCalls = calls.filter((c) => c.startsWith('/api/v1/me/event-learners?') || c === '/api/v1/me/event-learners').length
    gone = true
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: eventLearnerKey(5) })
    })
    // Revue du code T-24, constat 3 : fenêtre fermée, message au-dessus de la liste avec le focus.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(dialog).not.toBeInTheDocument()
    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent('Cet apprenant n’est plus disponible.')
    await waitFor(() => expect(notice).toHaveFocus())
    expect(screen.queryByText('Prénom5 Nom5', { selector: 'h2' })).not.toBeInTheDocument()
    expect(inertChildren()).toBe(0)
    await waitFor(() => expect(calls.filter((c) => c.startsWith('/api/v1/me/event-learners?') || c === '/api/v1/me/event-learners').length).toBeGreaterThan(listCalls))
  })

  it('revue constat 3 (mobile) : la page de fiche garde le message', async () => {
    setDesktop(false)
    mockApi({ sheet: () => json(404, { message: 'Ressource introuvable.' }) })
    renderAt('/entreprise/apprenants/5')

    expect(await screen.findByText('Cet apprenant n’est plus disponible.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retour' })).toBeInTheDocument()
  })

  it('revue constat 1 : retour mobile après un changement d’événement → page 1 du nouvel événement', async () => {
    setDesktop(false)
    let current = 1
    const { calls } = mockApi({
      list: (url) => {
        const response = list([row(current === 1 ? 5 : 7)], { current_page: url.includes('page=2') ? 2 : 1, last_page: 2, total: 60 })
        if (response.state === 'open') response.event = { ...response.event, id: current, name: `JobDating ${current === 1 ? 'A' : 'B'}` }
        return json(200, response)
      },
    })
    renderAt('/entreprise/apprenants')

    fireEvent.click(await screen.findByRole('button', { name: 'Suivant' }))
    await screen.findByText('Page 2 sur 2')
    fireEvent.click(within(screen.getByRole('list', { name: 'Apprenants inscrits' })).getByRole('button', { name: 'Voir la fiche de Prénom5 Nom5' }))
    await screen.findByRole('heading', { name: 'Prénom5 Nom5' })

    current = 2
    const before = calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }))
    expect(await screen.findByText(/JobDating B/)).toBeInTheDocument()
    expect(await screen.findByText('Page 1 sur 2')).toBeInTheDocument()
    const listCalls = calls.slice(before).filter((c) => c.startsWith('/api/v1/me/event-learners'))
    expect(listCalls.at(-1)).not.toContain('page=2')
    // Le dernier événement connu ne part jamais vers le serveur.
    expect(calls.some((c) => c.includes('evt='))).toBe(false)
  })

  it('revue constat 2 : saisie gardée si la fiche est ouverte avant la fin du délai de recherche', async () => {
    setDesktop(false)
    mockApi()
    renderAt('/entreprise/apprenants')

    const box = await screen.findByLabelText('Nom, prénom ou e-mail du badge')
    await screen.findByRole('list', { name: 'Apprenants inscrits' })
    fireEvent.change(box, { target: { value: 'nom5' } })
    fireEvent.click(within(screen.getByRole('list', { name: 'Apprenants inscrits' })).getByRole('button', { name: 'Voir la fiche de Prénom5 Nom5' }))
    await screen.findByRole('heading', { name: 'Prénom5 Nom5' })
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }))
    expect(await screen.findByLabelText('Nom, prénom ou e-mail du badge')).toHaveValue('nom5')
  })

  it('erreur puis Réessayer', async () => {
    setDesktop(false)
    let attempts = 0
    mockApi({
      sheet: (id) => {
        attempts += 1
        return attempts === 1 ? json(500, { message: 'Erreur serveur.' }) : json(200, { data: sheet(id, null) })
      },
    })
    renderAt('/entreprise/apprenants/5')

    expect(await screen.findByRole('alert')).toHaveTextContent('Erreur serveur.')
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByRole('heading', { name: 'Prénom5 Nom5' })).toBeInTheDocument()
  })
})
