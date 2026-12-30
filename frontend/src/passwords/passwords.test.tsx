import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import { currentSessionEpoch } from '../lib/api'
import type { CurrentUser, RoleName } from '../auth/types'

const TOKEN = 'A'.repeat(64)
const PASSWORD = 'Kq7#mZ2vRt-nouveau'

const HOMES: Record<RoleName, string> = {
  administrateur: '/pilotage',
  cme: '/pilotage',
  direction: '/pilotage',
  entreprise: '/entreprise',
  apprenant: '/ma-journee',
}

function user(role: RoleName, firstName = 'Prénom'): CurrentUser {
  return {
    id: role === 'cme' ? 7 : 1,
    first_name: firstName,
    last_name: 'Fictif',
    email: role === 'entreprise' ? null : 'compte@example.test',
    username: role === 'entreprise' ? 'societe-fictive' : null,
    role,
    role_label: role,
    permissions: [],
    home: HOMES[role],
  }
}

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

interface Call {
  method: string
  url: string
  body: Record<string, unknown> | undefined
}

/** fetch simulé : appels enregistrés ; `/me` répond selon `me()` ; le reste par le gestionnaire. */
function mockApi(me: () => CurrentUser | null, handler: (call: Call) => Response | undefined) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const call: Call = {
        method: init?.method ?? 'GET',
        url: String(input),
        body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined,
      }
      calls.push(call)
      if (call.url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (call.url === '/api/v1/me') {
        const current = me()
        return current ? json(200, { data: current }) : json(401, { message: 'x', code: 'unauthenticated' })
      }
      const response = handler(call)
      if (response) return response
      throw new Error(`Appel inattendu : ${call.method} ${call.url}`)
    }),
  )
  return calls
}

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{`${location.pathname}${location.search}${location.hash}`}</output>
}

/** Lien collé dans l'adresse d'un onglet déjà ouvert : même document, seul le fragment change. */
let openInSameTab: (path: string) => void = () => undefined
function SameTab() {
  const navigate = useNavigate()
  useEffect(() => {
    openInSameTab = (path) => act(() => void navigate(path))
  })
  return null
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
        <LocationProbe />
        <SameTab />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return queryClient
}

/** Le cache TanStack (requêtes et envois) contient-il le jeton ou un mot de passe ? */
function cacheContainsSecret(queryClient: QueryClient): boolean {
  const content = JSON.stringify([
    queryClient.getQueryCache().getAll().map((query) => [query.queryKey, query.state.data ?? null]),
    queryClient.getMutationCache().getAll().map((mutation) => [mutation.state.variables ?? null, mutation.state.data ?? null]),
  ])
  return content.includes(TOKEN) || content.includes(PASSWORD)
}

async function fillNewPassword(password = PASSWORD, confirmation = password) {
  fireEvent.change(await screen.findByLabelText('Nouveau mot de passe'), { target: { value: password } })
  fireEvent.change(screen.getByLabelText('Confirmer le mot de passe'), { target: { value: confirmation } })
}

describe('Mot de passe oublié', () => {
  it("le lien de l'écran de connexion mène au formulaire ; même message pour toute adresse", async () => {
    const calls = mockApi(
      () => null,
      (call) =>
        call.url === '/api/v1/password/forgot'
          ? json(202, { message: 'Si un compte correspond à cette adresse, un e-mail vient d’être envoyé.' })
          : undefined,
    )
    renderAt('/login')

    fireEvent.click(await screen.findByRole('link', { name: 'Mot de passe oublié ?' }))
    expect(await screen.findByRole('heading', { name: 'Mot de passe oublié' })).toBeInTheDocument()
    expect(screen.getByText(/Entreprise : en cas d'oubli/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Adresse e-mail'), { target: { value: 'eleve@example.test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Recevoir le lien' }))

    expect(await screen.findByText('Si un compte correspond à cette adresse, un e-mail vient d’être envoyé.')).toHaveAttribute('role', 'status')
    expect(calls.find((c) => c.url === '/api/v1/password/forgot')?.body).toEqual({ email: 'eleve@example.test' })
  })

  it('affiche le délai quand la limite est atteinte', async () => {
    mockApi(
      () => null,
      (call) =>
        call.url === '/api/v1/password/forgot'
          ? json(429, { message: 'Trop de demandes. Réessayez dans 40 secondes.', code: 'too_many_requests', retry_after: 40 })
          : undefined,
    )
    renderAt('/mot-de-passe-oublie')

    fireEvent.change(await screen.findByLabelText('Adresse e-mail'), { target: { value: 'eleve@example.test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Recevoir le lien' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Réessayez dans 40 secondes.')
  })

  it("compte non activé à la connexion : proposition d'un nouveau lien d'activation", async () => {
    mockApi(
      () => null,
      (call) =>
        call.url === '/api/v1/login'
          ? json(403, { message: "Votre compte n'est pas encore activé.", code: 'account_not_activated' })
          : undefined,
    )
    renderAt('/login')

    fireEvent.change(await screen.findByLabelText("E-mail ou nom d'utilisateur"), { target: { value: 'cme@example.test' } })
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }))

    fireEvent.click(await screen.findByRole('link', { name: 'Recevoir un nouveau lien d’activation' }))
    expect(await screen.findByText('Ouvrez à nouveau le lien reçu par e-mail.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recevoir un nouveau lien' })).toBeInTheDocument()
  })
})

describe('Activer mon compte', () => {
  it('jeton lu dans le fragment, retiré de l’adresse, jamais dans une adresse d’API ; réessai après 422 ; accueil du rôle', async () => {
    let attempts = 0
    let activated = false
    // Numéro de session AU DÉPART de chaque activation (contre-revue 1 du code T-62, constat 1).
    const epochs: number[] = []
    const calls = mockApi(
      () => (activated ? user('cme', 'Samira') : null),
      (call) => {
        if (call.url === '/api/v1/activation/check') return json(200, { data: { first_name: 'Samira' } })
        if (call.url === '/api/v1/activation') {
          epochs.push(currentSessionEpoch())
          attempts += 1
          if (attempts === 1) {
            return json(422, { message: 'x', errors: { password: ['Ce mot de passe est trop courant. Choisissez-en un autre.'] } })
          }
          activated = true
          return json(200, { data: user('cme', 'Samira') })
        }
        return undefined
      },
    )
    const queryClient = renderAt(`/activation#${TOKEN}`)

    expect(await screen.findByText(/Bonjour Samira/)).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/activation$/)

    await fillNewPassword()
    const before = currentSessionEpoch()
    fireEvent.click(screen.getByRole('button', { name: 'Activer mon compte' }))
    expect(await screen.findByText('Ce mot de passe est trop courant. Choisissez-en un autre.')).toBeInTheDocument()

    // Même lien, sans rouvrir l'e-mail.
    fireEvent.click(screen.getByRole('button', { name: 'Activer mon compte' }))
    expect(await screen.findByRole('heading', { name: 'Tableau de bord' })).toBeInTheDocument()

    const posts = calls.filter((c) => c.url === '/api/v1/activation')
    expect(posts).toHaveLength(2)
    // L'activation ouvre une session : le numéro change AVANT chaque envoi.
    expect(epochs[0]).toBeGreaterThan(before)
    expect(epochs[1]).toBeGreaterThan(epochs[0])
    expect(posts.every((c) => c.body?.token === TOKEN)).toBe(true)
    expect(calls.some((c) => c.url.includes(TOKEN))).toBe(false)
    expect(cacheContainsSecret(queryClient)).toBe(false)
  })

  it.each([
    ['réussie', true],
    ['refusée', false],
  ])('activation encore en vol puis connexion %s dans le même onglet : la connexion attend la fin de l’activation (contre-revue 2 du code T-62, constat 1)', async (_label, accepted) => {
    let releaseActivation: (r: Response) => void = () => undefined
    const order: string[] = []
    const calls = mockApi(
      () => null,
      (call) => {
        if (call.url === '/api/v1/activation/check') return json(200, { data: { first_name: 'Samira' } })
        if (call.url === '/api/v1/activation') {
          order.push('activation')
          return new Promise<Response>((r) => {
            releaseActivation = r
          }) as unknown as Response
        }
        if (call.url === '/api/v1/login') {
          order.push('connexion')
          return accepted ? json(200, { data: user('cme', 'Camille') }) : json(422, { message: 'Identifiants incorrects.', errors: { identifier: ['Identifiants incorrects.'] } })
        }
        return undefined
      },
    )
    const queryClient = renderAt(`/activation#${TOKEN}`)
    expect(await screen.findByText(/Bonjour Samira/)).toBeInTheDocument()
    await fillNewPassword()
    fireEvent.click(screen.getByRole('button', { name: 'Activer mon compte' }))
    await waitFor(() => expect(order).toEqual(['activation']))

    fireEvent.click(screen.getByRole('link', { name: 'Retour à la connexion' }))
    fireEvent.change(await screen.findByLabelText("E-mail ou nom d'utilisateur"), { target: { value: 'camille-fictive' } })
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'mot-de-passe-fictif' } })
    fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }))
    await new Promise((r) => setTimeout(r, 50))
    // La connexion ne part pas tant que l'activation n'est pas terminée.
    expect(order).toEqual(['activation'])

    releaseActivation(json(200, { data: user('direction', 'Samira') }))
    await waitFor(() => expect(order).toEqual(['activation', 'connexion']))
    // Le compte affiché est celui de la DERNIÈRE transition terminée, comme le cookie de session.
    const expected = accepted ? 'Camille' : 'Samira'
    await waitFor(() => expect(queryClient.getQueryData<CurrentUser>(['auth', 'me'])?.first_name).toBe(expected))
    expect(calls.filter((c) => c.url === '/api/v1/login')).toHaveLength(1)
  })

  it('lien invalide (410) : message et formulaire de nouveau lien', async () => {
    mockApi(
      () => null,
      (call) => (call.url === '/api/v1/activation/check' ? json(410, { message: 'x', code: 'link_invalid' }) : undefined),
    )
    renderAt(`/activation#${TOKEN}`)

    expect(await screen.findByText('Ce lien n’est plus valable. Il a expiré ou a déjà été utilisé.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recevoir un nouveau lien' })).toBeInTheDocument()
  })

  it('rechargement sans fragment : invitation à rouvrir le lien, aucun appel de vérification', async () => {
    const calls = mockApi(() => null, () => undefined)
    renderAt('/activation')

    expect(await screen.findByText('Ouvrez à nouveau le lien reçu par e-mail.')).toBeInTheDocument()
    expect(calls.some((c) => c.url === '/api/v1/activation/check')).toBe(false)
  })

  it('erreur réseau puis 429 : le lien est conservé et le réessai fonctionne', async () => {
    let attempts = 0
    mockApi(
      () => null,
      (call) => {
        if (call.url === '/api/v1/activation/check') return json(200, { data: { first_name: 'Samira' } })
        if (call.url === '/api/v1/activation') {
          attempts += 1
          if (attempts === 1) throw new TypeError('Failed to fetch')
          if (attempts === 2) return json(429, { message: 'Trop de demandes. Réessayez dans 30 secondes.', code: 'too_many_requests' })
          return json(200, { data: user('cme') })
        }
        return undefined
      },
    )
    renderAt(`/activation#${TOKEN}`)

    await fillNewPassword()
    fireEvent.click(await screen.findByRole('button', { name: 'Activer mon compte' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Connexion au serveur impossible')
    fireEvent.click(screen.getByRole('button', { name: 'Activer mon compte' }))
    expect(await screen.findByText('Trop de demandes. Réessayez dans 30 secondes.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Activer mon compte' }))
    expect(await screen.findByRole('heading', { name: 'Tableau de bord' })).toBeInTheDocument()
  })

  it('les deux saisies doivent correspondre (contrôle avant envoi)', async () => {
    const calls = mockApi(
      () => null,
      (call) => (call.url === '/api/v1/activation/check' ? json(200, { data: { first_name: 'Samira' } }) : undefined),
    )
    renderAt(`/activation#${TOKEN}`)

    await fillNewPassword(PASSWORD, 'autre-chose-2026')
    fireEvent.click(await screen.findByRole('button', { name: 'Activer mon compte' }))

    expect(await screen.findByText('Les deux mots de passe ne correspondent pas.')).toBeInTheDocument()
    expect(calls.some((c) => c.url === '/api/v1/activation')).toBe(false)
  })
})

describe('Nouveau mot de passe', () => {
  it('autre compte connecté : bandeau, déconnexion puis réinitialisation, retour à la connexion avec message', async () => {
    let loggedIn = true
    const calls = mockApi(
      () => (loggedIn ? user('direction', 'Bachir') : null),
      (call) => {
        if (call.url === '/api/v1/password/reset/check') return json(200, { data: { valid: true } })
        if (call.url === '/api/v1/logout') {
          loggedIn = false
          return new Response(null, { status: 204 })
        }
        if (call.url === '/api/v1/password/reset') return json(200, { message: 'Mot de passe modifié. Vous pouvez vous connecter.' })
        return undefined
      },
    )
    const queryClient = renderAt(`/reinitialiser#${TOKEN}`)

    expect(await screen.findByText(/Vous êtes connecté en tant que Bachir Fictif\. Pour continuer, vous serez déconnecté\./)).toBeInTheDocument()

    await fillNewPassword()
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    expect(await screen.findByRole('heading', { name: 'Connexion' })).toBeInTheDocument()
    expect(screen.getByText('Mot de passe modifié. Vous pouvez vous connecter.')).toBeInTheDocument()
    const order = calls.filter((c) => c.method === 'POST').map((c) => c.url)
    expect(order.indexOf('/api/v1/logout')).toBeLessThan(order.indexOf('/api/v1/password/reset'))
    expect(cacheContainsSecret(queryClient)).toBe(false)
  })

  it('lien invalide : lien vers une nouvelle demande', async () => {
    mockApi(
      () => null,
      (call) => (call.url === '/api/v1/password/reset/check' ? json(410, { message: 'x', code: 'link_invalid' }) : undefined),
    )
    renderAt(`/reinitialiser#${TOKEN}`)

    expect(await screen.findByRole('link', { name: 'Demander un nouveau lien' })).toBeInTheDocument()
  })
})

describe('Mon profil', () => {
  it.each(['administrateur', 'cme', 'direction', 'entreprise', 'apprenant'] as RoleName[])(
    'lien « Mon profil » pour le rôle %s',
    async (role) => {
      mockApi(() => user(role), () => undefined)
      renderAt(HOMES[role])

      // Entreprise : « Profil entreprise » (entreprise-ordi-01) ; apprenant : menu du compte.
      if (role === 'apprenant') fireEvent.click(await screen.findByRole('button', { name: 'Menu du compte' }))
      fireEvent.click(await screen.findByRole('link', { name: role === 'entreprise' ? 'Profil entreprise' : 'Mon profil' }))
      expect(await screen.findByRole('heading', { name: 'Changer mon mot de passe' })).toBeInTheDocument()
    },
  )

  it('changement : mot de passe actuel faux puis succès ; rien dans le cache', async () => {
    let attempts = 0
    const calls = mockApi(
      () => user('entreprise'),
      (call) => {
        if (call.url === '/api/v1/me/password') {
          attempts += 1
          return attempts === 1
            ? json(422, { message: 'x', errors: { current_password: ['Mot de passe actuel incorrect.'] } })
            : new Response(null, { status: 204 })
        }
        return undefined
      },
    )
    const queryClient = renderAt('/profil')

    fireEvent.change(await screen.findByLabelText('Mot de passe actuel'), { target: { value: 'ancien-mot-2026' } })
    fireEvent.change(screen.getByLabelText('Nouveau mot de passe'), { target: { value: PASSWORD } })
    fireEvent.change(screen.getByLabelText('Confirmer le nouveau mot de passe'), { target: { value: PASSWORD } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText('Mot de passe actuel incorrect.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByText('Mot de passe modifié. Les autres recruteurs connectés à ce compte restent connectés.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Nouveau mot de passe')).toHaveValue(''))

    expect(calls.filter((c) => c.method === 'PUT').at(-1)?.body).toEqual({
      current_password: 'ancien-mot-2026',
      password: PASSWORD,
      password_confirmation: PASSWORD,
    })
    expect(cacheContainsSecret(queryClient)).toBe(false)
    expect(screen.queryByText(/ferme les sessions/)).not.toBeInTheDocument()
  })
})

describe('Nouveau lien ouvert sur une page déjà affichée (T-49, E-03)', () => {
  const NEW = 'B'.repeat(64)
  const PAGES = [
    ['/activation', '/api/v1/activation'],
    ['/reinitialiser', '/api/v1/password/reset'],
  ] as const
  const checks = (calls: Call[], api: string) => calls.filter((c) => c.url === `${api}/check`).map((c) => c.body?.token)

  it.each(PAGES)('%s sans lien, puis nouveau lien : vérifié, et retiré de l’adresse', async (page, api) => {
    const calls = mockApi(() => null, (call) => (call.url === `${api}/check` ? json(200, { data: { first_name: 'Samira' } }) : undefined))
    renderAt(page)
    expect(await screen.findByText('Ouvrez à nouveau le lien reçu par e-mail.')).toBeInTheDocument()
    openInSameTab(`${page}#${NEW}`)
    expect(await screen.findByLabelText('Nouveau mot de passe')).toBeInTheDocument()
    expect(checks(calls, api)).toEqual([NEW])
    expect(screen.getByTestId('location')).toHaveTextContent(new RegExp(`^${page}$`))
  })

  it.each(PAGES)('%s avec un lien expiré, puis nouveau lien : formulaire affiché', async (page, api) => {
    const calls = mockApi(() => null, (call) => (call.url === `${api}/check` ? (call.body?.token === NEW ? json(200, { data: {} }) : json(410, { message: 'x', code: 'link_invalid' })) : undefined))
    renderAt(`${page}#${TOKEN}`)
    expect(await screen.findByText('Ce lien n’est plus valable. Il a expiré ou a déjà été utilisé.')).toBeInTheDocument()
    openInSameTab(`${page}#${NEW}`)
    expect(await screen.findByLabelText('Nouveau mot de passe')).toBeInTheDocument()
    // Le même lien rouvert est vérifié de nouveau.
    openInSameTab(`${page}#${NEW}`)
    await waitFor(() => expect(checks(calls, api)).toEqual([TOKEN, NEW, NEW]))
    expect(await screen.findByLabelText('Nouveau mot de passe')).toBeInTheDocument()
  })

  it.each(PAGES)('%s : la réponse tardive de l’ancien lien est ignorée ; le mot de passe déjà tapé est effacé', async (page, api) => {
    const late: ((r: Response) => void)[] = []
    mockApi(() => null, () => undefined)
    const base = globalThis.fetch
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) !== `${api}/check`) return base(input, init)
      return new Promise<Response>((r) => late.push(r))
    })
    renderAt(`${page}#${TOKEN}`)
    await waitFor(() => expect(late).toHaveLength(1))
    openInSameTab(`${page}#${NEW}`)
    await waitFor(() => expect(late).toHaveLength(2))
    late[1](json(200, { data: {} }))
    await fillNewPassword()
    late[0](json(410, { message: 'x', code: 'link_invalid' }))
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    expect(screen.getByLabelText('Nouveau mot de passe')).toHaveValue(PASSWORD)

    openInSameTab(`${page}#${TOKEN}`)
    await waitFor(() => expect(late).toHaveLength(3))
    late[2](json(200, { data: {} }))
    expect(await screen.findByLabelText('Nouveau mot de passe')).toHaveValue('')
  })

  it.each(PAGES)('%s : refus tardif d’un envoi fait avec l’ancien lien → le nouveau reste valable', async (page, api) => {
    let refuse: (r: Response) => void = () => undefined
    mockApi(() => null, (call) => (call.url === `${api}/check` ? json(200, { data: {} }) : undefined))
    const base = globalThis.fetch
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => (String(input) === api ? new Promise<Response>((r) => (refuse = r)) : base(input, init)))
    renderAt(`${page}#${TOKEN}`)
    await fillNewPassword()
    fireEvent.click(screen.getByRole('button', { name: page === '/activation' ? 'Activer mon compte' : 'Enregistrer' }))
    await screen.findByRole('button', { name: page === '/activation' ? 'Activation…' : 'Enregistrement…' })
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    openInSameTab(`${page}#${NEW}`)
    expect(await screen.findByLabelText('Nouveau mot de passe')).toHaveValue('')
    refuse(json(410, { message: 'x', code: 'link_invalid' }))
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    expect(screen.getByLabelText('Nouveau mot de passe')).toBeInTheDocument()
  })

  const SUBMIT = { '/activation': ['Activer mon compte', 'Activation…'], '/reinitialiser': ['Enregistrer', 'Enregistrement…'] }
  /** Envoi du premier lien retenu, puis nouveau lien ouvert dans le même onglet. */
  async function submitThenOpen(page: '/activation' | '/reinitialiser', api: string, check: (call: Call) => Response | Promise<Response>) {
    let accept: (r: Response) => void = () => undefined
    let session: CurrentUser | null = null
    const calls = mockApi(() => session, (call) => (call.url === '/api/v1/logout' ? new Response(null, { status: 204 }) : undefined))
    const base = globalThis.fetch
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined
      if (String(input) === api) return new Promise<Response>((r) => (accept = r))
      if (String(input) === `${api}/check`) {
        const call = { method: 'POST', url: String(input), body }
        calls.push(call)
        return Promise.resolve(check(call))
      }
      return base(input, init)
    })
    renderAt(`${page}#${TOKEN}`)
    await fillNewPassword()
    fireEvent.click(screen.getByRole('button', { name: SUBMIT[page][0] }))
    await screen.findByRole('button', { name: SUBMIT[page][1] })
    await act(async () => new Promise((r) => setTimeout(r, 20)))
    openInSameTab(`${page}#${NEW}`)
    const succeed = async () => {
      session = page === '/activation' ? user('cme', 'Ancienne') : null
      await act(async () => {
        accept(page === '/activation' ? json(200, { data: session }) : json(200, { message: 'Mot de passe enregistré.' }))
        await new Promise((r) => setTimeout(r, 30))
      })
    }
    return { calls, succeed, refuse: () => act(async () => accept(json(410, { message: 'x', code: 'link_invalid' }))) }
  }

  it.each(PAGES)('%s : succès tardif de l’ancien lien → le formulaire du nouveau et sa saisie restent (revue T-49, constat 2)', async (page, api) => {
    const { succeed, refuse } = await submitThenOpen(page, api, () => json(200, { data: {} }))
    await waitFor(() => expect(screen.getByLabelText('Nouveau mot de passe')).toHaveValue(''))
    await fillNewPassword()
    await succeed()
    expect(screen.getByTestId('location')).toHaveTextContent(new RegExp(`^${page}$`))
    expect(screen.getByLabelText('Nouveau mot de passe')).toHaveValue(PASSWORD)
    // Le jeton du nouveau lien est toujours là : l'envoi part avec lui.
    fireEvent.click(screen.getByRole('button', { name: SUBMIT[page][0] }))
    expect(await screen.findByRole('button', { name: SUBMIT[page][1] })).toBeInTheDocument()
    await act(async () => new Promise((r) => setTimeout(r, 30)))
    // Envoi terminé : les changements de session passent un par un, un envoi en attente bloquerait le test suivant.
    await refuse()
    expect(await screen.findByText(/^Ce lien n’est plus valable/)).toBeInTheDocument()
  })

  it.each(PAGES)('%s : nouveau lien en cours de vérification pendant le succès de l’ancien → vérifié de nouveau, sans erreur', async (page, api) => {
    let release: (r: Response) => void = () => undefined
    let held = true
    const { calls, succeed } = await submitThenOpen(page, api, (call) => (call.body?.token === NEW && held ? new Promise<Response>((r) => (release = r)) : json(200, { data: {} })))
    await waitFor(() => expect(checks(calls, api)).toEqual([TOKEN, NEW]))
    await succeed()
    held = false
    await act(async () => release(json(200, { data: {} })))
    expect(await screen.findByLabelText('Nouveau mot de passe')).toHaveValue('')
    expect(checks(calls, api)).toEqual([TOKEN, NEW, NEW])
    expect(screen.getByTestId('location')).toHaveTextContent(new RegExp(`^${page}$`))
  })
})
