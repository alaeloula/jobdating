import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import { SHOWCASE_CSS as css } from './showcaseStyles'

/** Page de connexion animée (T-46). API simulée ; aucun compte réel. */

function renderLogin(state?: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (url === '/api/v1/me') return new Response(JSON.stringify({ message: 'Non authentifié' }), { status: 401, headers: { 'Content-Type': 'application/json' } })
      throw new Error(`Appel inattendu : ${url}`)
    }),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[state ? { pathname: '/login', state } : '/login']}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Page de connexion animée (T-46)', () => {
  it('panneau (ordinateur) et bandeau (mobile) décoratifs : cachés aux lecteurs d’écran, rien de focalisable', async () => {
    renderLogin()
    await screen.findByRole('heading', { name: 'Connexion' })

    const panels = screen.getAllByTestId('login-showcase')
    expect(panels).toHaveLength(2)
    for (const panel of panels) {
      expect(panel).toHaveAttribute('aria-hidden', 'true')
      expect(panel.querySelectorAll('a, button, input, select, textarea, [tabindex]')).toHaveLength(0)
      // Éditeur : cinq lignes de code fictif et le badge de fin.
      expect(panel.querySelectorAll('.showcase-line')).toHaveLength(5)
      expect(within(panel).getByText('Entretien commencé')).toBeInTheDocument()
    }
    expect(panels[0]).toHaveClass('hidden', 'lg:flex')
    expect(panels[1]).toHaveClass('lg:hidden')
  })

  it('formulaire et titre inchangés pour les lecteurs d’écran ; plus de photo du campus', async () => {
    renderLogin()

    expect(await screen.findByRole('heading', { name: 'JobDating', level: 1 })).toBeInTheDocument()
    expect(screen.getByLabelText("E-mail ou nom d'utilisateur")).toBeInTheDocument()
    expect(screen.getByLabelText('Mot de passe')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Campus YouCode' })).not.toBeInTheDocument()
  })

  it('largeur tapée = longueur de chaque ligne (en caractères), pour la frappe en `steps()`', async () => {
    renderLogin()
    await screen.findByRole('heading', { name: 'Connexion' })

    const lines = [...screen.getAllByTestId('login-showcase')[0].querySelectorAll<HTMLElement>('.showcase-line')]
    for (const line of lines) {
      const length = [...(line.textContent ?? '')].length
      expect(line.style.getPropertyValue('--w')).toBe(`${length}ch`)
      expect(line.style.getPropertyValue('--steps')).toBe(String(length))
    }
  })

  it('« moins d’animations » : toutes les animations du panneau sont sous `prefers-reduced-motion: no-preference`', () => {
    const start = css.indexOf('.showcase-line {')
    const media = css.indexOf('@media (prefers-reduced-motion: no-preference) {', start)
    const end = css.indexOf('@keyframes showcase-type-1', media)
    expect(start).toBeGreaterThan(-1)
    expect(media).toBeGreaterThan(start)
    // Avant le bloc « no-preference » : aucune animation (état final immobile).
    expect(css.slice(start, media)).not.toMatch(/animation(-name)?\s*:/)
    // Toutes les classes animées sont déclarées dans ce bloc.
    const block = css.slice(media, end)
    for (const name of ['showcase-line-1', 'showcase-done', 'showcase-caret', 'showcase-symbol', 'showcase-glow']) {
      expect(block).toContain(`.${name}`)
    }
  })
})

describe('Formulaire « terminal » (T-46)', () => {
  it('pastilles de profil : aide de l’identifiant adaptée, un seul profil actif, second clic = aide générale', async () => {
    renderLogin()
    const identifier = await screen.findByLabelText("E-mail ou nom d'utilisateur")
    const help = () => document.getElementById(identifier.getAttribute('aria-describedby') ?? '')?.textContent ?? ''
    expect(help()).toContain("Entreprises : nom d'utilisateur de votre fiche de connexion. Apprenants : e-mail professionnel.")

    const group = screen.getByRole('group', { name: 'Votre profil' })
    fireEvent.click(within(group).getByRole('button', { name: 'Entreprise' }))
    expect(within(group).getByRole('button', { name: 'Entreprise' })).toHaveAttribute('aria-pressed', 'true')
    expect(help()).toContain("Entreprise : nom d'utilisateur imprimé sur votre fiche de connexion.")

    fireEvent.click(within(group).getByRole('button', { name: 'Apprenant' }))
    expect(within(group).getByRole('button', { name: 'Entreprise' })).toHaveAttribute('aria-pressed', 'false')
    expect(help()).toContain('Apprenant : votre e-mail professionnel YouCode.')

    fireEvent.click(within(group).getByRole('button', { name: 'Apprenant' }))
    expect(help()).toContain("Entreprises : nom d'utilisateur de votre fiche de connexion.")
  })

  it('œil : affiche puis masque le mot de passe ; ce bouton n’envoie pas le formulaire', async () => {
    renderLogin()
    const password = await screen.findByLabelText('Mot de passe')
    expect(password).toHaveAttribute('type', 'password')

    fireEvent.click(screen.getByRole('button', { name: 'Afficher le mot de passe' }))
    expect(password).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Masquer le mot de passe' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Masquer le mot de passe' }))
    expect(password).toHaveAttribute('type', 'password')
    expect(screen.queryByText('Saisissez votre mot de passe.')).not.toBeInTheDocument()
  })

  it('bouton : « Connexion… » désactivé pendant l’envoi, un seul envoi', async () => {
    let calls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
        if (url === '/api/v1/me') return new Response(JSON.stringify({ message: 'Non authentifié' }), { status: 401, headers: { 'Content-Type': 'application/json' } })
        if (url === '/api/v1/login') {
          calls += 1
          return new Promise<Response>(() => undefined)
        }
        throw new Error(`Appel inattendu : ${url}`)
      }),
    )
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/login']}>
          <AppRoutes />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    fireEvent.change(await screen.findByLabelText("E-mail ou nom d'utilisateur"), { target: { value: 'compte-fictif' } })
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'valeur-fictive' } })
    fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }))

    const pending = await screen.findByRole('button', { name: 'Connexion…' })
    expect(pending).toBeDisabled()
    fireEvent.click(pending)
    await waitFor(() => expect(calls).toBe(1))
  })
})

describe('Revue du code T-46', () => {
  it('constat 2 : badge de fin dans le flux, après la ligne 5 (jamais par-dessus)', async () => {
    renderLogin()
    await screen.findByRole('heading', { name: 'Connexion' })

    for (const panel of screen.getAllByTestId('login-showcase')) {
      const badge = panel.querySelector('.showcase-done') as HTMLElement
      expect(badge.className).not.toMatch(/\babsolute\b/)
      const line5 = panel.querySelector('.showcase-line-5') as HTMLElement
      expect(line5.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('compactage : « Mot de passe oublié ? » après le champ dans l’ordre du clavier', async () => {
    renderLogin()
    const password = await screen.findByLabelText('Mot de passe')
    const forgot = screen.getByRole('link', { name: 'Mot de passe oublié ?' })
    expect(password.compareDocumentPosition(forgot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('constat 1 : texte indicatif de l’identifiant assez contrasté (opacité ≥ 80 %)', async () => {
    renderLogin()
    const identifier = await screen.findByLabelText("E-mail ou nom d'utilisateur")
    const match = /placeholder:text-indigo-300\/(\d+)/.exec(identifier.className)
    expect(match).not.toBeNull()
    expect(Number(match?.[1])).toBeGreaterThanOrEqual(80)
  })
})

describe('Contre-revue du code T-46', () => {
  it('option A : avec un message, introduction masquée et bandeau mobile réduit au titre ; sans message, tout revient', async () => {
    renderLogin({ expired: true })
    await screen.findByRole('heading', { name: 'Connexion' })
    expect(screen.getByText(/session/i, { selector: '[role="status"]' })).toBeInTheDocument()
    expect(screen.queryByText(/Choisissez votre profil pour savoir/)).not.toBeInTheDocument()
    const [desktop, mobile] = screen.getAllByTestId('login-showcase')
    expect(desktop.querySelectorAll('.showcase-line')).toHaveLength(5)
    expect(mobile.querySelectorAll('.showcase-line')).toHaveLength(0)
    expect(within(mobile).getByText(/JobDating/)).toBeInTheDocument()
    // Pastilles, champs et bouton toujours présents.
    expect(screen.getByRole('group', { name: 'Votre profil' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeInTheDocument()
  })

  it('sans message : introduction et éditeur du bandeau mobile affichés', async () => {
    renderLogin()
    expect(await screen.findByText(/Choisissez votre profil pour savoir/)).toBeInTheDocument()
    expect(screen.getAllByTestId('login-showcase')[1].querySelectorAll('.showcase-line')).toHaveLength(5)
  })

  it('point 2 : libellé et lien « oublié » dans deux colonnes de grille distinctes (pas de position absolue)', async () => {
    renderLogin()
    const label = (await screen.findByLabelText('Mot de passe')).closest('.grid')?.querySelector('label[for="password"]') as HTMLElement
    const forgot = screen.getByRole('link', { name: 'Mot de passe oublié ?' })
    expect(forgot.className).not.toMatch(/\babsolute\b/)
    expect(forgot.className).toMatch(/col-start-2/)
    expect(label.parentElement?.className).toMatch(/col-start-1/)
  })
})
