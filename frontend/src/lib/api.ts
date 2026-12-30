// Client de l'API JobDating : session par cookie Sanctum + protection CSRF (CDC 9.5).
// Les droits sont vérifiés par le serveur ; ce client ne fait que relayer ses réponses.

export type ApiEvent = 'unauthorized' | 'forbidden'

type ApiEventListener = (event: ApiEvent) => void

const listeners = new Set<ApiEventListener>()

/** Abonnement aux erreurs 401 et 403 de l'API (gestion globale de la session et des droits). */
export function onApiEvent(listener: ApiEventListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function emit(event: ApiEvent): void {
  listeners.forEach((listener) => listener(event))
}

/**
 * Numéro de la session côté écran (plan T-62 v1.3, § 3.1) : il change à chaque changement d'identité
 * (connexion, déconnexion, activation : `clearClientSession`). Une requête retient le numéro de son DÉPART ;
 * une réponse arrivée sous un autre numéro vient d'une session précédente : elle n'a AUCUN effet global
 * (ni retour à la connexion, ni redirection) et n'est jamais appliquée.
 */
let sessionEpoch = 0

export function currentSessionEpoch(): number {
  return sessionEpoch
}

export function nextSessionEpoch(): void {
  sessionEpoch += 1
}

/** Code d'une réponse d'une session précédente : abandon silencieux, jamais affiché. */
export const STALE_SESSION = 'stale_session'

export function staleSessionError(): ApiError {
  return new ApiError(0, '', { code: STALE_SESSION })
}

export function isStaleSession(error: unknown): boolean {
  return error instanceof ApiError && error.code === STALE_SESSION
}

/**
 * Fin de session détectée hors de `apiRequest` (ex. fichier du CV, T-21, export, T-61) : même traitement
 * global, seulement si la requête est partie sous la session actuelle (`epoch` retenu à son départ).
 */
export function notifyUnauthorized(epoch: number = sessionEpoch): void {
  if (epoch === sessionEpoch) emit('unauthorized')
}

/** Refus (403) détecté par une lecture silencieuse encore utile (ex. cycle actif du tableau de bord, T-62). */
export function notifyForbidden(epoch: number = sessionEpoch): void {
  if (epoch === sessionEpoch) emit('forbidden')
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string | undefined
  readonly errors: Record<string, string[]>
  readonly retryAfter: number | undefined
  /** Corps complet de la réponse d'erreur (champs propres à une route, ex. learners_count). */
  readonly payload: Record<string, unknown>

  constructor(
    status: number,
    message: string,
    options: {
      code?: string
      errors?: Record<string, string[]>
      retryAfter?: number
      payload?: Record<string, unknown>
    } = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = options.code
    this.errors = options.errors ?? {}
    this.retryAfter = options.retryAfter
    this.payload = options.payload ?? {}
  }
}

export const NETWORK_ERROR_MESSAGE = 'Connexion au serveur impossible. Vérifiez votre réseau et réessayez.'
const UNEXPECTED_ERROR_MESSAGE = 'Une erreur est survenue. Réessayez dans quelques instants.'

function readCookie(name: string): string | null {
  const prefix = `${name}=`
  const cookie = document.cookie.split('; ').find((item) => item.startsWith(prefix))
  return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : null
}

/**
 * Nom propre à JobDating (App\Http\Middleware\VerifyCsrfCookie) : un autre site du même domaine parent peut poser
 * « XSRF-TOKEN » pour tous les sous-domaines, et le mauvais cookie serait lu (419 à chaque écriture).
 */
const CSRF_COOKIE = 'JOBDATING-XSRF'

/** Demande à Laravel le cookie CSRF. */
export async function ensureCsrfCookie(): Promise<void> {
  await fetch('/sanctum/csrf-cookie', {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  /** N'émet pas les événements 401 / 403 (connexion, lecture initiale de la session). */
  silent?: boolean
  /** Annulation (signal de TanStack Query) : une lecture abandonnée lève l'erreur d'annulation telle quelle. */
  signal?: AbortSignal
}

interface ErrorPayload {
  message?: unknown
  code?: unknown
  errors?: unknown
  retry_after?: unknown
}

function toApiError(status: number, payload: ErrorPayload | null): ApiError {
  return new ApiError(status, typeof payload?.message === 'string' ? payload.message : UNEXPECTED_ERROR_MESSAGE, {
    code: typeof payload?.code === 'string' ? payload.code : undefined,
    errors:
      payload?.errors && typeof payload.errors === 'object' ? (payload.errors as Record<string, string[]>) : undefined,
    retryAfter: typeof payload?.retry_after === 'number' ? payload.retry_after : undefined,
    payload: payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : undefined,
  })
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}, isRetry = false, epoch = sessionEpoch): Promise<T> {
  const { method = 'GET', body, silent = false, signal } = options
  const mutating = method !== 'GET'

  if (mutating && readCookie(CSRF_COOKIE) === null) {
    await ensureCsrfCookie()
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  }
  // Fichier (FormData, ex. logo d'entreprise) : le navigateur fixe lui-même l'en-tête multipart.
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData
  if (body !== undefined && !isForm) {
    headers['Content-Type'] = 'application/json'
  }
  const xsrf = readCookie(CSRF_COOKIE)
  if (mutating && xsrf !== null) {
    headers['X-XSRF-TOKEN'] = xsrf
  }

  // Session changée pendant l'attente du jeton CSRF (ou avant la relance d'un 419) : RIEN n'est envoyé, une
  // écriture ne part jamais au nom du compte suivant (revue du code T-62, constat 1).
  if (epoch !== sessionEpoch) throw staleSessionError()

  let response: Response
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    // Panne d'une requête de la session précédente : pas une panne du compte courant (revue T-49, constat 3).
    if (epoch !== sessionEpoch) throw staleSessionError()
    throw new ApiError(0, NETWORK_ERROR_MESSAGE, { code: 'network_error' })
  }

  // Réponse d'une session précédente (toute réponse, 2xx et 204 compris) : ni effet global, ni donnée.
  if (epoch !== sessionEpoch) throw staleSessionError()

  // Jeton CSRF expiré : un nouveau jeton est demandé, puis la requête est rejouée une fois (même numéro).
  if (response.status === 419 && !isRetry) {
    await ensureCsrfCookie()
    return apiRequest<T>(path, options, true, epoch)
  }

  if (response.status === 204) {
    return undefined as T
  }

  const payload: unknown = await response.json().catch(() => null)
  if (epoch !== sessionEpoch) throw staleSessionError()

  if (!response.ok) {
    const error = toApiError(response.status, payload as ErrorPayload | null)
    if (!silent && response.status === 401) emit('unauthorized')
    if (!silent && response.status === 403) emit('forbidden')
    throw error
  }

  return payload as T
}
