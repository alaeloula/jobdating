import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppRoutes from '../AppRoutes'
import type { CurrentUser } from '../auth/types'
import { loadPdfjs } from '../cv/pdf'
import type { Evaluation, EvaluationOptions } from './evaluationApi'
import type { EventLearnerSheet } from './learnersApi'
import type { Passage } from './passagesApi'
import { onLayerEscape, pushLayer, removeLayer } from '../lib/modalLayers'

/**
 * Grille d'évaluation et sauvegarde automatique (T-31, plan v1.2, §§ 3 et 4) : rubriques, file de
 * sauvegarde (une requête en vol, même identifiant en nouvelle tentative, saisie récente jamais écrasée),
 * refus 422 ciblé, fermeture, finalisation avant Terminer, confirmation de départ, recruteurs. Données fictives.
 */
vi.mock('../cv/pdf', async (original) => ({ ...(await original<typeof import('../cv/pdf')>()), loadPdfjs: vi.fn(), reloadPage: vi.fn() }))

const COMPANY: CurrentUser = {
  id: 9, first_name: 'Entreprise', last_name: 'Fictive', email: null, username: 'entreprise-fictive',
  role: 'entreprise', role_label: 'Entreprise', permissions: ['learners.view', 'cv.view', 'passages.create', 'passages.cancel', 'evaluations.update'], home: '/entreprise',
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const ref = (id: number, label: string) => ({ id, label })
const other = (id: number, label: string) => ({ id, label, is_other: true })

const OPTIONS: EvaluationOptions = {
  opportunities: [ref(1, 'Stage fictif'), ref(2, 'Emploi fictif'), other(3, 'Autre fictive')],
  strengths: [ref(11, 'Curieux'), ref(12, 'Projets solides')],
  improvements: [ref(21, 'CV à améliorer')],
  recruiters: [{ id: 31, name: 'Recruteur Fictif', email: 'recruteur@example.test', phone: '0600000000', job_title: 'RH' }],
  last_recruiter_id: 31,
}

function sheet(): EventLearnerSheet {
  return {
    id: 5, first_name: 'Prénom5', last_name: 'Nom5', email: 'apprenant5@example.test', filiere: ref(1, 'JAVA'), campus: ref(1, 'Campus Fictif'),
    school_class: ref(1, 'Classe Fictive'), promotion: ref(1, 'Promotion Fictive'), meetings: 1, competences: [], cv: null,
  }
}
function evaluation(extra: Partial<Evaluation> = {}): Evaluation {
  return {
    outcome: null, level_technical: null, level_communication: null, level_motivation: null, level_fit: null, comment: null,
    opportunity: null, opportunity_other: null, strengths: [], improvements: [], followup_requested: false, recruiter: null, updated_at: '2026-12-15T10:00:00Z', ...extra,
  }
}
function passage(extra: Partial<Passage> = {}): Passage {
  return { id: 7, status: 'a_evaluer', started_at: '2026-12-15T10:42:00+00:00', ended_at: null, number: 1, can_write: true, learner: sheet(), evaluation: null, ...extra }
}
function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
function deferred() {
  let resolve: (r: Response) => void = () => undefined
  const promise = new Promise<Response>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

type Body = Record<string, unknown>
type Handler = (body: Body | null, n: number) => Response | Promise<Response>

/** Faux serveur : « METHODE /chemin » ; les sauvegardes sans gestionnaire renvoient l'évaluation reconstruite. */
function mockApi(routes: Record<string, Handler> = {}) {
  const calls: { method: string; path: string; body: Body | null }[] = []
  let state = evaluation()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Body) : null
      const path = url.replace(/^\/api\/v1/, '').split('?')[0]
      calls.push({ method, path, body })
      if (url === '/sanctum/csrf-cookie') return new Response(null, { status: 204 })
      if (url === '/api/v1/me') return json(200, { data: COMPANY })
      if (url.startsWith('/api/v1/referentials/')) return json(200, { data: [] })
      const key = `${method} ${path}`
      const n = calls.filter((c) => `${c.method} ${c.path}` === key).length
      if (routes[key]) return routes[key](body, n)
      if (key === 'GET /me/passages/7') return json(200, { data: passage() })
      if (key === 'GET /me/evaluation-options') return json(200, { data: OPTIONS })
      if (key === 'PATCH /me/passages/7/evaluation' && body) {
        state = applyBody(state, body)
        return json(200, { data: state, saved_at: '2026-12-15T10:43:00Z', replayed: false })
      }
      if (method === 'GET' && path.startsWith('/me/event-learners')) return json(200, { state: 'not_participating', event: null, placement: null, data: [], meta: null })
      throw new Error(`Appel inattendu : ${key}`)
    }),
  )
  return {
    calls,
    patches: () => calls.filter((c) => c.method === 'PATCH').map((c) => c.body as Body),
    posts: (path: string) => calls.filter((c) => c.method === 'POST' && c.path === path),
  }
}

/** Le faux serveur applique une sauvegarde comme le vrai (valeurs absolues, effets automatiques). */
function applyBody(e: Evaluation, body: Body): Evaluation {
  const next = { ...e }
  for (const [k, v] of Object.entries(body)) {
    if (k === 'save_id' || k === 'shown_learner_id') continue
    if (k === 'opportunity_id') next.opportunity = OPTIONS.opportunities.find((o) => o.id === v) ?? null
    else if (k === 'strength_ids') next.strengths = OPTIONS.strengths.filter((o) => (v as number[]).includes(o.id))
    else if (k === 'improvement_ids') next.improvements = OPTIONS.improvements.filter((o) => (v as number[]).includes(o.id))
    else if (k === 'recruiter_id') next.recruiter = OPTIONS.recruiters.find((r) => r.id === v) ?? null
    else (next as Record<string, unknown>)[k] = v === '' ? null : v
  }
  if (next.outcome !== 'retenu' && next.outcome !== 'a_l_etude') next.opportunity = null
  if (!next.opportunity?.is_other) next.opportunity_other = null
  if (!next.followup_requested) next.recruiter = null
  return next
}

/** Client de requêtes du dernier rendu : permet de déclencher l'invalidation faite par le CV. */
let lastClient: QueryClient

function renderAt(path = '/entreprise/entretien/7', state: unknown = { listUrl: '/entreprise/apprenants' }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  lastClient = queryClient
  // Liste puis entretien dans l'historique : le retour du navigateur (POP) est testable.
  const router = createMemoryRouter([{ path: '*', element: <AppRoutes /> }], { initialEntries: ['/entreprise/apprenants', { pathname: path, state }], initialIndex: 1 })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

/**
 * Réouverture depuis la liste, une fois celle-ci ENTIÈREMENT chargée : sinon sa mise à jour d'adresse
 * (filtres) peut ramener vers la liste pendant la réouverture (échecs sur la CI de la PR #37, E-08).
 */
const reopen = async (router: ReturnType<typeof renderAt>) => {
  expect(await screen.findByText('Aucun événement pour votre entreprise')).toBeInTheDocument()
  await act(async () => router.navigate('/entreprise/entretien/7'))
  await waitFor(() => expect(router.state.location.pathname).toBe('/entreprise/entretien/7'))
}

/** « Plus de détails » (T-67) : appréciation et points cités, repliés à l'ouverture. */
const detailsToggle = () => screen.getByRole('button', { name: /^Plus de détails/ })
/** Bouton de l'écran ; les détails sont ouverts s'il s'y trouve. */
const button = (name: string | RegExp) => {
  const visible = screen.queryByRole('button', { name })
  if (visible) return visible
  if (detailsToggle().getAttribute('aria-expanded') === 'false') fireEvent.click(detailsToggle())
  return screen.getByRole('button', { name })
}
/** Même recherche, après le chargement de l'écran. */
const findButton = async (name: string | RegExp) => {
  await screen.findByRole('button', { name: /^Plus de détails/ })
  return button(name)
}
/** Menu « … » puis « Annuler ce passage » (T-67). */
const askCancel = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Autres actions' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Annuler ce passage' }))
}
/** Plus rien en attente ; un refus non corrigé reste signalé à la place de « Enregistré automatiquement » (T-67). */
const settled = () => screen.findByText(/^(Enregistré automatiquement|Choix refusé)$/)
const pressed = (el: HTMLElement) => el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-checked') === 'true'
/** Pastille d'opportunité (choix unique, T-65). */
const opp = (name: string | RegExp) => screen.getByRole('radio', { name })

/** Opportunité masquée par « Non adéquat » : vraiment vidée, donc rien de coché au retour sur « À l’étude ». */
const noHiddenOpportunity = () => {
  expect(screen.queryByRole('radiogroup', { name: 'Opportunité envisagée' })).not.toBeInTheDocument()
  fireEvent.click(button(/^À l’étude/))
  expect(within(screen.getByRole('radiogroup', { name: 'Opportunité envisagée' })).getAllByRole('radio').length).toBeGreaterThan(0)
  expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument()
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }))
  vi.mocked(loadPdfjs).mockReset()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Écran allégé (T-67)', () => {
  const filled = () => evaluation({ followup_requested: true, outcome: 'a_l_etude', level_technical: 3, level_fit: 2, strengths: [ref(11, 'Curieux')] })

  it('« Plus de détails » : replié à l’ouverture, nombre de choix faits, replier ne perd ni n’envoie rien', async () => {
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: filled() }) }),
      'PATCH /me/passages/7/evaluation': (body) => json(200, { data: applyBody(filled(), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    const toggle = await screen.findByRole('button', { name: /^Plus de détails/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveTextContent('3 renseignés')
    expect(screen.queryByText('Compétences techniques')).not.toBeInTheDocument()
    // Le reste est visible sans rien ouvrir.
    expect(pressed(screen.getByRole('button', { name: /^À l’étude/ }))).toBe(true)
    expect(screen.getByRole('radiogroup', { name: 'Opportunité envisagée' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Commentaire' })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Je souhaite revoir cet apprenant' })).toBeInTheDocument()

    fireEvent.click(toggle)
    fireEvent.click(screen.getByRole('button', { name: 'CV à améliorer' }))
    expect(toggle).toHaveTextContent('4 renseignés')
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(toggle)
    expect(screen.queryByRole('button', { name: 'CV à améliorer' })).not.toBeInTheDocument()
    fireEvent.click(toggle)
    expect(pressed(screen.getByRole('button', { name: 'CV à améliorer' }))).toBe(true)
    expect(pressed(screen.getByRole('button', { name: 'Curieux' }))).toBe(true)
    await screen.findByText('Enregistré automatiquement')
    expect(api.patches()).toHaveLength(1)
  })

  it('rien de renseigné : « facultatif » ; l’entretien se termine sans ouvrir les détails', async () => {
    const api = mockApi({ 'POST /me/passages/7/finish': () => json(200, { data: passage({ status: 'evalue' }) }) })
    renderAt()
    expect(await screen.findByRole('button', { name: /^Plus de détails/ })).toHaveTextContent('facultatif')
    fireEvent.click(screen.getByRole('button', { name: 'Terminer l’entretien' }))
    await waitFor(() => expect(api.posts('/me/passages/7/finish')).toHaveLength(1))
  })

  it.each([
    ['un niveau', 'level_technical', '3 sur 4 : Opérationnel avec accompagnement'],
    ['un point fort', 'strength_ids', 'Curieux'],
    ['un point à améliorer', 'improvement_ids', 'CV à améliorer'],
  ])('refus du serveur sur %s replié : le bloc s’ouvre seul, message visible ; on peut le replier', async (_label, field, name) => {
    const slow = deferred()
    mockApi({ 'PATCH /me/passages/7/evaluation': () => slow.promise })
    renderAt()
    fireEvent.click(await findButton(name))
    fireEvent.click(detailsToggle())
    expect(detailsToggle()).toHaveAttribute('aria-expanded', 'false')
    await act(async () => slow.resolve(json(422, { message: 'Refus.', errors: { [field]: ['Choix refusé.'] } })))
    expect(await screen.findByText('Choix refusé.')).toBeVisible()
    expect(detailsToggle()).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(detailsToggle())
    expect(detailsToggle()).toHaveAttribute('aria-expanded', 'false')
    expect(detailsToggle()).toHaveTextContent('À corriger')
  })

  it('deux refus de suite : chacun rouvre le bloc ; rappel près de la décision, « Voir » mène au champ', async () => {
    const api = mockApi({
      'PATCH /me/passages/7/evaluation': (body) => {
        const field = ['strength_ids', 'improvement_ids'].find((f) => f in (body ?? {}))
        return field && body && (body[field] as number[]).length > 0
          ? json(422, { message: 'Refus.', errors: { [field]: [`Refus ${field}.`] } })
          : json(200, { data: evaluation(), saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await findButton('Curieux'))
    expect(await screen.findByText('Refus strength_ids.')).toBeVisible()
    expect(screen.getByText('Non enregistré : Points forts.')).toBeInTheDocument()
    // Le bloc dit la vérité : tout n'est pas enregistré.
    expect(screen.getByText('Choix refusé')).toBeInTheDocument()
    expect(screen.queryByText('Enregistré automatiquement')).not.toBeInTheDocument()

    // Second refus alors que le premier est encore affiché, bloc replié entre-temps.
    fireEvent.click(screen.getByRole('button', { name: 'CV à améliorer' }))
    fireEvent.click(detailsToggle())
    expect(detailsToggle()).toHaveAttribute('aria-expanded', 'false')
    expect(await screen.findByText('Refus improvement_ids.')).toBeVisible()
    expect(detailsToggle()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Non enregistré : Points forts, Points à améliorer.')).toBeInTheDocument()

    fireEvent.click(detailsToggle())
    fireEvent.click(screen.getByRole('button', { name: 'Voir : Points forts' }))
    expect(detailsToggle()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Curieux' })).toHaveFocus()
    expect(api.patches()).toHaveLength(2)
  })

  it('un refus n’enlève pas le focus d’une saisie en cours', async () => {
    const slow = deferred()
    mockApi({ 'PATCH /me/passages/7/evaluation': () => slow.promise })
    renderAt()
    fireEvent.click(await findButton('Curieux'))
    fireEvent.click(detailsToggle())
    const comment = screen.getByRole('textbox', { name: 'Commentaire' })
    comment.focus()
    await act(async () => slow.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Choix refusé ici.'] } })))
    expect(await screen.findByText('Choix refusé ici.')).toBeVisible()
    expect(comment).toHaveFocus()
  })

  it('choix proposés non chargés : message et relecture, jamais « Aucune valeur proposée » ; le reste est utilisable', async () => {
    const first = deferred()
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: filled() }) }),
      'GET /me/evaluation-options': (_body, n) => (n === 1 ? first.promise : json(200, { data: OPTIONS })),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Plus de détails/ }))
    expect(screen.getAllByText('Chargement des choix…').length).toBe(2)
    await act(async () => first.resolve(json(503, { message: 'Indisponible.' })))
    expect(await screen.findByText(/n’ont pas pu être chargés/)).toBeInTheDocument()
    expect(screen.getAllByText('Choix non chargés.').length).toBe(2)
    expect(screen.queryByText('Aucune valeur proposée.')).not.toBeInTheDocument()
    // Valeur déjà choisie toujours visible, jamais dite « désactivée » ; décision et commentaire modifiables.
    expect(screen.queryByText('(désactivée)')).not.toBeInTheDocument()
    expect(pressed(screen.getByRole('button', { name: 'Curieux' }))).toBe(true)
    expect(screen.getByRole('button', { name: /^Adéquat/ })).toBeEnabled()
    expect(screen.getByRole('textbox', { name: 'Commentaire' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Recharger les choix' }))
    expect(await screen.findByRole('button', { name: 'Projets solides' })).toBeInTheDocument()
    expect(screen.queryByText(/n’ont pas pu être chargés/)).not.toBeInTheDocument()
    expect(api.calls.filter((c) => c.path === '/me/evaluation-options')).toHaveLength(2)
  })

  it('relecture des choix en échec après un refus : prévenu, choix gardés, « Recharger les choix » les met à jour', async () => {
    const api = mockApi({
      'GET /me/evaluation-options': (_body, n) => (n === 1 ? json(200, { data: OPTIONS }) : n === 2 ? json(503, { message: 'Indisponible.' }) : json(200, { data: { ...OPTIONS, strengths: [ref(12, 'Projets solides')] } })),
      'PATCH /me/passages/7/evaluation': () => json(422, { message: 'Refus.', errors: { strength_ids: ['Étiquette désactivée.'] } }),
    })
    renderAt()
    await screen.findByRole('button', { name: /^Plus de détails/ })
    expect(screen.queryByText(/peut-être plus à jour/)).not.toBeInTheDocument()
    fireEvent.click(await findButton('Curieux'))
    expect(await screen.findByText('Les choix proposés ne sont peut-être plus à jour.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Projets solides' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Recharger les choix' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Curieux' })).not.toBeInTheDocument())
    expect(screen.queryByText(/peut-être plus à jour/)).not.toBeInTheDocument()
    expect(api.calls.filter((c) => c.path === '/me/evaluation-options')).toHaveLength(3)
  })

  it('recruteur refusé, demande coupée ailleurs : la raison reste et « Voir » mène à l’interrupteur', async () => {
    mockApi({
      // Sans dernier recruteur : rien n'est repris à la réactivation, le refus doit partir avec l'interrupteur.
      'GET /me/evaluation-options': () => json(200, { data: { ...OPTIONS, last_recruiter_id: null } }),
      'GET /me/passages/7': (_body, n) => json(200, { data: passage({ evaluation: evaluation({ followup_requested: n === 1 }) }) }),
      'PATCH /me/passages/7/evaluation': (body) =>
        body && 'recruiter_id' in body && body.recruiter_id !== null
          ? json(422, { message: 'Refus.', errors: { recruiter_id: ['Demandez d’abord un entretien complémentaire.'] } })
          : json(200, { data: evaluation({ followup_requested: body?.followup_requested === true }), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: /^Recruteur Fictif/ }))
    const toggle = screen.getByRole('switch')
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    expect(screen.getByText('Demandez d’abord un entretien complémentaire.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Voir : Recruteur à recontacter' }))
    expect(toggle).toHaveFocus()
    // Interrupteur touché : le refus est levé, rien ne bloque la suite.
    fireEvent.click(toggle)
    fireEvent.click(toggle)
    expect(screen.queryByText(/^Non enregistré/)).not.toBeInTheDocument()
    expect(await screen.findByText('Enregistré automatiquement')).toBeInTheDocument()
  })

  it('liste vraiment vide : « Aucune valeur proposée », sans message d’erreur', async () => {
    mockApi({ 'GET /me/evaluation-options': () => json(200, { data: { ...OPTIONS, strengths: [], improvements: [] } }) })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Plus de détails/ }))
    expect(await screen.findAllByText('Aucune valeur proposée.')).toHaveLength(2)
    expect(screen.queryByText(/n’ont pas pu être chargés/)).not.toBeInTheDocument()
  })

  describe('annulation incertaine, relecture en échec, commentaire en attente (revue du code, constat 1)', () => {
    /** Commentaire non sauvegardé, annulation sans réponse sûre, première relecture en échec : écran « non chargé ». */
    const stuck = async (after: (n: number) => Response | Promise<Response>) => {
      const network = { online: false }
      const api = mockApi({
        'GET /me/passages/7': (_body, n) => (n === 1 ? json(200, { data: passage() }) : n === 2 ? json(503, { message: 'Indisponible.' }) : after(n)),
        'POST /me/passages/7/cancel': () => json(503, { message: 'Indisponible.' }),
        'PATCH /me/passages/7/evaluation': (body) => (network.online ? json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false }) : json(503, { message: 'Indisponible.' })),
      })
      renderAt()
      const comment = await screen.findByRole('textbox', { name: 'Commentaire' })
      fireEvent.change(comment, { target: { value: 'Texte fictif à garder' } })
      fireEvent.blur(comment)
      await waitFor(() => expect(api.patches().length).toBeGreaterThan(0))
      await askCancel()
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }))
      expect(await screen.findByText('L’entretien n’a pas pu être chargé.')).toBeInTheDocument()
      expect(screen.getByText(/Votre saisie est gardée/)).toBeInTheDocument()
      // Aucune action possible tant que l'état n'est pas relu.
      expect(screen.queryByRole('textbox', { name: 'Commentaire' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Terminer|Autres actions|Confirmer|^Adéquat/ })).not.toBeInTheDocument()
      return { api, network }
    }

    it('passage toujours actif : le commentaire revient et part, sans seconde annulation', async () => {
      const { api, network } = await stuck(() => json(200, { data: passage({ evaluation: evaluation({ outcome: 'retenu' }) }) }))
      fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
      expect(await screen.findByRole('textbox', { name: 'Commentaire' })).toHaveValue('Texte fictif à garder')
      expect(screen.queryByText('L’entretien n’a pas pu être chargé.')).not.toBeInTheDocument()
      // Le reste suit l'état relu : choix fait entre-temps depuis un autre appareil.
      await waitFor(() => expect(pressed(screen.getByRole('button', { name: /^Adéquat/ }))).toBe(true))
      const sent = api.patches().length
      network.online = true
      await waitFor(() => expect(api.patches().length).toBeGreaterThan(sent), { timeout: 6000 })
      expect(await screen.findByText('Enregistré automatiquement')).toBeInTheDocument()
      expect(api.patches().at(-1)).toMatchObject({ comment: 'Texte fictif à garder' })
      expect(new Set(api.patches().map((b) => b.save_id)).size).toBe(1)
      expect(screen.getByRole('textbox', { name: 'Commentaire' })).toHaveValue('Texte fictif à garder')
      expect(api.posts('/me/passages/7/cancel')).toHaveLength(1)
    }, 15000)

    it('passage finalement annulé : l’état relu est affiché, sans grille', async () => {
      await stuck(() => json(200, { data: passage({ status: 'annule', number: null }) }))
      fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
      expect(await screen.findByRole('heading', { name: 'Passage annulé' })).toBeInTheDocument()
      expect(screen.queryByRole('textbox', { name: 'Commentaire' })).not.toBeInTheDocument()
    })

    it('seconde relecture en échec : toujours bloqué ; une sauvegarde acceptée relance la lecture', async () => {
      const { api, network } = await stuck((n) => (n === 3 ? json(503, { message: 'Toujours indisponible.' }) : json(200, { data: passage({ evaluation: evaluation({ comment: 'Texte fictif à garder' }) }) })))
      fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
      expect(await screen.findByText(/Toujours indisponible\./)).toBeInTheDocument()
      expect(screen.queryByRole('textbox', { name: 'Commentaire' })).not.toBeInTheDocument()
      network.online = true
      expect(await screen.findByRole('textbox', { name: 'Commentaire' }, { timeout: 9000 })).toHaveValue('Texte fictif à garder')
      expect(screen.queryByText('L’entretien n’a pas pu être chargé.')).not.toBeInTheDocument()
      expect(api.calls.filter((c) => c.method === 'GET' && c.path === '/me/passages/7')).toHaveLength(4)
    }, 20000)

    it('décision confirmée pendant une lecture plus ancienne : jamais perdue à la réouverture', async () => {
      const first = deferred()
      const reread = deferred()
      const api = mockApi({
        'GET /me/passages/7': (_body, n) => (n === 1 ? json(200, { data: passage() }) : n === 3 ? reread.promise : json(503, { message: 'Indisponible.' })),
        'POST /me/passages/7/cancel': () => json(503, { message: 'Indisponible.' }),
        'PATCH /me/passages/7/evaluation': (_body, n) =>
          n === 1 ? first.promise : json(200, { data: evaluation({ comment: 'Texte fictif', outcome: 'non_retenu' }), saved_at: 'x', replayed: false }),
      })
      const router = renderAt()
      const comment = await screen.findByRole('textbox', { name: 'Commentaire' })
      fireEvent.change(comment, { target: { value: 'Texte fictif' } })
      fireEvent.blur(comment)
      await waitFor(() => expect(api.patches()).toHaveLength(1))
      fireEvent.click(button(/^Non adéquat/))
      await askCancel()
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }))
      await screen.findByText('L’entretien n’a pas pu être chargé.')
      // Le commentaire accepté lance la lecture ; la décision est acceptée avant la réponse, plus ancienne.
      await act(async () => first.resolve(json(200, { data: evaluation({ comment: 'Texte fictif' }), saved_at: 'x', replayed: false })))
      const reads = () => api.calls.filter((c) => c.method === 'GET' && c.path === '/me/passages/7')
      await waitFor(() => expect(reads()).toHaveLength(3))
      await waitFor(() => expect(api.patches()).toHaveLength(2))
      await waitFor(() => expect(lastClient.getQueryData<{ evaluation: { outcome: string } }>(['passage', 7])?.evaluation.outcome).toBe('non_retenu'))
      await act(async () => reread.resolve(json(200, { data: passage({ evaluation: evaluation({ comment: 'Texte fictif' }) }) })))
      expect(await screen.findByRole('textbox', { name: 'Commentaire' })).toHaveValue('Texte fictif')

      await act(async () => router.navigate('/entreprise/apprenants'))
      await reopen(router)
      await waitFor(() => expect(reads()).toHaveLength(4))
      expect(pressed(button(/^Non adéquat/))).toBe(true)
      expect(screen.getByRole('textbox', { name: 'Commentaire' })).toHaveValue('Texte fictif')
    }, 15000)

    it.each([
      ['réponse tardive', false],
      ['réponse perdue puis rejouée', true],
    ])('passage réellement annulé, sauvegarde confirmée après coup (%s) : jamais de grille avant la relecture', async (_label, replayed) => {
      const late = deferred()
      const reread = deferred()
      const saved = () => json(200, { data: evaluation({ comment: 'Texte fictif' }), saved_at: 'x', replayed })
      const api = mockApi({
        'GET /me/passages/7': (_body, n) => (n === 1 ? json(200, { data: passage() }) : n === 2 ? json(503, { message: 'Indisponible.' }) : reread.promise),
        'POST /me/passages/7/cancel': () => json(503, { message: 'Indisponible.' }),
        'PATCH /me/passages/7/evaluation': (_body, n) => (!replayed ? late.promise : n === 1 ? json(503, { message: 'Indisponible.' }) : saved()),
      })
      renderAt()
      const comment = await screen.findByRole('textbox', { name: 'Commentaire' })
      fireEvent.change(comment, { target: { value: 'Texte fictif' } })
      fireEvent.blur(comment)
      await waitFor(() => expect(api.patches()).toHaveLength(1))
      await askCancel()
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }))
      await screen.findByText('L’entretien n’a pas pu être chargé.')
      if (!replayed) await act(async () => late.resolve(saved()))
      // La confirmation relance la lecture ; elle ne rend pas l'écran.
      const reads = () => api.calls.filter((c) => c.method === 'GET' && c.path === '/me/passages/7')
      await waitFor(() => expect(reads()).toHaveLength(3), { timeout: 4000 })
      expect(screen.getByText('L’entretien n’a pas pu être chargé.')).toBeInTheDocument()
      expect(screen.queryByRole('textbox', { name: 'Commentaire' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Autres actions' })).not.toBeInTheDocument()
      await act(async () => reread.resolve(json(200, { data: passage({ status: 'annule', number: null }) })))
      expect(await screen.findByRole('heading', { name: 'Passage annulé' })).toBeInTheDocument()
      expect(screen.queryByRole('textbox', { name: 'Commentaire' })).not.toBeInTheDocument()
    }, 15000)
  })

  it('après le jour J : les détails s’ouvrent encore, sans pouvoir être modifiés ; aucun état de sauvegarde', async () => {
    mockApi({ 'GET /me/passages/7': () => json(200, { data: passage({ status: 'evalue', can_write: false, evaluation: filled() }) }) })
    renderAt()
    const chip = await findButton('Curieux')
    expect(detailsToggle()).toBeEnabled()
    expect(chip).toBeDisabled()
    expect(pressed(chip)).toBe(true)
    expect(screen.getByRole('button', { name: '3 sur 4 : Opérationnel avec accompagnement' })).toBeDisabled()
    for (const label of [/^Adéquat/, /^À l’étude/, /^Non adéquat/]) expect(button(label)).toBeDisabled()
    expect(screen.getByRole('textbox', { name: 'Commentaire' })).toBeDisabled()
    expect(screen.getByRole('switch')).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Stage fictif' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Ajouter un recruteur' })).not.toBeInTheDocument()
    expect(screen.queryByText('Enregistré automatiquement')).not.toBeInTheDocument()
  })

  it('menu « … » : clavier, Échap, clic à côté ; confirmation toujours demandée et focus rendu', async () => {
    const api = mockApi()
    renderAt()
    const trigger = await screen.findByRole('button', { name: 'Autres actions' })
    expect(screen.queryByText('Annuler ce passage')).not.toBeInTheDocument()
    fireEvent.click(trigger)
    const item = screen.getByRole('menuitem', { name: 'Annuler ce passage' })
    expect(item).toHaveFocus()
    fireEvent.keyDown(item, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    fireEvent.click(trigger)
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await askCancel()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Garder le passage' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Autres actions' })).toHaveFocus()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)
  })

  it('recruteur : vide refusé sans envoi ; un seul téléphone suffit et sert de nom', async () => {
    const phoneOnly = { id: 32, name: null, email: null, phone: '0611111111', job_title: 'RH' }
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: evaluation({ followup_requested: true }) }) }),
      'POST /me/recruiters': () => json(201, { data: phoneOnly }),
      'PATCH /me/passages/7/evaluation': () => json(200, { data: evaluation({ followup_requested: true, recruiter: phoneOnly }), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter un recruteur' }))
    const form = screen.getByRole('form', { name: 'Ajouter un recruteur' })
    for (const label of ['Nom', 'Fonction', 'E-mail', 'Téléphone']) expect(within(form).getByLabelText(label)).not.toBeRequired()
    fireEvent.change(within(form).getByLabelText('Nom'), { target: { value: '   ' } })
    fireEvent.submit(form)
    expect(within(form).getByRole('alert')).toHaveTextContent('Remplissez au moins une information.')
    expect(api.posts('/me/recruiters')).toHaveLength(0)

    fireEvent.change(within(form).getByLabelText('Téléphone'), { target: { value: '0611111111' } })
    expect(within(form).queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.submit(form)
    expect(await screen.findByRole('radio', { name: /^0611111111\s*· RH$/ })).toBeChecked()
    expect(api.posts('/me/recruiters')).toHaveLength(1)
  })

  it('recruteur vide refusé par le serveur : message affiché dans le formulaire', async () => {
    mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: evaluation({ followup_requested: true }) }) }),
      'POST /me/recruiters': () => json(422, { message: 'Refus.', errors: { recruiter: ['Remplissez au moins une information.'] } }),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter un recruteur' }))
    const form = screen.getByRole('form', { name: 'Ajouter un recruteur' })
    fireEvent.change(within(form).getByLabelText('Nom'), { target: { value: 'X' } })
    fireEvent.submit(form)
    expect(await within(form).findByRole('alert')).toHaveTextContent('Remplissez au moins une information.')
  })
})

describe('Rubriques de la grille', () => {
  it('suite, opportunités, niveau en toutes lettres, retrait par nouvel appui', async () => {
    const api = mockApi()
    renderAt()
    const retenu = await findButton(/^Adéquat/)
    expect(screen.queryByRole('radiogroup', { name: 'Opportunité envisagée' })).not.toBeInTheDocument()

    fireEvent.click(retenu)
    expect(pressed(retenu)).toBe(true)
    fireEvent.click(await screen.findByRole('radio', { name: 'Stage fictif' }))
    fireEvent.click(button('3 sur 4 : Opérationnel avec accompagnement'))
    await waitFor(() => expect(api.patches()).toHaveLength(3))
    expect(api.patches()[0]).toEqual({ outcome: 'retenu', save_id: expect.stringMatching(UUID), shown_learner_id: expect.any(Number) })
    expect(api.patches()[1]).toMatchObject({ opportunity_id: 1 })
    expect(screen.getAllByText('Opérationnel avec accompagnement').length).toBeGreaterThan(0)
    expect(pressed(opp('Stage fictif'))).toBe(true)

    // Nouvel appui : retrait ; les opportunités disparaissent (vidées par le serveur).
    fireEvent.click(retenu)
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ outcome: null }))
    expect(screen.queryByRole('radiogroup', { name: 'Opportunité envisagée' })).not.toBeInTheDocument()
    expect(pressed(retenu)).toBe(false)
    await screen.findByText(/Enregistré automatiquement/)
  })

  it('valeur désactivée déjà choisie : affichée et retirable', async () => {
    const api = mockApi({ 'GET /me/passages/7': () => json(200, { data: passage({ evaluation: evaluation({ strengths: [{ id: 99, label: 'Ancienne étiquette', active: false }] }) }) }) })
    renderAt()
    const chip = await findButton(/Ancienne étiquette/)
    expect(chip).toHaveTextContent('(désactivée)')
    expect(pressed(chip)).toBe(true)
    fireEvent.click(chip)
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ strength_ids: [] }))
    // Retirée, elle n'est plus proposée.
    expect(screen.queryByRole('button', { name: /Ancienne étiquette/ })).not.toBeInTheDocument()
  })
})

describe('File de sauvegarde', () => {
  it('une requête à la fois ; choix suivants regroupés dans la requête suivante, avec un nouvel identifiant', async () => {
    const first = deferred()
    const api = mockApi({ 'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(evaluation({ outcome: 'a_l_etude' }), body ?? {}), saved_at: 'x', replayed: false })) })
    renderAt()
    fireEvent.click(await findButton(/^À l’étude/))
    fireEvent.click(button('2 sur 4 : Correcte'))
    fireEvent.click(button('4 sur 4 : Excellente'))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 50))
    expect(api.patches()).toHaveLength(1)
    expect(screen.getByText('Sauvegarde…')).toBeInTheDocument()

    await act(async () => first.resolve(json(200, { data: evaluation({ outcome: 'a_l_etude' }), saved_at: 'x', replayed: false })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    const [a, b] = api.patches()
    expect(b).toMatchObject({ level_communication: 2, level_fit: 4 })
    expect(b.save_id).not.toBe(a.save_id)
  })

  it('réseau coupé : nouvelle tentative avec le même identifiant et le même contenu', async () => {
    const api = mockApi({
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) throw new TypeError('Failed to fetch')
        return json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await findButton(/^Non adéquat/))
    expect(await screen.findByText('Non sauvegardé, nouvelle tentative…')).toBeInTheDocument()
    await waitFor(() => expect(api.patches()).toHaveLength(2), { timeout: 3000 })
    expect(api.patches()[1]).toEqual(api.patches()[0])
    expect(await screen.findByText(/Enregistré automatiquement/)).toBeInTheDocument()
  })

  it('la réponse n’écrase jamais une saisie plus récente', async () => {
    const first = deferred()
    mockApi({ 'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(evaluation({ level_technical: 3 }), body ?? {}), saved_at: 'x', replayed: false })) })
    renderAt()
    fireEvent.click(await findButton('2 sur 4 : Bases à consolider'))
    fireEvent.click(button('3 sur 4 : Opérationnel avec accompagnement'))
    await act(async () => first.resolve(json(200, { data: evaluation({ level_technical: 2 }), saved_at: 'x', replayed: false })))
    expect(pressed(button('3 sur 4 : Opérationnel avec accompagnement'))).toBe(true)
    expect(pressed(button('2 sur 4 : Bases à consolider'))).toBe(false)
  })

  it('422 ciblé : message sous la rubrique, valeur rétablie, autres rubriques renvoyées, grille modifiable', async () => {
    const api = mockApi({
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return json(422, { message: 'Refus.', errors: { strength_ids: ['Une étiquette choisie n’est plus proposée : actualisez la liste.'] } })
        return json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    const curieux = await findButton('Curieux')
    fireEvent.click(curieux)
    expect(await screen.findByText('Une étiquette choisie n’est plus proposée : actualisez la liste.')).toBeInTheDocument()
    expect(pressed(curieux)).toBe(false)
    fireEvent.click(screen.getAllByRole('button', { name: '1 sur 4 : Faible' })[0])
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ level_motivation: 1 }))
    expect(button('Curieux')).toBeEnabled()
  })

  it('422 sur une requête à plusieurs rubriques : les rubriques valides repartent avec un nouvel identifiant', async () => {
    const first = deferred()
    const api = mockApi({
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return first.promise
        if (n === 2) return json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } })
        return json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await findButton(/^Adéquat/))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(button('Curieux'))
    fireEvent.click(screen.getAllByRole('button', { name: '4 sur 4 : Excellente' })[0])
    await act(async () => first.resolve(json(200, { data: evaluation({ outcome: 'retenu' }), saved_at: 'x', replayed: false })))
    await waitFor(() => expect(api.patches()).toHaveLength(3))
    const [, refused, resent] = api.patches()
    expect(refused).toMatchObject({ strength_ids: [11], level_fit: 4 })
    expect(resent).toMatchObject({ level_fit: 4 })
    expect(resent).not.toHaveProperty('strength_ids')
    expect(resent.save_id).not.toBe(refused.save_id)
    expect(pressed(button('Curieux'))).toBe(false)
  })

  it('après un refus, la grille reprend l’état relu sur le serveur, sans écraser une saisie plus récente', async () => {
    let reads = 0
    mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        // Relecture : une autre session a choisi « Projets solides » et le niveau d'adéquation 2.
        return json(200, { data: passage({ evaluation: reads > 1 ? evaluation({ strengths: [ref(12, 'Projets solides')], level_fit: 2 }) : evaluation({ strengths: [ref(11, 'Curieux')] }) }) })
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 1 ? json(422, { message: 'Refus.', errors: { improvement_ids: ['Refusé.'] } }) : json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    expect(pressed(await findButton('Curieux'))).toBe(true)
    fireEvent.click(button('CV à améliorer'))
    await waitFor(() => expect(pressed(button('Projets solides'))).toBe(true))
    expect(pressed(button('Curieux'))).toBe(false)
    expect(pressed(screen.getAllByRole('button', { name: '2 sur 4 : Partielle' })[0])).toBe(true)
  })

  it.each([
    ['un niveau', 'level_fit'],
    ['un ensemble d’étiquettes', 'strength_ids'],
  ])('relecture arrivée en retard : jamais réappliquée sur %s choisi et sauvegardé depuis', async (_label, field) => {
    const reread = deferred()
    let reads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage() }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 1 ? json(422, { message: 'Refus.', errors: { improvement_ids: ['Refusé.'] } }) : json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await findButton('CV à améliorer'))
    await screen.findByText('Refusé.')
    await waitFor(() => expect(reads).toBe(2))
    // Pendant la relecture : nouveau choix, sauvegardé.
    const recent = field === 'level_fit' ? screen.getAllByRole('button', { name: '3 sur 4 : Bonne' })[0] : button('Curieux')
    fireEvent.click(recent)
    await waitFor(() => expect(api.patches().at(-1)).toHaveProperty(field))
    await settled()
    // L'ancienne réponse arrive : une autre valeur, plus ancienne que ce choix.
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: evaluation({ level_fit: 2, strengths: [ref(12, 'Projets solides')], comment: 'Autre session' }) }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Autre session'))
    expect(pressed(recent)).toBe(true)
    if (field === 'level_fit') expect(pressed(screen.getAllByRole('button', { name: '2 sur 4 : Partielle' })[0])).toBe(false)
    else expect(pressed(button('Projets solides'))).toBe(false)
    expect(api.patches()).toHaveLength(2)
  })

  it.each([
    ['sans refus préalable', false],
    ['après un refus et sa relecture', true],
  ])('relecture pour le CV arrivée en retard (%s) : la grille n’est jamais touchée', async (_label, refusedFirst) => {
    const late = deferred()
    let reads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        if (reads === (refusedFirst ? 3 : 2)) return late.promise
        return json(200, { data: passage() })
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        refusedFirst && n === 1 ? json(422, { message: 'Refus.', errors: { improvement_ids: ['Refusé.'] } }) : json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    await findButton(/^Adéquat/)
    if (refusedFirst) {
      fireEvent.click(button('CV à améliorer'))
      await screen.findByText('Refusé.')
      await waitFor(() => expect(reads).toBe(2))
    }
    // Invalidation faite par le CV (« onOutdated »), réponse retardée.
    await act(async () => {
      void lastClient.invalidateQueries({ queryKey: ['passage', 7] })
    })
    await waitFor(() => expect(reads).toBe(refusedFirst ? 3 : 2))
    const recent = button('3 sur 4 : Bonne')
    fireEvent.click(recent)
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ level_fit: 3 }))
    await settled()
    await act(async () => {
      late.resolve(json(200, { data: passage({ evaluation: evaluation({ level_fit: 2, comment: 'Ancienne réponse' }) }) }))
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(pressed(recent)).toBe(true)
    expect(pressed(screen.getAllByRole('button', { name: '2 sur 4 : Partielle' })[0])).toBe(false)
    expect(screen.getByLabelText('Commentaire')).toHaveValue('')
  })

  it.each([
    ['une rubrique', false],
    ['plusieurs rubriques', true],
  ])('choix déjà en file au lancement de la relecture (%s) : jamais remplacé après sa confirmation', async (_label, several) => {
    const first = deferred()
    const reread = deferred()
    let reads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: evaluation({ level_fit: 2 }) }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(evaluation({ level_fit: 2 }), body ?? {}), saved_at: 'x', replayed: false })),
    })
    renderAt()
    fireEvent.click(await findButton('CV à améliorer'))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    // Pendant la requête lente : choix mis en file.
    const level = screen.getAllByRole('button', { name: '3 sur 4 : Bonne' })[0]
    fireEvent.click(level)
    if (several) fireEvent.click(button('Curieux'))
    await act(async () => first.resolve(json(422, { message: 'Refus.', errors: { improvement_ids: ['Refusé.'] } })))
    await waitFor(() => expect(reads).toBe(2))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await settled()
    // L'ancienne réponse de relecture arrive après la confirmation du choix en file.
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: evaluation({ level_fit: 2, comment: 'Témoin relu' }) }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Témoin relu'))
    expect(pressed(level)).toBe(true)
    if (several) expect(pressed(button('Curieux'))).toBe(true)
  })

  it('libellé d’une valeur désactivée gardé après une relecture du CV qui ne la contient plus ; toujours retirable', async () => {
    let reads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return json(200, { data: passage({ evaluation: reads === 1 ? evaluation({ strengths: [{ id: 99, label: 'Ancienne étiquette', active: false }] }) : evaluation() }) })
      },
    })
    renderAt()
    await findButton(/Ancienne étiquette/)
    await act(async () => {
      await lastClient.invalidateQueries({ queryKey: ['passage', 7] })
    })
    expect(reads).toBe(2)
    const chip = screen.getByRole('button', { name: /Ancienne étiquette/ })
    expect(pressed(chip)).toBe(true)
    fireEvent.click(chip)
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ strength_ids: [] }))
  })

  it('effacement automatique d’un choix en file (Non adéquat → opportunités) : jamais rétabli par une ancienne relecture', async () => {
    const first = deferred()
    const reread = deferred()
    let reads = 0
    const start = evaluation({ outcome: 'retenu', opportunity: ref(1, 'Stage fictif') })
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: start }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(start, body ?? {}), saved_at: 'x', replayed: false })),
    })
    renderAt()
    fireEvent.click(await findButton('Curieux'))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(button(/^Non adéquat/))
    await act(async () => first.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await settled()
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: { ...start, comment: 'Témoin relu' } }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Témoin relu'))
    expect(pressed(button(/^Non adéquat/))).toBe(true)
    noHiddenOpportunity()
  })

  it('effacement automatique d’un choix en file (interrupteur coupé → recruteur) : jamais rétabli', async () => {
    const first = deferred()
    const reread = deferred()
    let reads = 0
    const start = evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] })
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: start }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(start, body ?? {}), saved_at: 'x', replayed: false })),
    })
    renderAt()
    fireEvent.click(await findButton('Curieux'))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(screen.getByRole('switch', { name: 'Je souhaite revoir cet apprenant' }))
    await act(async () => first.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await settled()
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: { ...start, followup_requested: false, comment: 'Témoin relu' } }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Témoin relu'))
    // Réactivation : le recruteur effacé ne revient pas tout seul ; le dernier recruteur est proposé et envoyé.
    fireEvent.click(screen.getByRole('switch', { name: 'Je souhaite revoir cet apprenant' }))
    await waitFor(() => expect(api.patches().some((b) => b.recruiter_id === 31)).toBe(true))
  })

  it('choix confirmé puis retiré des valeurs proposées, relecture en échec : sa pastille reste visible et retirable', async () => {
    let reads = 0
    let optionReads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage() }) : json(503, { message: 'Indisponible.' })
      },
      'GET /me/evaluation-options': () => {
        optionReads += 1
        return json(200, { data: optionReads === 1 ? OPTIONS : { ...OPTIONS, strengths: OPTIONS.strengths.filter((t) => t.id !== 11) } })
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 2 ? json(422, { message: 'Refus.', errors: { improvement_ids: ['Refusé.'] } }) : json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await findButton('Curieux'))
    await screen.findByText(/Enregistré automatiquement/)
    fireEvent.click(button('CV à améliorer'))
    await screen.findByText(/n’a pas pu être relu/)
    await waitFor(() => expect(optionReads).toBe(2))
    const chip = screen.getByRole('button', { name: /Curieux/ })
    expect(pressed(chip)).toBe(true)
    fireEvent.click(chip)
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ strength_ids: [] }))
  })

  it('dépendance déjà vide, suite changée APRÈS le départ de la relecture : l’ancienne opportunité ne revient pas', async () => {
    const first = deferred()
    const reread = deferred()
    let reads = 0
    const start = evaluation({ outcome: 'a_l_etude' })
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: start }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(start, body ?? {}), saved_at: 'x', replayed: false })),
    })
    renderAt()
    fireEvent.click(await findButton('Curieux'))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    await act(async () => first.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } })))
    await waitFor(() => expect(reads).toBe(2))
    fireEvent.click(button(/^Non adéquat/))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await settled()
    // Ancienne réponse : une autre session avait choisi Stage avant ce « Non adéquat ».
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: evaluation({ outcome: 'a_l_etude', opportunity: ref(1, 'Stage fictif'), comment: 'Témoin relu' }) }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Témoin relu'))
    noHiddenOpportunity()
  })

  it('dépendance déjà vide, suite mise en file pendant une sauvegarde : la réponse de celle-ci ne rétablit pas l’opportunité', async () => {
    const first = deferred()
    const second = deferred()
    const start = evaluation({ outcome: 'a_l_etude' })
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: start }) }),
      'PATCH /me/passages/7/evaluation': (_body, n) => (n === 1 ? first.promise : second.promise),
    })
    renderAt()
    fireEvent.click(await findButton('Curieux'))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(button(/^Non adéquat/))
    await act(async () => first.resolve(json(200, { data: evaluation({ outcome: 'a_l_etude', opportunity: ref(1, 'Stage fictif'), strengths: [ref(11, 'Curieux')] }), saved_at: 'x', replayed: false })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    expect(pressed(button(/^Non adéquat/))).toBe(true)
    noHiddenOpportunity()
  })

  it('recruteur déjà vide, interrupteur coupé APRÈS le départ de la relecture : l’ancien recruteur ne revient pas', async () => {
    const first = deferred()
    const reread = deferred()
    let reads = 0
    const start = evaluation({ followup_requested: true })
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: start }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? first.promise : json(200, { data: applyBody(start, body ?? {}), saved_at: 'x', replayed: false })),
    })
    renderAt()
    fireEvent.click(await findButton('Curieux'))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    await act(async () => first.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } })))
    await waitFor(() => expect(reads).toBe(2))
    fireEvent.click(screen.getByRole('switch', { name: 'Je souhaite revoir cet apprenant' }))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0], comment: 'Témoin relu' }) }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Témoin relu'))
    // Réactivation : recruteur vide, le dernier recruteur est donc proposé et envoyé explicitement.
    fireEvent.click(screen.getByRole('switch', { name: 'Je souhaite revoir cet apprenant' }))
    await waitFor(() => expect(api.patches().some((b) => b.recruiter_id === 31)).toBe(true))
  })

  it('ajout de recruteur annulé pendant sa création, autre choix fait : la réponse tardive ne sélectionne rien', async () => {
    const creation = deferred()
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] }) }) }),
      'POST /me/recruiters': () => creation.promise,
      'PATCH /me/passages/7/evaluation': (body) => json(200, { data: applyBody(evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] }), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await findButton('Ajouter un recruteur'))
    const form = screen.getByRole('form', { name: 'Ajouter un recruteur' })
    fireEvent.change(within(form).getByLabelText('Nom'), { target: { value: 'Tardif Fictif' } })
    fireEvent.change(within(form).getByLabelText('E-mail'), { target: { value: 'tardif@example.test' } })
    fireEvent.change(within(form).getByLabelText('Téléphone'), { target: { value: '06' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => expect(api.posts('/me/recruiters')).toHaveLength(1))
    fireEvent.click(within(form).getByRole('button', { name: 'Annuler' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Recruteur non précisé' }))
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ recruiter_id: null }))
    const before = api.patches().length
    await act(async () => creation.resolve(json(201, { data: { id: 32, name: 'Tardif Fictif', email: 'tardif@example.test', phone: '06', job_title: null } })))
    await new Promise((r) => setTimeout(r, 50))
    expect(api.patches()).toHaveLength(before)
    expect(screen.getByRole('radio', { name: 'Recruteur non précisé' })).toBeChecked()
    expect(screen.getByRole('radio', { name: /Tardif Fictif/ })).not.toBeChecked()
  })

  it('recruteur créé et choisi, relecture de la liste en échec : sa case reste visible et cochée', async () => {
    let optionReads = 0
    mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: evaluation({ followup_requested: true }) }) }),
      'GET /me/evaluation-options': () => {
        optionReads += 1
        return optionReads === 1 ? json(200, { data: OPTIONS }) : json(503, { message: 'Indisponible.' })
      },
      'POST /me/recruiters': () => json(201, { data: { id: 32, name: 'Nouveau Fictif', email: 'nouveau@example.test', phone: '06', job_title: null } }),
      'PATCH /me/passages/7/evaluation': (body) => {
        const e = applyBody(evaluation({ followup_requested: true }), body ?? {})
        if (body?.recruiter_id === 32) e.recruiter = { id: 32, name: 'Nouveau Fictif', email: 'nouveau@example.test', phone: '06', job_title: null }
        return json(200, { data: e, saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await findButton('Ajouter un recruteur'))
    const form = screen.getByRole('form', { name: 'Ajouter un recruteur' })
    fireEvent.change(within(form).getByLabelText('Nom'), { target: { value: 'Nouveau Fictif' } })
    fireEvent.change(within(form).getByLabelText('E-mail'), { target: { value: 'nouveau@example.test' } })
    fireEvent.change(within(form).getByLabelText('Téléphone'), { target: { value: '06' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Ajouter' }))
    // Relecture après la création, puis après le choix confirmé (contre-revue 2 du code T-65) : toutes en échec.
    await waitFor(() => expect(optionReads).toBeGreaterThanOrEqual(2))
    await screen.findByText(/Enregistré automatiquement/)
    expect(screen.getByRole('radio', { name: /Nouveau Fictif/ })).toBeChecked()
  })

  it.each([
    ['opportunité', 'opportunites'],
    ['recruteur', 'recruteur'],
  ])('ancien parent dans une relecture : n’efface pas un choix de %s plus récent et confirmé', async (_label, kind) => {
    const reread = deferred()
    let reads = 0
    const start = kind === 'opportunites' ? evaluation({ outcome: 'retenu' }) : evaluation({ followup_requested: true })
    // Instantané ancien d'une autre session : parent opposé (Non adéquat, ou demande coupée).
    const old = kind === 'opportunites' ? evaluation({ outcome: 'non_retenu', comment: 'Témoin relu' }) : evaluation({ followup_requested: false, comment: 'Témoin relu' })
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: start }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 1 ? json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } }) : json(200, { data: applyBody(start, body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await findButton('Curieux'))
    await screen.findByText('Refusé.')
    await waitFor(() => expect(reads).toBe(2))
    // Choix enfant fait après le départ de la relecture, confirmé avec le parent compatible.
    if (kind === 'opportunites') fireEvent.click(opp('Stage fictif'))
    else fireEvent.click(screen.getByRole('radio', { name: /Recruteur Fictif/ }))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await settled()
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: old }) })))
    await waitFor(() => expect(screen.getByLabelText('Commentaire')).toHaveValue('Témoin relu'))
    if (kind === 'opportunites') {
      expect(pressed(button(/^Adéquat/))).toBe(true)
      expect(pressed(opp('Stage fictif'))).toBe(true)
    } else {
      expect(screen.getByRole('switch', { name: 'Je souhaite revoir cet apprenant' })).toHaveAttribute('aria-checked', 'true')
      expect(screen.getByRole('radio', { name: /Recruteur Fictif/ })).toBeChecked()
    }
    expect(api.patches()).toHaveLength(2)
  })

  it('relecture demandée par la grille en échec : grille inchangée, saisie conservée', async () => {
    let reads = 0
    mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage() }) : json(503, { message: 'Indisponible.' })
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 2 ? json(422, { message: 'Refus.', errors: { improvement_ids: ['Refusé.'] } }) : json(200, { data: applyBody(evaluation(), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await findButton(/^Adéquat/))
    await waitFor(() => expect(pressed(button(/^Adéquat/))).toBe(true))
    fireEvent.click(button('CV à améliorer'))
    await screen.findByText('Refusé.')
    await waitFor(() => expect(reads).toBe(2))
    expect(pressed(button(/^Adéquat/))).toBe(true)
    expect(screen.getByText(/n’a pas pu être relu/)).toBeInTheDocument()
  })

  it('fermeture (jour J terminé) : grille en lecture, message', async () => {
    mockApi({ 'PATCH /me/passages/7/evaluation': () => json(409, { message: 'Fermé.', code: 'passage_closed' }) })
    renderAt()
    fireEvent.click(await findButton(/^Adéquat/))
    expect(await screen.findByText('Les entretiens de cet événement sont fermés : la grille est désormais en lecture seule.')).toBeInTheDocument()
    await waitFor(() => expect(button(/^À l’étude/)).toBeDisabled())
  })
})

describe('Terminer et départ', () => {
  it('commentaire puis Terminer dans la seconde : le commentaire part AVANT Terminer', async () => {
    const api = mockApi({ 'POST /me/passages/7/finish': () => json(200, { data: passage({ status: 'evalue', ended_at: '2026-12-15T11:00:00+00:00' }) }) })
    renderAt()
    fireEvent.change(await screen.findByLabelText('Commentaire'), { target: { value: 'À recontacter' } })
    fireEvent.click(button(/Terminer l’entretien/))
    await waitFor(() => expect(api.posts('/me/passages/7/finish')).toHaveLength(1))
    const order = api.calls.filter((c) => c.method !== 'GET').map((c) => c.method)
    expect(order).toEqual(['PATCH', 'POST'])
    expect(api.patches()[0]).toMatchObject({ comment: 'À recontacter' })
  })

  it('sauvegarde impossible : Terminer n’est pas envoyé', async () => {
    const api = mockApi({
      'PATCH /me/passages/7/evaluation': () => {
        throw new TypeError('Failed to fetch')
      },
    })
    renderAt()
    fireEvent.click(await findButton(/^Adéquat/))
    fireEvent.click(button(/Terminer l’entretien/))
    expect(await screen.findByText(/l’entretien n’a pas été terminé/)).toBeInTheDocument()
    expect(api.posts('/me/passages/7/finish')).toHaveLength(0)
  })

  it('refus 422 pendant la finalisation : Terminer n’est pas envoyé, grille de nouveau modifiable', async () => {
    const pending = deferred()
    const api = mockApi({ 'PATCH /me/passages/7/evaluation': () => pending.promise })
    renderAt()
    fireEvent.click(await findButton('Curieux'))
    fireEvent.click(button(/Terminer l’entretien/))
    await act(async () => pending.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Une étiquette choisie n’est plus proposée : actualisez la liste.'] } })))
    expect(await screen.findByText(/l’entretien n’a pas été terminé/)).toBeInTheDocument()
    expect(screen.getByText('Une étiquette choisie n’est plus proposée : actualisez la liste.')).toBeInTheDocument()
    expect(api.posts('/me/passages/7/finish')).toHaveLength(0)
    await waitFor(() => expect(button('Curieux')).toBeEnabled())
  })

  it('annulation lente : la protection de départ reste active ; après succès, retour sans confirmation', async () => {
    const save = deferred()
    const cancel = deferred()
    mockApi({ 'PATCH /me/passages/7/evaluation': () => save.promise, 'POST /me/passages/7/cancel': () => cancel.promise })
    const router = renderAt()
    fireEvent.click(await findButton(/^Adéquat/))
    await askCancel()
    fireEvent.click(button('Confirmer l’annulation'))
    fireEvent.click(button('Apprenants'))
    expect(await screen.findByRole('alertdialog', { name: 'Des choix ne sont pas encore sauvegardés.' })).toBeInTheDocument()
    fireEvent.click(button('Rester'))
    await act(async () => cancel.resolve(json(200, { data: passage({ status: 'annule', number: null }) })))
    await waitFor(() => expect(router.state.location.pathname).toBe('/entreprise/apprenants'))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('confirmation de départ : focus gardé dans la fenêtre, Échap = Rester, focus rendu', async () => {
    const pending = deferred()
    mockApi({ 'PATCH /me/passages/7/evaluation': () => pending.promise })
    renderAt()
    fireEvent.click(await findButton(/^Adéquat/))
    const back = button('Apprenants')
    back.focus()
    fireEvent.click(back)
    const dialog = await screen.findByRole('alertdialog')
    const stay = within(dialog).getByRole('button', { name: 'Rester' })
    const leave = within(dialog).getByRole('button', { name: 'Quitter quand même' })
    expect(stay).toHaveFocus()
    fireEvent.keyDown(stay, { key: 'Tab' })
    expect(leave).toHaveFocus()
    fireEvent.keyDown(leave, { key: 'Tab', shiftKey: true })
    expect(stay).toHaveFocus()
    let top: HTMLElement = back
    while (top.parentElement && top.parentElement !== document.body) top = top.parentElement
    expect(top.inert).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(back).toHaveFocus()
  })

  it('Échap sur la confirmation au-dessus d’une autre couche : une seule fermeture à la fois', async () => {
    // Couche inférieure fictive, même protocole que le plein écran du CV.
    let lowerClosed = 0
    const lower = pushLayer('plein-ecran-fictif')
    const lowerEscape = onLayerEscape(lower, () => {
      lowerClosed += 1
    })
    document.addEventListener('keydown', lowerEscape)
    try {
      const pending = deferred()
      mockApi({ 'PATCH /me/passages/7/evaluation': () => pending.promise })
      renderAt()
      fireEvent.click(await findButton(/^Adéquat/))
      fireEvent.click(button('Apprenants'))
      await screen.findByRole('alertdialog')
      fireEvent.keyDown(document, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
      expect(lowerClosed).toBe(0)
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(lowerClosed).toBe(1)
    } finally {
      document.removeEventListener('keydown', lowerEscape)
      removeLayer(lower)
    }
  })

  it('départ avec un choix non sauvegardé : Rester garde l’écran, Quitter part', async () => {
    const pending = deferred()
    mockApi({ 'PATCH /me/passages/7/evaluation': () => pending.promise })
    const router = renderAt()
    fireEvent.click(await findButton(/^Adéquat/))
    fireEvent.click(button('Apprenants'))
    const dialog = await screen.findByRole('alertdialog', { name: 'Des choix ne sont pas encore sauvegardés.' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rester' }))
    expect(router.state.location.pathname).toBe('/entreprise/entretien/7')
    expect(pressed(button(/^Adéquat/))).toBe(true)

    await act(async () => {
      await router.navigate(-1)
    })
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Quitter quand même' }))
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/entreprise/entretien/7'))
  })

  it('tout est sauvegardé : aucun blocage au départ', async () => {
    mockApi()
    const router = renderAt()
    fireEvent.click(await findButton(/^Adéquat/))
    await screen.findByText(/Enregistré automatiquement/)
    fireEvent.click(button('Apprenants'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/entreprise/apprenants'))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})

describe('Entretien complémentaire', () => {
  it('activation : dernier recruteur proposé ; désactivation ; ajout d’un recruteur puis doublon', async () => {
    let created = false
    const api = mockApi({
      'POST /me/recruiters': () => {
        if (!created) {
          created = true
          OPTIONS.recruiters.push({ id: 32, name: 'Nouveau Fictif', email: 'nouveau@example.test', phone: '0611111111', job_title: null })
          return json(201, { data: OPTIONS.recruiters[1] })
        }
        return json(422, { message: 'Existe.', code: 'recruiter_exists', errors: { email: ['Existe.'] }, recruiter: OPTIONS.recruiters[0] })
      },
    })
    renderAt()
    fireEvent.click(await screen.findByRole('switch', { name: 'Je souhaite revoir cet apprenant' }))
    await waitFor(() => expect(api.patches().map((p) => Object.keys(p).filter((k) => k !== 'save_id' && k !== 'shown_learner_id')).flat()).toEqual(['followup_requested', 'recruiter_id']))
    const radio = screen.getByRole('radio', { name: /Recruteur Fictif/ })
    expect(radio).toBeChecked()
    // Constat 7 : vrais boutons radio d'un même groupe ; « Ajouter » hors du groupe.
    const group = screen.getByRole('group', { name: 'Recruteur à recontacter' })
    expect(within(group).getAllByRole('radio').every((r) => (r as HTMLInputElement).name === (radio as HTMLInputElement).name)).toBe(true)
    expect(within(group).queryByRole('button', { name: 'Ajouter un recruteur' })).not.toBeInTheDocument()

    fireEvent.click(button('Ajouter un recruteur'))
    const form = screen.getByRole('form', { name: 'Ajouter un recruteur' })
    fireEvent.change(within(form).getByLabelText('Nom'), { target: { value: 'Nouveau Fictif' } })
    fireEvent.change(within(form).getByLabelText('E-mail'), { target: { value: 'nouveau@example.test' } })
    fireEvent.change(within(form).getByLabelText('Téléphone'), { target: { value: '0611111111' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ recruiter_id: 32 }))

    fireEvent.click(button('Ajouter un recruteur'))
    const again = screen.getByRole('form', { name: 'Ajouter un recruteur' })
    fireEvent.change(within(again).getByLabelText('Nom'), { target: { value: 'Doublon' } })
    fireEvent.change(within(again).getByLabelText('E-mail'), { target: { value: 'RECRUTEUR@example.test' } })
    fireEvent.change(within(again).getByLabelText('Téléphone'), { target: { value: '06' } })
    fireEvent.click(within(again).getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ recruiter_id: 31 }))
    OPTIONS.recruiters.splice(1)

    fireEvent.click(screen.getByRole('switch', { name: 'Je souhaite revoir cet apprenant' }))
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ followup_requested: false }))
    expect(screen.queryByRole('group', { name: 'Recruteur à recontacter' })).not.toBeInTheDocument()
  })
})

describe('Modifier l’évaluation (T-32)', () => {
  const END = '2026-12-15T11:00:00+00:00'
  const SAVED = 'Évaluation de Prénom5 Nom5 enregistrée.'
  /** Passage « Évalué » dont le faux serveur garde l'évaluation à jour (relectures comprises). */
  function evaluated(start: Evaluation = evaluation({ outcome: 'a_l_etude', level_fit: 2 }), routes: Record<string, Handler> = {}) {
    let current = start
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: current }) }),
      'PATCH /me/passages/7/evaluation': (body) => {
        current = applyBody(current, body ?? {})
        return json(200, { data: current, saved_at: 'x', replayed: false })
      },
      ...routes,
    })
    return api
  }
  const save = () => fireEvent.click(button('Enregistrer les modifications'))
  it('mode « Modifier » : bandeau, valeurs pré-remplies, sauvegarde, puis retour avec message et sans Terminer', async () => {
    const api = evaluated()
    const router = renderAt()
    expect(await screen.findByRole('heading', { name: 'Modifier l’évaluation' })).toBeInTheDocument()
    expect(screen.getByText(/Vous modifiez l’évaluation de ce passage/)).toBeInTheDocument()
    expect(pressed(button(/^À l’étude/))).toBe(true)
    expect(screen.queryByRole('button', { name: /Terminer l’entretien/ })).not.toBeInTheDocument()

    fireEvent.click(button(/^Adéquat/))
    fireEvent.change(screen.getByLabelText('Commentaire'), { target: { value: 'Revu après échange' } })
    save()
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entreprise/apprenants')
    expect(api.patches().map((b) => Object.keys(b).filter((k) => k !== 'save_id' && k !== 'shown_learner_id'))).toEqual([['outcome'], ['comment']])
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)

    // Réouverture : les nouvelles valeurs, jamais une copie ancienne du cache.
    await reopen(router)
    await waitFor(() => expect(pressed(button(/^Adéquat/))).toBe(true), { timeout: 3000 })
    expect(screen.getByLabelText('Commentaire')).toHaveValue('Revu après échange')
  })

  it('rien en attente : retour direct, aucune requête d’écriture', async () => {
    const api = evaluated()
    const router = renderAt()
    await screen.findByRole('heading', { name: 'Modifier l’évaluation' })
    save()
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entreprise/apprenants')
    expect(api.calls.filter((c) => c.method !== 'GET')).toHaveLength(0)
  })

  it('sauvegarde lente au clic : aucune navigation avant sa confirmation', async () => {
    const slow = deferred()
    evaluated(undefined, { 'PATCH /me/passages/7/evaluation': () => slow.promise })
    const router = renderAt()
    fireEvent.click(await findButton(/^Adéquat/))
    save()
    await new Promise((r) => setTimeout(r, 50))
    expect(router.state.location.pathname).toBe('/entreprise/entretien/7')
    expect(screen.getByText('Sauvegarde des choix…')).toBeInTheDocument()
    await act(async () => slow.resolve(json(200, { data: evaluation({ outcome: 'retenu', level_fit: 2 }), saved_at: 'x', replayed: false })))
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
  })

  it('refus reçu AVANT le clic, clic sans correction : pas de retour ; correction confirmée : retour', async () => {
    const api = evaluated(undefined, {
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 1 ? json(422, { message: 'Refus.', errors: { strength_ids: ['Étiquette refusée.'] } }) : json(200, { data: applyBody(evaluation({ outcome: 'a_l_etude', level_fit: 2 }), body ?? {}), saved_at: 'x', replayed: false }),
    })
    const router = renderAt()
    fireEvent.click(await findButton('Curieux'))
    await screen.findByText('Étiquette refusée.')
    await settled()

    save()
    expect(await screen.findByText(/Un choix a été refusé : les modifications n’ont pas toutes été enregistrées/)).toBeInTheDocument()
    expect(screen.getByText('Étiquette refusée.')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entreprise/entretien/7')
    expect(screen.queryByText(SAVED)).not.toBeInTheDocument()

    fireEvent.click(button('Projets solides'))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    await waitFor(() => expect(screen.queryByText('Étiquette refusée.')).not.toBeInTheDocument())
    // Recette du 05/12 : le message du haut disparaît aussi dès la correction, sans attendre un nouveau clic.
    await waitFor(() => expect(screen.queryByText(/Un choix a été refusé/)).not.toBeInTheDocument())
    save()
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
  })

  it('refus pendant un premier essai, second clic sans correction : toujours pas de retour', async () => {
    const pending = deferred()
    // Première sauvegarde retenue puis refusée ; les suivantes sont acceptées (une réponse ne se lit qu'une fois).
    evaluated(undefined, {
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 1 ? pending.promise : json(200, { data: applyBody(evaluation({ outcome: 'a_l_etude', level_fit: 2 }), body ?? {}), saved_at: 'x', replayed: false }),
    })
    const router = renderAt()
    fireEvent.click(await findButton('Curieux'))
    save()
    await act(async () => pending.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Étiquette refusée.'] } })))
    expect(await screen.findByText(/Un choix a été refusé/)).toBeInTheDocument()
    await waitFor(() => expect(button('Enregistrer les modifications')).toBeEnabled())
    save()
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.getByText(/Un choix a été refusé/)).toBeInTheDocument()
    expect(screen.getByText('Étiquette refusée.')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entreprise/entretien/7')
    // Correction pendant l'attente (refus reçu PENDANT la finalisation) : le message du haut disparaît aussi.
    fireEvent.click(button('Projets solides'))
    await waitFor(() => expect(screen.queryByText('Étiquette refusée.')).not.toBeInTheDocument())
    await waitFor(() => expect(screen.queryByText(/Un choix a été refusé/)).not.toBeInTheDocument())
  })

  it.each([
    ['passage_closed', json(409, { message: 'Fermé.', code: 'passage_closed' }), 'Les entretiens de cet événement sont fermés : la grille est désormais en lecture seule.'],
    ['passage_cancelled', json(409, { message: 'Annulé.', code: 'passage_cancelled' }), 'Ce passage a été annulé entre-temps.'],
    ['404', json(404, { message: 'Introuvable.' }), 'Ce passage n’est plus accessible : la grille est en lecture seule.'],
  ])('fermeture %s au clic puis relecture en échec : grille bloquée, raison conservée, aucun retour', async (_code, response, reason) => {
    let reads = 0
    const comment = deferred()
    const api = evaluated(undefined, {
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: evaluation({ outcome: 'a_l_etude' }) }) }) : json(503, { message: 'Indisponible.' })
      },
      'PATCH /me/passages/7/evaluation': () => comment.promise,
    })
    const router = renderAt()
    fireEvent.change(await screen.findByLabelText('Commentaire'), { target: { value: 'Dernier mot' } })
    save()
    await act(async () => comment.resolve(response.clone()))
    expect(await screen.findByText(reason)).toBeInTheDocument()
    await waitFor(() => expect(reads).toBe(2))
    expect(await screen.findByText(/n’a pas pu être relu/)).toBeInTheDocument()
    expect(screen.getByText(reason)).toBeInTheDocument()
    expect(screen.queryByText(/Réessayez/)).not.toBeInTheDocument()
    expect(button('Enregistrer les modifications')).toBeDisabled()
    expect(button(/^Adéquat/)).toBeDisabled()
    expect(router.state.location.pathname).toBe('/entreprise/entretien/7')
    expect(api.patches()).toHaveLength(1)
  })

  it('422 au clic, relecture en échec, puis correction et nouvel essai réussi', async () => {
    let reads = 0
    const api = evaluated(undefined, {
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: evaluation({ outcome: 'a_l_etude' }) }) }) : json(503, { message: 'Indisponible.' })
      },
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 1 ? json(422, { message: 'Refus.', errors: { improvement_ids: ['Valeur refusée.'] } }) : json(200, { data: applyBody(evaluation({ outcome: 'a_l_etude' }), body ?? {}), saved_at: 'x', replayed: false }),
    })
    const router = renderAt()
    fireEvent.click(await findButton('CV à améliorer'))
    save()
    expect(await screen.findByText(/Un choix a été refusé/)).toBeInTheDocument()
    await waitFor(() => expect(reads).toBe(2))
    // Les deux messages restent : le refus et l'échec de la relecture.
    expect(await screen.findByText(/n’a pas pu être relu/)).toBeInTheDocument()
    expect(screen.getByText(/Un choix a été refusé/)).toBeInTheDocument()
    expect(pressed(button('CV à améliorer'))).toBe(false)
    expect(router.state.location.pathname).toBe('/entreprise/entretien/7')

    fireEvent.click(button(/^Adéquat/))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    // Le refus de la rubrique n'est pas corrigé : le retour reste refusé tant qu'il est affiché.
    save()
    expect(await screen.findByText(/Un choix a été refusé/)).toBeInTheDocument()
    fireEvent.click(button('CV à améliorer'))
    await waitFor(() => expect(api.patches()).toHaveLength(3))
    await waitFor(() => expect(screen.queryByText('Valeur refusée.')).not.toBeInTheDocument())
    save()
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
  })

  it('incident réseau au clic, puis reprise automatique et nouvel essai', async () => {
    const api = evaluated(undefined, {
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) throw new TypeError('Failed to fetch')
        return json(200, { data: applyBody(evaluation({ outcome: 'a_l_etude', level_fit: 2 }), body ?? {}), saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await findButton(/^Adéquat/))
    save()
    expect(await screen.findByText(/Des choix ne sont pas encore sauvegardés : les modifications n’ont pas toutes été enregistrées/)).toBeInTheDocument()
    await waitFor(() => expect(api.patches()).toHaveLength(2), { timeout: 3000 })
    expect(api.patches()[1].save_id).toBe(api.patches()[0].save_id)
    await screen.findByText(/Enregistré automatiquement/)
    save()
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
  })

  it('départ avec un choix non sauvegardé : confirmation, comme en cours d’entretien', async () => {
    const slow = deferred()
    evaluated(undefined, { 'PATCH /me/passages/7/evaluation': () => slow.promise })
    renderAt()
    fireEvent.click(await findButton(/^Adéquat/))
    fireEvent.click(button('Apprenants'))
    expect(await screen.findByText('Des choix ne sont pas encore sauvegardés.')).toBeInTheDocument()
    fireEvent.click(button('Rester'))
    expect(screen.getByRole('heading', { name: 'Modifier l’évaluation' })).toBeInTheDocument()
  })

  it('après le jour J : lecture seule avec le message explicite, aucune écriture', async () => {
    const api = mockApi({ 'GET /me/passages/7': () => json(200, { data: passage({ status: 'evalue', can_write: false, ended_at: END, evaluation: evaluation({ outcome: 'retenu', level_fit: 3 }) }) }) })
    renderAt()
    expect(await screen.findByRole('heading', { name: 'Évaluation' })).toBeInTheDocument()
    expect(screen.getByText('Les modifications ne sont plus possibles après le jour de l’événement.')).toBeInTheDocument()
    const retenu = button(/^Adéquat/)
    expect(pressed(retenu)).toBe(true)
    expect(retenu).toBeDisabled()
    expect(screen.queryByRole('button', { name: /Terminer l’entretien|Enregistrer les modifications|Autres actions/ })).not.toBeInTheDocument()
    expect(api.patches()).toHaveLength(0)
  })

  it('passage terminé ailleurs (décision 7) : saisie faite pendant la relecture conservée, mode « Modifier »', async () => {
    let reads = 0
    const reread = deferred()
    let current = evaluation({ outcome: 'a_l_etude' })
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: current }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return json(422, { message: 'Refus.', errors: { strength_ids: ['Refusé.'] } })
        current = applyBody(current, body ?? {})
        return json(200, { data: current, saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await findButton('Curieux'))
    await waitFor(() => expect(reads).toBe(2))
    // Saisie APRÈS le départ de la relecture, confirmée avant sa réponse.
    fireEvent.click(button('2 sur 4 : Correcte'))
    fireEvent.change(screen.getByLabelText('Commentaire'), { target: { value: 'Saisie locale' } })
    await waitFor(() => expect(api.patches()).toHaveLength(3))
    // Réponse ancienne : passage « Évalué » ailleurs, niveau et commentaire d'avant, opportunité nouvelle.
    await act(async () =>
      reread.resolve(json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: evaluation({ outcome: 'retenu', opportunity: OPTIONS.opportunities[1], level_communication: 4, comment: 'Ancien' }) }) })),
    )
    expect(await screen.findByRole('heading', { name: 'Modifier l’évaluation' })).toBeInTheDocument()
    expect(pressed(button('2 sur 4 : Correcte'))).toBe(true)
    expect(screen.getByLabelText('Commentaire')).toHaveValue('Saisie locale')
    // Rubriques libres reprises depuis la relecture.
    expect(pressed(button(/^Adéquat/))).toBe(true)
    expect(pressed(opp('Emploi fictif'))).toBe(true)
    await settled()
  })

  // Revue du code T-32, constat 1, scénario A : relecture de récupération de Terminer / Annuler.
  const other = evaluation({ outcome: 'a_l_etude', strengths: [OPTIONS.strengths[0], OPTIONS.strengths[1]], comment: 'Ajouté ailleurs' })

  it('Terminer sans réponse, relecture réussie : la grille montre l’état relu ; un retrait garde l’autre étiquette', async () => {
    let reads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return json(200, { data: reads === 1 ? passage({ evaluation: evaluation({ outcome: 'a_l_etude', strengths: [OPTIONS.strengths[0]] }) }) : passage({ status: 'evalue', ended_at: END, evaluation: other }) })
      },
      'POST /me/passages/7/finish': () => {
        throw new TypeError('Failed to fetch')
      },
      'PATCH /me/passages/7/evaluation': (body) => json(200, { data: applyBody(other, body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await findButton(/Terminer l’entretien/))
    expect(await screen.findByText(/L’état ci-dessous vient d’être relu/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Modifier l’évaluation' })).toBeInTheDocument()
    await waitFor(() => expect(pressed(button('Projets solides'))).toBe(true))
    expect(screen.getByLabelText('Commentaire')).toHaveValue('Ajouté ailleurs')

    fireEvent.click(button('Curieux'))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    expect(api.patches()[0]).toMatchObject({ strength_ids: [12] })
  })

  it('Annuler sans effet sur un passage « Évalué », relecture réussie : la grille montre l’état relu', async () => {
    let reads = 0
    mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: reads === 1 ? evaluation({ outcome: 'a_l_etude', strengths: [OPTIONS.strengths[0]] }) : other }) })
      },
      'POST /me/passages/7/cancel': () => json(503, { message: 'Indisponible.' }),
    })
    renderAt()
    await askCancel()
    fireEvent.click(button('Confirmer l’annulation'))
    expect(await screen.findByText(/L’état ci-dessous vient d’être relu/)).toBeInTheDocument()
    await waitFor(() => expect(pressed(button('Projets solides'))).toBe(true))
    expect(screen.getByLabelText('Commentaire')).toHaveValue('Ajouté ailleurs')
  })

  it('Annuler sans réponse pendant une sauvegarde en vol : la relecture ne remplace pas le choix en vol', async () => {
    let reads = 0
    const flight = deferred()
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: reads === 1 ? evaluation({ outcome: 'a_l_etude' }) : other }) })
      },
      'POST /me/passages/7/cancel': () => json(503, { message: 'Indisponible.' }),
      'PATCH /me/passages/7/evaluation': () => flight.promise,
    })
    renderAt()
    fireEvent.click(await findButton(/^Adéquat/))
    await askCancel()
    fireEvent.click(button('Confirmer l’annulation'))
    expect(await screen.findByText(/L’état ci-dessous vient d’être relu/)).toBeInTheDocument()
    await waitFor(() => expect(pressed(button('Projets solides'))).toBe(true))
    expect(pressed(button(/^Adéquat/))).toBe(true)
    await act(async () => flight.resolve(json(200, { data: { ...other, outcome: 'retenu' }, saved_at: 'x', replayed: false })))
    expect(pressed(button(/^Adéquat/))).toBe(true)
    expect(api.patches()).toHaveLength(1)
  })

  it('« Enregistrer » réussi, relecture en échec, réouverture : les valeurs confirmées (scénario B)', async () => {
    let reads = 0
    let current = evaluation({ outcome: 'a_l_etude' })
    mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: current }) }) : json(503, { message: 'Indisponible.' })
      },
      'PATCH /me/passages/7/evaluation': (body) => {
        current = applyBody(current, body ?? {})
        return json(200, { data: current, saved_at: 'x', replayed: false })
      },
    })
    const router = renderAt()
    fireEvent.click(await findButton(/^Adéquat/))
    await screen.findByText(/Enregistré automatiquement/)
    save()
    expect(await screen.findByText(SAVED)).toBeInTheDocument()
    await reopen(router)
    await waitFor(() => expect(pressed(button(/^Adéquat/))).toBe(true), { timeout: 3000 })
    expect(pressed(button(/^À l’étude/))).toBe(false)
  })

  it('ouverture sur une copie en cache ancienne : la lecture fraîche réussie est reprise par la grille', async () => {
    let current = evaluation({ outcome: 'a_l_etude' })
    mockApi({ 'GET /me/passages/7': () => json(200, { data: passage({ status: 'evalue', ended_at: END, evaluation: current }) }) })
    const router = renderAt()
    await waitFor(() => expect(pressed(button(/^À l’étude/))).toBe(true))
    await act(async () => router.navigate('/entreprise/apprenants'))
    // Une autre session modifie l'évaluation ; le cache garde l'ancienne.
    current = evaluation({ outcome: 'retenu', comment: 'Autre session' })
    await reopen(router)
    await waitFor(() => expect(pressed(button(/^Adéquat/))).toBe(true), { timeout: 3000 })
    expect(screen.getByLabelText('Commentaire')).toHaveValue('Autre session')
  })

  it('fermeture pendant Terminer, relecture en échec : la raison reste, Terminer n’est pas envoyé', async () => {
    let reads = 0
    const comment = deferred()
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage() }) : json(503, { message: 'Indisponible.' })
      },
      'PATCH /me/passages/7/evaluation': () => comment.promise,
    })
    renderAt()
    fireEvent.change(await screen.findByLabelText('Commentaire'), { target: { value: 'Fin' } })
    fireEvent.click(button(/Terminer l’entretien/))
    await act(async () => comment.resolve(json(409, { message: 'Annulé.', code: 'passage_cancelled' })))
    expect(await screen.findByText('Ce passage a été annulé entre-temps.')).toBeInTheDocument()
    await waitFor(() => expect(reads).toBe(2))
    expect(await screen.findByText(/n’a pas pu être relu/)).toBeInTheDocument()
    expect(screen.getByText('Ce passage a été annulé entre-temps.')).toBeInTheDocument()
    expect(screen.queryByText(/Réessayez/)).not.toBeInTheDocument()
    expect(api.posts('/me/passages/7/finish')).toHaveLength(0)
  })
})

describe('Téléphone', () => {
  it('bascule « CV | Évaluation »', async () => {
    mockApi()
    renderAt()
    const cvTab = await findButton('CV')
    fireEvent.click(cvTab)
    expect(pressed(cvTab)).toBe(true)
    expect(screen.getByRole('button', { name: 'Évaluation' })).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('Libellés fixes', () => {
  it('concordent avec le cahier des charges et le serveur (Evaluation::OUTCOMES / CRITERIA)', async () => {
    const { OUTCOMES, CRITERIA } = await import('./evaluationApi')
    expect(OUTCOMES.map((o) => [o.value, o.label])).toEqual([['retenu', 'Adéquat'], ['a_l_etude', 'À l’étude'], ['non_retenu', 'Non adéquat']])
    expect(CRITERIA.map((c) => [c.field, c.label, c.levels])).toEqual([
      ['level_technical', 'Compétences techniques', ['Insuffisantes pour nos besoins', 'Bases à consolider', 'Opérationnel avec accompagnement', 'Autonome']],
      ['level_communication', 'Communication', ['Difficile à suivre', 'Correcte', 'Claire et structurée', 'Très convaincante']],
      ['level_motivation', 'Motivation pour l’entreprise', ['Faible', 'Moyenne', 'Réelle', 'Très forte, s’est renseigné sur l’entreprise']],
      ['level_fit', 'Adéquation au poste', ['Faible', 'Partielle', 'Bonne', 'Excellente']],
    ])
  })
})

describe('Opportunité à choix unique (T-65)', () => {
  const T = { timeout: 3000 }
  /** Passage ouvert sur `e` ; le faux serveur applique ensuite chaque sauvegarde à cet état. */
  const startedWith = (e: Evaluation): Record<string, Handler> => {
    let state = e
    return {
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: e }) }),
      'PATCH /me/passages/7/evaluation': (body) => {
        state = applyBody(state, body ?? {})
        return json(200, { data: state, saved_at: 'x', replayed: false })
      },
    }
  }

  it('un seul choix, remplacé puis retiré par un nouvel appui', async () => {
    const api = mockApi(startedWith(evaluation({ outcome: 'retenu' })))
    renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: 'Stage fictif' }))
    fireEvent.click(opp('Emploi fictif'))
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ opportunity_id: 2 }))
    expect(pressed(opp('Stage fictif'))).toBe(false)
    expect(pressed(opp('Emploi fictif'))).toBe(true)
    fireEvent.click(opp('Emploi fictif'))
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ opportunity_id: null }))
    expect(pressed(opp('Emploi fictif'))).toBe(false)
  })

  it('« Autre » : texte après une pause, effacé en quittant « Autre »', async () => {
    const api = mockApi(startedWith(evaluation({ outcome: 'retenu' })))
    renderAt()
    expect(screen.queryByLabelText('Précisez (facultatif)')).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole('radio', { name: 'Autre fictive' }))
    fireEvent.change(await screen.findByLabelText('Précisez (facultatif)'), { target: { value: 'Mission fictive' } })
    expect(screen.getByText('15 / 150')).toBeInTheDocument()
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ opportunity_other: 'Mission fictive' }), T)
    expect(screen.getByLabelText('Précisez (facultatif)')).toHaveValue('Mission fictive')

    fireEvent.click(opp('Stage fictif'))
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ opportunity_id: 1, opportunity_other: '' }))
    expect(screen.queryByLabelText('Précisez (facultatif)')).not.toBeInTheDocument()
    fireEvent.click(opp('Autre fictive'))
    expect(await screen.findByLabelText('Précisez (facultatif)')).toHaveValue('')
  })

  it('texte « Autre » déjà enregistré, « Emploi » puis retour à « Autre » pendant une sauvegarde : l’effacement part', async () => {
    const slow = deferred()
    const api = mockApi({
      ...startedWith(evaluation({ outcome: 'retenu', opportunity: other(3, 'Autre fictive'), opportunity_other: 'Texte enregistré' })),
      'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? slow.promise : json(200, { data: applyBody(evaluation({ outcome: 'retenu' }), body ?? {}), saved_at: 'x', replayed: false })),
    })
    renderAt()
    expect(await screen.findByLabelText('Précisez (facultatif)')).toHaveValue('Texte enregistré')
    fireEvent.click(button('3 sur 4 : Opérationnel avec accompagnement'))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(opp('Emploi fictif'))
    fireEvent.click(opp('Autre fictive'))
    await act(async () => slow.resolve(json(200, { data: evaluation({ outcome: 'retenu', opportunity: other(3, 'Autre fictive'), opportunity_other: 'Texte enregistré', level_technical: 3 }), saved_at: 'x', replayed: false })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    expect(api.patches()[1]).toMatchObject({ opportunity_id: 3, opportunity_other: '' })
    expect(screen.getByLabelText('Précisez (facultatif)')).toHaveValue('')
  })

  it('règle simple : refus de l’opportunité, abandon annoncé AVANT la relecture, groupe désactivé, état relu rétabli', async () => {
    const reread = deferred()
    let reads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: evaluation({ outcome: 'retenu' }) }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': (_b, n) => (n === 1 ? json(422, { message: 'Refus.', errors: { opportunity_id: ['L’opportunité choisie n’est plus proposée : actualisez la liste.'] } }) : json(200, { data: evaluation(), saved_at: 'x', replayed: false })),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: 'Autre fictive' }))
    fireEvent.change(await screen.findByLabelText('Précisez (facultatif)'), { target: { value: 'Tapé pendant l’envoi' } })
    expect(await screen.findByText('Les modifications de la décision, de l’opportunité et de son texte n’ont pas été enregistrées.')).toBeInTheDocument()
    expect(opp('Stage fictif')).toBeDisabled()
    expect(button(/^Adéquat/)).toBeDisabled()
    expect(screen.queryByLabelText('Précisez (facultatif)')).not.toBeInTheDocument()
    // Aucune autre requête du groupe avant la relecture, même après la pause de frappe.
    await new Promise((r) => setTimeout(r, 1200))
    expect(api.patches()).toHaveLength(1)

    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: evaluation({ outcome: 'retenu', opportunity: ref(1, 'Stage fictif') }) }) })))
    expect(await screen.findByText(/ont été rétablies : vérifiez-les/)).toBeInTheDocument()
    expect(pressed(opp('Stage fictif'))).toBe(true)
    expect(opp('Emploi fictif')).not.toBeDisabled()
    expect(api.patches()).toHaveLength(1)
  })

  it('règle simple : texte tapé AVANT le refus (minuterie en cours) → la frappe est abandonnée, aucun envoi du texte', async () => {
    const lot = deferred()
    let reads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return json(200, { data: passage({ evaluation: evaluation({ outcome: 'retenu' }) }) })
      },
      'PATCH /me/passages/7/evaluation': (_b, n) => (n === 1 ? lot.promise : json(200, { data: evaluation(), saved_at: 'x', replayed: false })),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: 'Autre fictive' }))
    fireEvent.change(await screen.findByLabelText('Précisez (facultatif)'), { target: { value: 'Tapé sous le choix refusé' } })
    await act(async () => lot.resolve(json(422, { message: 'Refus.', errors: { opportunity_id: ['Refusée.'] } })))
    await screen.findByText(/ont été rétablies|n’ont pas été enregistrées/)
    await new Promise((r) => setTimeout(r, 1300))
    expect(api.patches()).toHaveLength(1)
    expect(reads).toBeGreaterThan(1)
  })

  it('règle simple, relecture en échec : message gardé avec « Réessayer », puis rétablissement', async () => {
    let reads = 0
    mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        if (reads === 1) return json(200, { data: passage({ evaluation: evaluation({ outcome: 'retenu' }) }) })
        return reads === 2 ? json(503, { message: 'Indisponible.' }) : json(200, { data: passage({ evaluation: evaluation({ outcome: 'a_l_etude' }) }) })
      },
      'PATCH /me/passages/7/evaluation': () => json(422, { message: 'Refus.', errors: { opportunity_id: ['Refusée.'] } }),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: 'Stage fictif' }))
    const retry = await findButton('Réessayer')
    expect(screen.getByText('Les modifications de la décision, de l’opportunité et de son texte n’ont pas été enregistrées.')).toBeInTheDocument()
    expect(opp('Stage fictif')).toBeDisabled()
    fireEvent.click(retry)
    expect(await screen.findByText(/ont été rétablies : vérifiez-les/)).toBeInTheDocument()
    expect(pressed(button(/^À l’étude/))).toBe(true)
  })

  it('refus qui ne désigne qu’une étiquette : l’opportunité du même lot repart, sans règle simple', async () => {
    const slow = deferred()
    const api = mockApi({
      ...startedWith(evaluation({ outcome: 'retenu' })),
      'PATCH /me/passages/7/evaluation': (body, n) =>
        n === 1 ? slow.promise : n === 2 ? json(422, { message: 'Refus.', errors: { strength_ids: ['Étiquette refusée.'] } }) : json(200, { data: applyBody(evaluation({ outcome: 'retenu' }), body ?? {}), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await findButton('3 sur 4 : Opérationnel avec accompagnement'))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(opp('Stage fictif'))
    fireEvent.click(button('Curieux'))
    await act(async () => slow.resolve(json(200, { data: evaluation({ outcome: 'retenu', level_technical: 3 }), saved_at: 'x', replayed: false })))
    await screen.findByText('Étiquette refusée.')
    await waitFor(() => expect(api.patches()).toHaveLength(3))
    expect(api.patches()[2]).toMatchObject({ opportunity_id: 1 })
    expect(screen.queryByText(/n’ont pas été enregistrées/)).not.toBeInTheDocument()
  })

  it('refus d’une étiquette après un passage à « Non adéquat » pendant l’envoi : l’ancien « Stage » ne repart pas', async () => {
    const lot = deferred()
    const api = mockApi({
      ...startedWith(evaluation({ outcome: 'retenu' })),
      'PATCH /me/passages/7/evaluation': (body, n) => (n === 1 ? lot.promise : json(200, { data: applyBody(evaluation({ outcome: 'retenu' }), body ?? {}), saved_at: 'x', replayed: false })),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: 'Stage fictif' }))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(button(/^Non adéquat/))
    await act(async () => lot.resolve(json(422, { message: 'Refus.', errors: { level_fit: ['Refusé.'] } })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    expect(api.patches()[1].outcome).toBe('non_retenu')
    expect(api.patches()[1].opportunity_id ?? null).toBeNull()
  })

  it('« Terminer » cliqué pendant la relecture d’une resynchronisation : rien n’est envoyé, à refaire après vérification', async () => {
    const reread = deferred()
    let reads = 0
    const api = mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        return reads === 1 ? json(200, { data: passage({ evaluation: evaluation({ outcome: 'retenu' }) }) }) : reread.promise
      },
      'PATCH /me/passages/7/evaluation': () => json(422, { message: 'Refus.', errors: { opportunity_id: ['Refusée.'] } }),
      'POST /me/passages/7/finish': () => json(200, { data: passage({ status: 'evalue', ended_at: '2026-12-15T11:00:00+00:00' }) }),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: 'Stage fictif' }))
    await screen.findByText(/n’ont pas été enregistrées/)
    fireEvent.click(button(/Terminer l’entretien/))
    await new Promise((r) => setTimeout(r, 50))
    expect(api.posts('/me/passages/7/finish')).toHaveLength(0)
    // La finalisation ATTEND l'issue de la relecture : aucun message d'échec avant elle.
    expect(screen.queryByText(/Un choix a été refusé/)).not.toBeInTheDocument()
    await act(async () => reread.resolve(json(200, { data: passage({ evaluation: evaluation({ outcome: 'retenu' }) }) })))
    await screen.findByText(/ont été rétablies/)
    expect(await screen.findByText(/Un choix a été refusé/)).toBeInTheDocument()
    expect(api.posts('/me/passages/7/finish')).toHaveLength(0)
    fireEvent.click(button(/Terminer l’entretien/))
    await waitFor(() => expect(api.posts('/me/passages/7/finish')).toHaveLength(1))
  })

  // Revue du code T-65 (constats 1, 2, 4 et 6).
  const LEVEL = '3 sur 4 : Opérationnel avec accompagnement'

  it('« Non adéquat » puis retour à « Adéquat » pendant une sauvegarde : l’effacement de l’opportunité part et reste', async () => {
    const slow = deferred()
    let state = evaluation({ outcome: 'retenu', opportunity: ref(1, 'Stage fictif') })
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: state }) }),
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return slow.promise
        state = applyBody(state, body ?? {})
        return json(200, { data: state, saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    expect(pressed(await screen.findByRole('radio', { name: 'Stage fictif' }))).toBe(true)
    fireEvent.click(button(LEVEL))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(button(/^Non adéquat/))
    fireEvent.click(button(/^Adéquat/))
    expect(pressed(opp('Stage fictif'))).toBe(false)
    state = applyBody(state, { level_technical: 3 })
    await act(async () => slow.resolve(json(200, { data: state, saved_at: 'x', replayed: false })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    expect(api.patches()[1]).toMatchObject({ outcome: 'retenu', opportunity_id: null })
    await waitFor(() => expect(state.opportunity).toBeNull())
    expect(pressed(opp('Stage fictif'))).toBe(false)
  })

  it('interrupteur coupé puis rallumé pendant une sauvegarde, sans dernier recruteur : l’effacement du recruteur part (même règle)', async () => {
    const slow = deferred()
    let state = evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] })
    const api = mockApi({
      'GET /me/evaluation-options': () => json(200, { data: { ...OPTIONS, last_recruiter_id: null } }),
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: state }) }),
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return slow.promise
        state = applyBody(state, body ?? {})
        return json(200, { data: state, saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    expect(await screen.findByRole('radio', { name: /Recruteur Fictif/ })).toBeChecked()
    fireEvent.click(button(LEVEL))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    const toggle = screen.getByRole('switch', { name: 'Je souhaite revoir cet apprenant' })
    fireEvent.click(toggle)
    fireEvent.click(toggle)
    state = applyBody(state, { level_technical: 3 })
    await act(async () => slow.resolve(json(200, { data: state, saved_at: 'x', replayed: false })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    expect(api.patches()[1]).toMatchObject({ followup_requested: true, recruiter_id: null })
    await waitFor(() => expect(state.recruiter).toBeNull())
    expect(screen.getByRole('radio', { name: /Recruteur Fictif/ })).not.toBeChecked()
  })

  it('relecture après un refus qui rétablit un « Autre » désactivé, absent des options : le texte enregistré reste affiché', async () => {
    const old = { id: 9, label: 'Autre ancienne', is_other: true, active: false }
    let reads = 0
    mockApi({
      'GET /me/passages/7': () => {
        reads += 1
        const e = reads === 1 ? evaluation({ outcome: 'retenu' }) : evaluation({ outcome: 'retenu', opportunity: old, opportunity_other: 'Texte historique' })
        return json(200, { data: passage({ evaluation: e }) })
      },
      'PATCH /me/passages/7/evaluation': () => json(422, { message: 'Refus.', errors: { opportunity_id: ['Refusée.'] } }),
    })
    renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: 'Stage fictif' }))
    expect(await screen.findByText(/ont été rétablies : vérifiez-les/)).toBeInTheDocument()
    expect(pressed(opp(/Autre ancienne/))).toBe(true)
    expect(screen.getByLabelText('Précisez (facultatif)')).toHaveValue('Texte historique')
  })

  it('options indisponibles, sauvegarde qui renvoie l’« Autre » d’une autre session : le texte reçu est affiché', async () => {
    mockApi({
      'GET /me/evaluation-options': () => json(503, { message: 'Indisponible.' }),
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: evaluation({ outcome: 'retenu' }) }) }),
      'PATCH /me/passages/7/evaluation': () =>
        json(200, { data: evaluation({ outcome: 'retenu', level_technical: 3, opportunity: other(3, 'Autre fictive'), opportunity_other: 'Texte autre session' }), saved_at: 'x', replayed: false }),
    })
    renderAt()
    fireEvent.click(await findButton(LEVEL))
    expect(await screen.findByLabelText('Précisez (facultatif)')).toHaveValue('Texte autre session')
  })

  it('flèches : l’option atteinte est choisie et reçoit le focus ; de la dernière on revient à la première', async () => {
    const api = mockApi(startedWith(evaluation({ outcome: 'retenu', opportunity: ref(1, 'Stage fictif') })))
    renderAt()
    const stage = await screen.findByRole('radio', { name: 'Stage fictif' })
    stage.focus()
    fireEvent.keyDown(stage, { key: 'ArrowRight' })
    expect(opp('Emploi fictif')).toHaveFocus()
    expect(pressed(opp('Emploi fictif'))).toBe(true)
    expect(pressed(opp('Stage fictif'))).toBe(false)
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ opportunity_id: 2 }))
    fireEvent.keyDown(opp('Emploi fictif'), { key: 'ArrowRight' })
    expect(pressed(opp('Autre fictive'))).toBe(true)
    fireEvent.keyDown(opp('Autre fictive'), { key: 'ArrowRight' })
    expect(opp('Stage fictif')).toHaveFocus()
    expect(pressed(opp('Stage fictif'))).toBe(true)
    await waitFor(() => expect(api.patches().at(-1)).toMatchObject({ opportunity_id: 1, opportunity_other: '' }))
    fireEvent.keyDown(opp('Stage fictif'), { key: 'ArrowLeft' })
    expect(opp('Autre fictive')).toHaveFocus()
    expect(pressed(opp('Autre fictive'))).toBe(true)
  })

  it('vrai lot Stage + étiquette refusée, « Non adéquat » pendant l’envoi : Stage ne repart pas, « Non adéquat » relu', async () => {
    const first = deferred()
    const lot = deferred()
    let state = evaluation({ outcome: 'retenu' })
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: state }) }),
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return first.promise
        if (n === 2) return lot.promise
        state = applyBody(state, body ?? {})
        return json(200, { data: state, saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await findButton(LEVEL))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(opp('Stage fictif'))
    fireEvent.click(button('Curieux'))
    state = applyBody(state, { level_technical: 3 })
    await act(async () => first.resolve(json(200, { data: state, saved_at: 'x', replayed: false })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    expect(api.patches()[1]).toMatchObject({ opportunity_id: 1, strength_ids: [11] })
    fireEvent.click(button(/^Non adéquat/))
    await act(async () => lot.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Étiquette refusée.'] } })))
    await screen.findByText('Étiquette refusée.')
    await waitFor(() => expect(api.patches()).toHaveLength(3))
    expect(api.patches()[2]).toMatchObject({ outcome: 'non_retenu' })
    expect(api.patches().slice(2).some((p) => p.opportunity_id === 1)).toBe(false)
    await waitFor(() => expect(state.outcome).toBe('non_retenu'))
    expect(state.opportunity).toBeNull()
    expect(pressed(button(/^Non adéquat/))).toBe(true)
    expect(screen.queryByRole('radio', { name: 'Stage fictif' })).not.toBeInTheDocument()
  })

  it('« Enregistrer les modifications » avec le texte « Autre » déjà en file au refus du groupe : rien ne part, pas de retour', async () => {
    const lot = deferred()
    let state = evaluation({ outcome: 'retenu' })
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ status: 'evalue', ended_at: '2026-12-15T11:00:00+00:00', evaluation: state }) }),
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return lot.promise
        state = applyBody(state, body ?? {})
        return json(200, { data: state, saved_at: 'x', replayed: false })
      },
    })
    const router = renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: 'Autre fictive' }))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.change(await screen.findByLabelText('Précisez (facultatif)'), { target: { value: 'Déjà en file' } })
    // Pause de frappe écoulée : le texte attend dans la file, derrière le choix en vol.
    await new Promise((r) => setTimeout(r, 1200))
    fireEvent.click(button('Enregistrer les modifications'))
    await act(async () => lot.resolve(json(422, { message: 'Refus.', errors: { opportunity_id: ['Refusée.'] } })))
    expect(await screen.findByText(/ont été rétablies/)).toBeInTheDocument()
    expect(await screen.findByText(/Un choix a été refusé/)).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 50))
    expect(api.patches()).toHaveLength(1)
    expect(router.state.location.pathname).toBe('/entreprise/entretien/7')
    expect(screen.queryByText('Évaluation de Prénom5 Nom5 enregistrée.')).not.toBeInTheDocument()
  })

  // Contre-revue 1 du code T-65 (constats 1 à 3).
  it('effacement de l’opportunité DÉJÀ parti, retour à « Adéquat » : il n’est pas répété (un choix d’une autre session reste)', async () => {
    const first = deferred()
    let state = evaluation({ outcome: 'retenu', opportunity: ref(1, 'Stage fictif') })
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: state }) }),
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return first.promise
        state = applyBody(state, body ?? {})
        return json(200, { data: state, saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    expect(pressed(await screen.findByRole('radio', { name: 'Stage fictif' }))).toBe(true)
    fireEvent.click(button(/^Non adéquat/))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    expect(api.patches()[0]).toMatchObject({ outcome: 'non_retenu', opportunity_id: null })
    fireEvent.click(button(/^Adéquat/))
    // Le premier lot est appliqué, puis une autre session enregistre « Adéquat / Emploi ».
    const afterFirst = applyBody(state, api.patches()[0])
    state = applyBody(afterFirst, { outcome: 'retenu', opportunity_id: 2 })
    await act(async () => first.resolve(json(200, { data: afterFirst, saved_at: 'x', replayed: false })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    expect(api.patches()[1]).toMatchObject({ outcome: 'retenu' })
    expect('opportunity_id' in api.patches()[1]).toBe(false)
    expect(state.opportunity?.id).toBe(2)
    await waitFor(() => expect(pressed(opp('Emploi fictif'))).toBe(true))
  })

  it('effacement du recruteur DÉJÀ parti, réactivation sans dernier recruteur : il n’est pas répété', async () => {
    const first = deferred()
    let state = evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] })
    const api = mockApi({
      'GET /me/evaluation-options': () => json(200, { data: { ...OPTIONS, last_recruiter_id: null } }),
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: state }) }),
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return first.promise
        state = applyBody(state, body ?? {})
        return json(200, { data: state, saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    expect(await screen.findByRole('radio', { name: /Recruteur Fictif/ })).toBeChecked()
    const toggle = screen.getByRole('switch', { name: 'Je souhaite revoir cet apprenant' })
    fireEvent.click(toggle)
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    expect(api.patches()[0]).toMatchObject({ followup_requested: false, recruiter_id: null })
    fireEvent.click(toggle)
    const afterFirst = applyBody(state, api.patches()[0])
    // Une autre session réactive avec « Recruteur Fictif » entre les deux envois.
    state = applyBody(afterFirst, { followup_requested: true, recruiter_id: 31 })
    await act(async () => first.resolve(json(200, { data: afterFirst, saved_at: 'x', replayed: false })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    expect(api.patches()[1]).toMatchObject({ followup_requested: true })
    expect('recruiter_id' in api.patches()[1]).toBe(false)
    expect(state.recruiter?.id).toBe(31)
  })

  // Contre-revue 2 du code T-65 : faux serveur du recruteur, où le choix confirmé devient le dernier recruteur.
  const B = { id: 32, name: 'Second Fictif', email: 'second@example.test', phone: '0622222222', job_title: null }
  const C = { id: 33, name: 'Troisième Fictif', email: 'troisieme@example.test', phone: '0633333333', job_title: null }
  function recruiterServer(start: Evaluation, holdFirst?: ReturnType<typeof deferred>) {
    const crew = [OPTIONS.recruiters[0], B, C]
    const srv = { state: start, last: 31 as number | null, held: null as Evaluation | null }
    const api = mockApi({
      'GET /me/evaluation-options': () => json(200, { data: { ...OPTIONS, recruiters: crew, last_recruiter_id: srv.last } }),
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: srv.state }) }),
      'PATCH /me/passages/7/evaluation': (body, n) => {
        const b = body ?? {}
        srv.state = applyBody(srv.state, b)
        if ('recruiter_id' in b) srv.state = { ...srv.state, recruiter: crew.find((r) => r.id === b.recruiter_id) ?? null }
        if (b.recruiter_id != null) srv.last = b.recruiter_id as number
        if (n === 1 && holdFirst) {
          srv.held = srv.state
          return holdFirst.promise
        }
        return json(200, { data: srv.state, saved_at: 'x', replayed: false })
      },
    })
    return { api, srv }
  }
  const cachedLast = () => lastClient.getQueryData<EvaluationOptions>(['evaluation-options'])?.last_recruiter_id
  const followupSwitch = () => screen.getByRole('switch', { name: 'Je souhaite revoir cet apprenant' })

  it('recruteur B choisi et confirmé, interrupteur coupé puis rallumé : options relues, B est reproposé', async () => {
    const { api, srv } = recruiterServer(evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] }))
    renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: /Second Fictif/ }))
    await waitFor(() => expect(srv.state.recruiter?.id).toBe(32))
    await waitFor(() => expect(cachedLast()).toBe(32))
    fireEvent.click(followupSwitch())
    await waitFor(() => expect(srv.state.followup_requested).toBe(false))
    await new Promise((r) => setTimeout(r, 50))
    const before = api.patches().length
    fireEvent.click(followupSwitch())
    await waitFor(() => expect(srv.state.followup_requested && srv.state.recruiter?.id === 32).toBe(true))
    expect(api.patches().slice(before).some((p) => p.recruiter_id === 31)).toBe(false)
    expect(screen.getByRole('radio', { name: /Second Fictif/ })).toBeChecked()
  })

  it('réponse tardive du choix B, préférence C relue entre-temps : elle reste C et la réactivation propose C', async () => {
    const held = deferred()
    const { api, srv } = recruiterServer(evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] }), held)
    renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: /Second Fictif/ }))
    await waitFor(() => expect(srv.held?.recruiter?.id).toBe(32))
    // Une autre session choisit C sur un autre passage ; la grille relit les options avant la réponse de B.
    srv.last = 33
    await act(async () => lastClient.invalidateQueries({ queryKey: ['evaluation-options'] }))
    await waitFor(() => expect(cachedLast()).toBe(33))
    await act(async () => held.resolve(json(200, { data: srv.held, saved_at: 'x', replayed: false })))
    await new Promise((r) => setTimeout(r, 100))
    expect(cachedLast()).toBe(33)
    fireEvent.click(followupSwitch())
    await waitFor(() => expect(srv.state.followup_requested).toBe(false))
    await new Promise((r) => setTimeout(r, 50))
    const before = api.patches().length
    fireEvent.click(followupSwitch())
    await waitFor(() => expect(srv.state.followup_requested && srv.state.recruiter?.id === 33).toBe(true))
    expect(api.patches().slice(before).some((p) => p.recruiter_id === 32)).toBe(false)
  })

  // T-49, E-16 : relecture des options retenue, l'ancien dernier recruteur (31) est encore en mémoire.
  it('interrupteur coupé puis rallumé PENDANT la relecture des options : le recruteur qui vient d’être choisi est reproposé', async () => {
    const { api, srv } = recruiterServer(evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] }))
    renderAt()
    await screen.findByRole('radio', { name: /Second Fictif/ })
    const base = globalThis.fetch
    const late: (() => void)[] = []
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith('/me/evaluation-options') ? new Promise<Response>((r) => late.push(() => r(base(input, init) as never))) : base(input, init),
    )
    fireEvent.click(screen.getByRole('radio', { name: /Second Fictif/ }))
    await waitFor(() => expect(late).toHaveLength(1))
    expect(cachedLast()).toBe(31)
    fireEvent.click(followupSwitch())
    await waitFor(() => expect(srv.state.followup_requested).toBe(false))
    fireEvent.click(followupSwitch())
    expect(screen.getByRole('radio', { name: /Second Fictif/ })).toBeChecked()
    await waitFor(() => expect(srv.state.recruiter?.id).toBe(32))
    expect(api.patches().some((p) => p.recruiter_id === 31)).toBe(false)
    await act(async () => late.forEach((send) => send()))
    await waitFor(() => expect(cachedLast()).toBe(32))
  })

  it('interrupteur rallumé avant même la confirmation du choix : l’ancien recruteur n’est jamais reproposé', async () => {
    const held = deferred()
    const { api, srv } = recruiterServer(evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] }), held)
    renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: /Second Fictif/ }))
    await waitFor(() => expect(srv.held?.recruiter?.id).toBe(32))
    fireEvent.click(followupSwitch())
    fireEvent.click(followupSwitch())
    expect(screen.getByRole('radio', { name: /Second Fictif/ })).toBeChecked()
    await act(async () => held.resolve(json(200, { data: srv.held, saved_at: 'x', replayed: false })))
    await waitFor(() => expect(cachedLast()).toBe(32))
    expect(api.patches().some((p) => p.recruiter_id === 31)).toBe(false)
    expect(screen.getByRole('radio', { name: /Second Fictif/ })).toBeChecked()
  })

  it('toute première lecture des options lente, B choisi et confirmé avant elle : l’ancienne réponse C ne compte plus (contre-revue T-49, constat 1)', async () => {
    const { api, srv } = recruiterServer(evaluation({ followup_requested: true, recruiter: B }))
    const base = globalThis.fetch
    let late: (r: Response) => void = () => undefined
    let reads = 0
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).endsWith('/me/evaluation-options') || (reads += 1) > 1) return base(input, init)
      return new Promise<Response>((r) => (late = r))
    })
    renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: 'Recruteur non précisé' }))
    await waitFor(() => expect(srv.state.recruiter).toBeNull())
    fireEvent.click(screen.getByRole('radio', { name: /Second Fictif/ }))
    await waitFor(() => expect(srv.state.recruiter?.id).toBe(32))
    await waitFor(() => expect(reads).toBe(2))
    // Réponse partie avant le choix de B : elle donne encore C.
    await act(async () => {
      late(json(200, { data: { ...OPTIONS, recruiters: [OPTIONS.recruiters[0], B, C], last_recruiter_id: 33 } }))
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(cachedLast()).toBe(32)
    fireEvent.click(followupSwitch())
    await waitFor(() => expect(srv.state.followup_requested).toBe(false))
    const before = api.patches().length
    fireEvent.click(followupSwitch())
    expect(screen.getByRole('radio', { name: /Second Fictif/ })).toBeChecked()
    await waitFor(() => expect(srv.state.recruiter?.id).toBe(32))
    expect(api.patches().slice(before).some((p) => p.recruiter_id === 33)).toBe(false)
  })

  it('relecture des options en cours sans choix fait ici : aucun recruteur présélectionné', async () => {
    const { srv } = recruiterServer(evaluation())
    renderAt()
    await screen.findByRole('switch', { name: 'Je souhaite revoir cet apprenant' })
    await waitFor(() => expect(cachedLast()).toBe(31))
    const base = globalThis.fetch
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => (String(input).endsWith('/me/evaluation-options') ? new Promise<Response>(() => undefined) : base(input, init)))
    act(() => void lastClient.invalidateQueries({ queryKey: ['evaluation-options'] }))
    await waitFor(() => expect(lastClient.isFetching({ queryKey: ['evaluation-options'] })).toBe(1))
    fireEvent.click(followupSwitch())
    expect(screen.getByRole('radio', { name: 'Recruteur non précisé' })).toBeChecked()
    await waitFor(() => expect(srv.state.followup_requested).toBe(true))
    expect(srv.state.recruiter).toBeNull()
  })

  it('relecture des options en échec après le choix : le recruteur qui vient d’être choisi reste proposé', async () => {
    const { api, srv } = recruiterServer(evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] }))
    renderAt()
    await screen.findByRole('radio', { name: /Second Fictif/ })
    const base = globalThis.fetch
    let failures = 0
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).endsWith('/me/evaluation-options')) return base(input, init)
      failures += 1
      return Promise.resolve(json(503, { message: 'x' }))
    })
    fireEvent.click(screen.getByRole('radio', { name: /Second Fictif/ }))
    await waitFor(() => expect(failures).toBeGreaterThan(0))
    await waitFor(() => expect(lastClient.isFetching({ queryKey: ['evaluation-options'] })).toBe(0))
    expect(cachedLast()).toBe(31)
    fireEvent.click(followupSwitch())
    await waitFor(() => expect(srv.state.followup_requested).toBe(false))
    fireEvent.click(followupSwitch())
    expect(screen.getByRole('radio', { name: /Second Fictif/ })).toBeChecked()
    await waitFor(() => expect(srv.state.recruiter?.id).toBe(32))
    expect(api.patches().some((p) => p.recruiter_id === 31)).toBe(false)
  })

  it('choix B enregistré, relecture en échec, puis « Recharger les choix » rapporte C choisi ailleurs : C est proposé (revue T-49, constat 1)', async () => {
    const { api, srv } = recruiterServer(evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] }))
    renderAt()
    await screen.findByRole('radio', { name: /Second Fictif/ })
    const base = globalThis.fetch
    let broken = true
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      broken && String(input).endsWith('/me/evaluation-options') ? Promise.resolve(json(503, { message: 'x' })) : base(input, init),
    )
    fireEvent.click(screen.getByRole('radio', { name: /Second Fictif/ }))
    const reload = await screen.findByRole('button', { name: 'Recharger les choix' })
    expect(srv.state.recruiter?.id).toBe(32)
    // Un autre recruteur choisit C sur un autre passage, puis la relecture demandée réussit.
    srv.last = 33
    broken = false
    fireEvent.click(reload)
    await waitFor(() => expect(cachedLast()).toBe(33))
    fireEvent.click(followupSwitch())
    await waitFor(() => expect(srv.state.followup_requested).toBe(false))
    const before = api.patches().length
    fireEvent.click(followupSwitch())
    expect(screen.getByRole('radio', { name: /Troisième Fictif/ })).toBeChecked()
    await waitFor(() => expect(srv.state.recruiter?.id).toBe(33))
    expect(api.patches().slice(before).some((p) => p.recruiter_id === 32)).toBe(false)
  })

  it('options connues comme dépassées (relecture en échec, sans choix fait ici) : aucun recruteur présélectionné', async () => {
    const { srv } = recruiterServer(evaluation())
    renderAt()
    await screen.findByRole('switch', { name: 'Je souhaite revoir cet apprenant' })
    await waitFor(() => expect(cachedLast()).toBe(31))
    const base = globalThis.fetch
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => (String(input).endsWith('/me/evaluation-options') ? Promise.resolve(json(503, { message: 'x' })) : base(input, init)))
    await act(async () => lastClient.invalidateQueries({ queryKey: ['evaluation-options'] }))
    fireEvent.click(followupSwitch())
    expect(screen.getByRole('radio', { name: 'Recruteur non précisé' })).toBeChecked()
    await waitFor(() => expect(srv.state.followup_requested).toBe(true))
    expect(srv.state.recruiter).toBeNull()
  })

  it('choix refusé par le serveur (recruteur désactivé) : le dernier recruteur valable est de nouveau proposé', async () => {
    let crew = [OPTIONS.recruiters[0], B]
    let state = evaluation({ followup_requested: true })
    mockApi({
      'GET /me/evaluation-options': () => json(200, { data: { ...OPTIONS, recruiters: crew, last_recruiter_id: 31 } }),
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: state }) }),
      'PATCH /me/passages/7/evaluation': (body) => {
        if (body?.recruiter_id === 32) {
          crew = [OPTIONS.recruiters[0]]
          return json(422, { message: 'Refus.', errors: { recruiter_id: ['Recruteur désactivé.'] } })
        }
        state = applyBody(state, body ?? {})
        return json(200, { data: state, saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await screen.findByRole('radio', { name: /Second Fictif/ }))
    await waitFor(() => expect(screen.queryByRole('radio', { name: /Second Fictif/ })).not.toBeInTheDocument())
    await waitFor(() => expect(lastClient.isFetching()).toBe(0))
    fireEvent.click(followupSwitch())
    await waitFor(() => expect(state.followup_requested).toBe(false))
    fireEvent.click(followupSwitch())
    expect(screen.getByRole('radio', { name: /Recruteur Fictif/ })).toBeChecked()
    await waitFor(() => expect(state.recruiter?.id).toBe(31))
  })

  /** Lot « effacement + étiquette » refusé sur l'étiquette pendant qu'on revient à la suite ou à l'interrupteur. */
  function refusedLot(start: Evaluation, routes: Record<string, Handler> = {}) {
    const first = deferred()
    const lot = deferred()
    const srv = { state: start }
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: srv.state }) }),
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return first.promise
        if (n === 2) return lot.promise
        srv.state = applyBody(srv.state, body ?? {})
        return json(200, { data: srv.state, saved_at: 'x', replayed: false })
      },
      ...routes,
    })
    const releaseFirst = async () => {
      srv.state = applyBody(srv.state, { level_technical: 3 })
      await act(async () => first.resolve(json(200, { data: srv.state, saved_at: 'x', replayed: false })))
      await waitFor(() => expect(api.patches()).toHaveLength(2))
    }
    const refuseLot = async () => {
      await act(async () => lot.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Étiquette refusée.'] } })))
      await waitFor(() => expect(api.patches()).toHaveLength(3))
    }
    return { api, srv, releaseFirst, refuseLot }
  }

  it('effacement de l’opportunité refusé avec son lot, retour à « Adéquat » pendant l’envoi : l’effacement repart', async () => {
    const { api, srv, releaseFirst, refuseLot } = refusedLot(evaluation({ outcome: 'retenu', opportunity: ref(1, 'Stage fictif') }))
    renderAt()
    expect(pressed(await screen.findByRole('radio', { name: 'Stage fictif' }))).toBe(true)
    fireEvent.click(button(LEVEL))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(button(/^Non adéquat/))
    fireEvent.click(button('Curieux'))
    await releaseFirst()
    expect(api.patches()[1]).toMatchObject({ outcome: 'non_retenu', opportunity_id: null, strength_ids: [11] })
    fireEvent.click(button(/^Adéquat/))
    await refuseLot()
    expect(api.patches()[2]).toMatchObject({ outcome: 'retenu', opportunity_id: null })
    await waitFor(() => expect(srv.state.outcome).toBe('retenu'))
    expect(srv.state.opportunity).toBeNull()
    expect(pressed(opp('Stage fictif'))).toBe(false)
  })

  it('effacement refusé avec son lot, puis nouveau choix « Emploi » : le nouveau choix garde la priorité', async () => {
    const { api, srv, releaseFirst, refuseLot } = refusedLot(evaluation({ outcome: 'retenu', opportunity: ref(1, 'Stage fictif') }))
    renderAt()
    expect(pressed(await screen.findByRole('radio', { name: 'Stage fictif' }))).toBe(true)
    fireEvent.click(button(LEVEL))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(button(/^Non adéquat/))
    fireEvent.click(button('Curieux'))
    await releaseFirst()
    fireEvent.click(button(/^Adéquat/))
    fireEvent.click(opp('Emploi fictif'))
    await refuseLot()
    expect(api.patches()[2]).toMatchObject({ outcome: 'retenu', opportunity_id: 2 })
    await waitFor(() => expect(srv.state.opportunity?.id).toBe(2))
    expect(pressed(opp('Emploi fictif'))).toBe(true)
  })

  it('effacement du recruteur refusé avec son lot, réactivation sans dernier recruteur : l’effacement repart', async () => {
    const { api, srv, releaseFirst, refuseLot } = refusedLot(evaluation({ followup_requested: true, recruiter: OPTIONS.recruiters[0] }), {
      'GET /me/evaluation-options': () => json(200, { data: { ...OPTIONS, last_recruiter_id: null } }),
    })
    renderAt()
    expect(await screen.findByRole('radio', { name: /Recruteur Fictif/ })).toBeChecked()
    fireEvent.click(button(LEVEL))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(followupSwitch())
    fireEvent.click(button('Curieux'))
    await releaseFirst()
    expect(api.patches()[1]).toMatchObject({ followup_requested: false, recruiter_id: null, strength_ids: [11] })
    fireEvent.click(followupSwitch())
    await refuseLot()
    expect(api.patches()[2]).toMatchObject({ followup_requested: true, recruiter_id: null })
    await waitFor(() => expect(srv.state.followup_requested).toBe(true))
    expect(srv.state.recruiter).toBeNull()
  })

  it('texte « Autre » retapé pendant l’envoi d’un lot texte + étiquette refusé sur l’étiquette : seule la nouvelle frappe part', async () => {
    const first = deferred()
    const lot = deferred()
    let state = evaluation({ outcome: 'retenu', opportunity: other(3, 'Autre fictive') })
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ evaluation: state }) }),
      'PATCH /me/passages/7/evaluation': (body, n) => {
        if (n === 1) return first.promise
        if (n === 2) return lot.promise
        state = applyBody(state, body ?? {})
        return json(200, { data: state, saved_at: 'x', replayed: false })
      },
    })
    renderAt()
    fireEvent.click(await findButton(LEVEL))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.change(screen.getByLabelText('Précisez (facultatif)'), { target: { value: 'Premier texte' } })
    await new Promise((r) => setTimeout(r, 1200))
    fireEvent.click(button('Curieux'))
    state = applyBody(state, { level_technical: 3 })
    await act(async () => first.resolve(json(200, { data: state, saved_at: 'x', replayed: false })))
    await waitFor(() => expect(api.patches()).toHaveLength(2))
    expect(api.patches()[1]).toMatchObject({ opportunity_other: 'Premier texte', strength_ids: [11] })
    // Nouvelle frappe pendant l'envoi ; le refus de l'étiquette arrive pendant sa minuterie.
    fireEvent.change(screen.getByLabelText('Précisez (facultatif)'), { target: { value: 'Second texte' } })
    await act(async () => lot.resolve(json(422, { message: 'Refus.', errors: { strength_ids: ['Étiquette refusée.'] } })))
    await screen.findByText('Étiquette refusée.')
    await waitFor(() => expect(api.patches().some((p) => p.opportunity_other === 'Second texte')).toBe(true), { timeout: 3000 })
    expect(api.patches().slice(2).some((p) => p.opportunity_other === 'Premier texte')).toBe(false)
    expect(screen.getByLabelText('Précisez (facultatif)')).toHaveValue('Second texte')
  })
})

describe('Réouverture avec les options déjà en mémoire (correction e2e du 18/12)', () => {
  it('« Autre » reconnue : une réponse arrivée entre la frappe et l’enregistrement ne vide pas le texte', async () => {
    let release: () => void = () => undefined
    let current = evaluation({ outcome: 'retenu', opportunity: ref(1, 'Stage fictif') })
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: passage({ status: 'evalue', ended_at: '2026-12-15T11:00:00+00:00', evaluation: current }) }),
      'PATCH /me/passages/7/evaluation': async (body, n) => {
        if (n === 1) {
          await new Promise<void>((r) => {
            release = r
          })
        }
        current = applyBody(current, body ?? {})
        return json(200, { data: current, saved_at: 'x', replayed: false })
      },
    })
    const router = renderAt()
    // Première ouverture, puis réouverture : la liste des options est DÉJÀ en mémoire.
    await screen.findByRole('radio', { name: 'Autre fictive' })
    await act(async () => router.navigate('/entreprise/apprenants'))
    await screen.findByText('Aucun événement pour votre entreprise')
    await act(async () => router.navigate('/entreprise/entretien/7', { state: { listUrl: '/entreprise/apprenants' } }))

    fireEvent.click(await findButton(/^À l’étude/))
    await waitFor(() => expect(api.patches()).toHaveLength(1))
    fireEvent.click(opp('Autre fictive'))
    const field = await screen.findByLabelText('Précisez (facultatif)')
    field.focus()
    fireEvent.change(field, { target: { value: 'Mission E2E fictive' } })
    // Réponse de la suite arrivée entre la frappe et l'enregistrement.
    await act(async () => {
      release()
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(field).toHaveValue('Mission E2E fictive')
    const save = button('Enregistrer les modifications')
    save.focus()
    fireEvent.click(save)
    await waitFor(() => expect(router.state.location.pathname).toBe('/entreprise/apprenants'), { timeout: 3000 })
    expect(api.patches().some((b) => b.opportunity_other === 'Mission E2E fictive')).toBe(true)
    expect(api.patches().every((b) => b.opportunity_other !== '')).toBe(true)
  })
})

describe('Correction par l’administration (T-43)', () => {
  it('apprenant corrigé pendant la saisie : refus, relecture, annonce, grille vide pour le nouvel apprenant', async () => {
    let current = passage()
    const api = mockApi({
      'GET /me/passages/7': () => json(200, { data: current }),
      'PATCH /me/passages/7/evaluation': (body) => {
        if (body?.shown_learner_id === 6) return json(200, { data: evaluation({ outcome: 'retenu' }), saved_at: '2026-12-15T10:43:00Z', replayed: false })
        current = passage({ admin_mention: 'updated', learner: { ...sheet(), id: 6, first_name: 'Prénom6', last_name: 'Nom6' } })
        return json(409, { message: 'Changé.', code: 'passage_learner_changed' })
      },
    })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: /^Adéquat/ }))
    expect(await screen.findByText('Prénom6 Nom6', { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getByText(/L’administration a corrigé l’apprenant de ce passage/)).toBeInTheDocument()
    expect(screen.getByText('Modifié par l’administration')).toBeInTheDocument()
    const again = screen.getByRole('button', { name: /^Adéquat/ })
    expect(again).toHaveAttribute('aria-pressed', 'false')
    expect(again).toBeEnabled()
    fireEvent.click(again)
    await waitFor(() => expect(api.patches().map((p) => p.shown_learner_id)).toEqual([5, 6]))
  })

  it('apprenant corrigé pendant « Annuler ce passage ? » : la question se ferme, rien n’est annulé', async () => {
    let current = passage()
    const api = mockApi({ 'GET /me/passages/7': () => json(200, { data: current }) })
    renderAt()
    fireEvent.click(await screen.findByRole('button', { name: 'Autres actions' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Annuler ce passage' }))
    expect(screen.getByRole('button', { name: 'Confirmer l’annulation' })).toBeInTheDocument()
    current = passage({ admin_mention: 'updated', learner: { ...sheet(), id: 6, first_name: 'Prénom6', last_name: 'Nom6' } })
    act(() => {
      onlineManager.setOnline(false)
      onlineManager.setOnline(true)
    })
    expect(await screen.findByText('Prénom6 Nom6', { selector: 'strong' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirmer l’annulation' })).not.toBeInTheDocument()
    expect(api.posts('/me/passages/7/cancel')).toHaveLength(0)
  })

  it.each([['finish', 'Terminer et enregistrer'], ['cancel', 'Annuler ce passage']] as const)('« %s » envoie l’apprenant affiché', async (action, label) => {
    const api = mockApi({ [`POST /me/passages/7/${action}`]: () => json(200, { data: passage({ status: action === 'finish' ? 'evalue' : 'annule' }) }) })
    renderAt()
    if (action === 'cancel') {
      fireEvent.click(await screen.findByRole('button', { name: 'Autres actions' }))
      fireEvent.click(await screen.findByRole('menuitem', { name: label }))
      fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }))
    } else fireEvent.click(await screen.findByRole('button', { name: /^Terminer/ }))
    await waitFor(() => expect(api.posts(`/me/passages/7/${action}`)[0]?.body).toEqual({ shown_learner_id: 5 }))
  })

  it('heure inconnue : jamais « 00:00 » sur l’écran de l’entretien', async () => {
    mockApi({ 'GET /me/passages/7': () => json(200, { data: passage({ status: 'evalue', can_write: false, start_time_known: false, admin_mention: 'created', started_at: '2026-12-15T00:00:00+00:00' }) }) })
    renderAt()
    expect(await screen.findByText('Créé par l’administration')).toBeInTheDocument()
    expect(screen.getByText(/Heure non renseignée/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/00:00|01:00/)
  })
})
