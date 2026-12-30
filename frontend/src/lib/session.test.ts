import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import { ApiEventsListener } from '../auth/guards'
import { meQueryKey, useLogin, useMe } from '../auth/queries'
import { clearClientSession } from '../auth/session'
import type { CurrentUser } from '../auth/types'
import { fetchCvPdf } from '../cv/pdf'
import { downloadExport } from '../exports/download'
import { ApiError, apiRequest, currentSessionEpoch, isStaleSession, onApiEvent } from './api'

/**
 * Numéro de session (plan T-62 v1.3, § 3.1) : une réponse d'une session précédente — requête, export ou
 * lecture du CV — n'a aucun effet global et n'est jamais appliquée. Le faux réseau rend sa réponse MÊME
 * après l'annulation : seul le numéro de session protège.
 */
function json(status: number, body?: unknown, headers: Record<string, string> = {}): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}
function held() {
  let resolve: (r: Response) => void = () => undefined
  const promise = new Promise<Response>((r) => {
    resolve = r
  })
  return { promise, resolve }
}
function listen() {
  const events: string[] = []
  const off = onApiEvent((e) => events.push(e))
  return { events, off }
}
const newSession = () => clearClientSession(new QueryClient(), null, true)

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('numéro de session', () => {
  it('requête annulée puis 401 tardif d’une ancienne session : ni retour à la connexion, ni donnée', async () => {
    const response = held()
    // Le faux réseau ignore l'annulation et rend sa réponse quand même.
    vi.stubGlobal('fetch', vi.fn(() => response.promise))
    const { events, off } = listen()
    const controller = new AbortController()
    const pending = apiRequest('/follow-ups', { signal: controller.signal }).catch((e: unknown) => e)
    controller.abort()
    newSession()
    response.resolve(json(401, { message: 'Non authentifié.' }))
    const error = await pending
    expect(isStaleSession(error)).toBe(true)
    expect(events).toEqual([])
    off()
  })

  it('un 401 et un 403 de la session ACTUELLE gardent leur effet global', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (String(input).includes('denied') ? json(403, { message: 'Refus.' }) : json(401, { message: 'Non authentifié.' }))))
    const { events, off } = listen()
    await expect(apiRequest('/x')).rejects.toBeInstanceOf(ApiError)
    await expect(apiRequest('/denied')).rejects.toBeInstanceOf(ApiError)
    expect(events).toEqual(['unauthorized', 'forbidden'])
    off()
  })

  it('réponse 200 ou 204 d’une ancienne session : jamais appliquée', async () => {
    const ok = held()
    const empty = held()
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => (String(input).includes('vide') ? empty.promise : ok.promise)))
    const a = apiRequest('/plein').catch((e: unknown) => e)
    const b = apiRequest('/vide', { method: 'GET' }).catch((e: unknown) => e)
    newSession()
    ok.resolve(json(200, { data: { username: 'ancien-compte' } }))
    empty.resolve(new Response(null, { status: 204 }))
    expect(isStaleSession(await a)).toBe(true)
    expect(isStaleSession(await b)).toBe(true)
  })

  it('relance après un 419 : garde le numéro d’origine', async () => {
    let calls = 0
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/sanctum/csrf-cookie') {
        newSession()
        return new Response(null, { status: 204 })
      }
      calls += 1
      return calls === 1 ? json(419, { message: 'Expiré.' }) : json(401, { message: 'Non authentifié.' })
    }))
    const { events, off } = listen()
    const error = await apiRequest('/x').catch((e: unknown) => e)
    expect(isStaleSession(error)).toBe(true)
    expect(events).toEqual([])
    off()
  })

  it('écriture : session changée pendant l’attente du jeton CSRF → RIEN n’est envoyé (revue du code, constat 1)', async () => {
    const csrf = held()
    const sent: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/sanctum/csrf-cookie') return csrf.promise
      sent.push(`${init?.method ?? 'GET'} ${String(input)}`)
      return Promise.resolve(json(200, { data: {} }))
    }))
    const pending = apiRequest('/follow-ups/1/status', { method: 'PATCH', body: { status: 'abandonne' } }).catch((e: unknown) => e)
    newSession()
    csrf.resolve(new Response(null, { status: 204 }))
    expect(isStaleSession(await pending)).toBe(true)
    expect(sent).toEqual([])
  })

  it('session expirée (401 reçu) : une écriture qui attendait son jeton CSRF n’est jamais envoyée ensuite (contre-revue 1, constat 1)', async () => {
    const csrf = held()
    const sent: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/sanctum/csrf-cookie') return csrf.promise
      sent.push(`${init?.method ?? 'GET'} ${url}`)
      return Promise.resolve(json(401, { message: 'Non authentifié.' }))
    }))
    const queryClient = new QueryClient()
    queryClient.setQueryData(meQueryKey, { id: 1, role: 'cme' })
    const view = renderHook(() => null, {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: queryClient }, createElement(MemoryRouter, null, createElement(ApiEventsListener), children)),
    })
    document.cookie = 'JOBDATING-XSRF=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
    const write = apiRequest('/follow-ups/1/status', { method: 'PATCH', body: {} }).catch((e: unknown) => e)
    // Une lecture constate l'expiration de la session.
    await apiRequest('/follow-ups').catch(() => undefined)
    csrf.resolve(new Response(null, { status: 204 }))
    expect(isStaleSession(await write)).toBe(true)
    expect(sent).toEqual(['GET /api/v1/follow-ups'])
    view.unmount()
  })

  it('relance après un 419 : rien n’est renvoyé si la session a changé ; relance normale sinon', async () => {
    const sent: string[] = []
    let changeDuringCsrf = true
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/sanctum/csrf-cookie') {
        if (changeDuringCsrf) newSession()
        return new Response(null, { status: 204 })
      }
      sent.push(`${init?.method ?? 'GET'} ${String(input)}`)
      return sent.length % 2 === 1 ? json(419, { message: 'Expiré.' }) : json(200, { data: { ok: true } })
    }))
    document.cookie = 'JOBDATING-XSRF=jeton-fictif'
    const error = await apiRequest('/follow-ups/1/status', { method: 'PATCH', body: {} }).catch((e: unknown) => e)
    expect(isStaleSession(error)).toBe(true)
    expect(sent).toEqual(['PATCH /api/v1/follow-ups/1/status'])

    changeDuringCsrf = false
    sent.length = 0
    await expect(apiRequest('/follow-ups/1/status', { method: 'PATCH', body: {} })).resolves.toEqual({ data: { ok: true } })
    expect(sent).toEqual(['PATCH /api/v1/follow-ups/1/status', 'PATCH /api/v1/follow-ups/1/status'])
    document.cookie = 'JOBDATING-XSRF=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
  })

  it('cookie « XSRF-TOKEN » d’un autre site du même domaine : ignoré, seul le jeton de JobDating est envoyé', async () => {
    const tokens: (string | null)[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/sanctum/csrf-cookie') {
        document.cookie = 'JOBDATING-XSRF=jeton%3Djobdating'
        return new Response(null, { status: 204 })
      }
      tokens.push(new Headers(init?.headers).get('X-XSRF-TOKEN'))
      return json(200, { data: {} })
    }))
    document.cookie = 'XSRF-TOKEN=jeton-autre-site'
    // Premier appel : le cookie de l'autre site ne dispense pas de demander le nôtre.
    await apiRequest('/login', { method: 'POST', body: {} })
    await apiRequest('/logout', { method: 'POST' })
    expect(tokens).toEqual(['jeton=jobdating', 'jeton=jobdating'])
    document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
    document.cookie = 'JOBDATING-XSRF=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
  })

  it('export : 401 d’une ancienne session sans effet ; fichier d’une ancienne session jamais enregistré', async () => {
    const save = vi.spyOn(URL, 'createObjectURL')
    const first = held()
    vi.stubGlobal('fetch', vi.fn(() => first.promise))
    const { events, off } = listen()
    const late401 = downloadExport('/stats/export?format=xlsx').catch((e: unknown) => e)
    newSession()
    first.resolve(json(401, { message: 'Non authentifié.' }))
    expect(isStaleSession(await late401)).toBe(true)

    const second = held()
    vi.stubGlobal('fetch', vi.fn(() => second.promise))
    const lateFile = downloadExport('/stats/export?format=csv').catch((e: unknown) => e)
    newSession()
    second.resolve(new Response('a;b', { status: 200, headers: { 'Content-Type': 'text/csv', 'X-Export-Size': '3' } }))
    expect(isStaleSession(await lateFile)).toBe(true)
    expect(save).not.toHaveBeenCalled()
    expect(events).toEqual([])
    off()
  })

  it('export : session changée PENDANT la lecture du fichier → jamais enregistré', async () => {
    const save = vi.spyOn(URL, 'createObjectURL')
    let finish: (b: ArrayBuffer) => void = () => undefined
    const body = new Promise<ArrayBuffer>((r) => {
      finish = r
    })
    const response = { ok: true, status: 200, headers: new Headers({ 'Content-Type': 'text/csv', 'X-Export-Size': '3' }), arrayBuffer: () => body, body: null } as unknown as Response
    vi.stubGlobal('fetch', vi.fn(async () => response))
    const pending = downloadExport('/stats/export?format=csv').catch((e: unknown) => e)
    await new Promise((r) => setTimeout(r, 0))
    newSession()
    finish(new TextEncoder().encode('a;b').buffer as ArrayBuffer)
    expect(isStaleSession(await pending)).toBe(true)
    expect(save).not.toHaveBeenCalled()
  })

  it('lecture du CV : 401 d’une ancienne session sans effet', async () => {
    const response = held()
    vi.stubGlobal('fetch', vi.fn(() => response.promise))
    const { events, off } = listen()
    const pending = fetchCvPdf('/cv/lien?signature=x').catch((e: unknown) => e)
    newSession()
    response.resolve(json(401, { message: 'Non authentifié.' }))
    await pending
    expect(events).toEqual([])
    off()
  })

  it('connexion réussie (session expirée reprise par un autre compte) : données du compte précédent purgées, numéro changé', async () => {
    const direction = { id: 2, first_name: 'Direction', last_name: 'Fictive', email: null, username: 'direction-fictive', role: 'direction', role_label: 'Direction', permissions: [], home: '/pilotage' }
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (String(input).includes('csrf') ? new Response(null, { status: 204 }) : json(200, { data: direction }))))
    const queryClient = new QueryClient()
    queryClient.setQueryData(['companies', 'manage', ''], { data: [{ username: 'ancien-compte' }] })
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: queryClient }, children)
    const { result } = renderHook(() => useLogin(), { wrapper })
    const before = currentSessionEpoch()
    await act(async () => {
      await result.current.mutateAsync({ identifier: 'direction-fictive', password: 'mot-de-passe-fictif' })
    })
    expect(queryClient.getQueryData(['companies', 'manage', ''])).toBeUndefined()
    expect(queryClient.getQueryData(meQueryKey)).toMatchObject({ id: 2, role: 'direction' })
    expect(currentSessionEpoch()).toBeGreaterThan(before)
  })

  it('connexion EN COURS (cookie de la nouvelle session déjà posé) : une ancienne écriture ne part ni après le jeton CSRF, ni après un 419 (contre-revue 1, constat 1)', async () => {
    const csrf = held()
    const login = held()
    const patch419 = held()
    const sent: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/sanctum/csrf-cookie') return csrf.promise
      sent.push(`${init?.method ?? 'GET'} ${url}`)
      if (url === '/api/v1/login') return login.promise
      return patch419.promise
    }))
    const queryClient = new QueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: queryClient }, children)
    const { result } = renderHook(() => useLogin(), { wrapper })

    // Écriture A : attend le jeton CSRF (aucun cookie). Écriture B : déjà partie, répondra 419.
    document.cookie = 'JOBDATING-XSRF=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
    const a = apiRequest('/follow-ups/1/status', { method: 'PATCH', body: {} }).catch((e: unknown) => e)
    document.cookie = 'JOBDATING-XSRF=jeton-fictif'
    const b = apiRequest('/follow-ups/2/status', { method: 'PATCH', body: {} }).catch((e: unknown) => e)
    await new Promise((r) => setTimeout(r, 0))
    expect(sent).toEqual(['PATCH /api/v1/follow-ups/2/status'])

    // La connexion part : la réponse (et son cookie) n'est pas encore lue.
    let done: Promise<unknown> = Promise.resolve()
    act(() => {
      done = result.current.mutateAsync({ identifier: 'direction-fictive', password: 'mot-de-passe-fictif' }).catch(() => undefined)
    })
    await new Promise((r) => setTimeout(r, 0))
    csrf.resolve(new Response(null, { status: 204 }))
    patch419.resolve(json(419, { message: 'Expiré.' }))
    expect(isStaleSession(await a)).toBe(true)
    expect(isStaleSession(await b)).toBe(true)
    expect(sent.filter((s) => s.startsWith('PATCH'))).toEqual(['PATCH /api/v1/follow-ups/2/status'])
    login.resolve(json(401, { message: 'Identifiants incorrects.' }))
    await done
    document.cookie = 'JOBDATING-XSRF=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
  })

  it('changement d’identité : données hors « auth » purgées, numéro changé', () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(['companies', 'manage', ''], { data: [{ username: 'ancien-compte' }] })
    queryClient.setQueryData(['stats', '/stats/overview'], { counters: {} })
    const before = currentSessionEpoch()
    clearClientSession(queryClient, null, false)
    expect(queryClient.getQueryData(['companies', 'manage', ''])).toBeUndefined()
    expect(queryClient.getQueryData(['stats', '/stats/overview'])).toBeUndefined()
    expect(queryClient.getQueryData(['auth', 'me'])).toBeNull()
    expect(currentSessionEpoch()).toBe(before + 1)
  })

  it.each([
    ['ancien compte', () => json(200, { data: { id: 2, first_name: 'Ancien' } })],
    ['session fermée', () => json(401, { message: 'x', code: 'unauthenticated' })],
    ['réseau coupé', () => Promise.reject(new TypeError('Failed to fetch')) as unknown as Response],
  ])('E-01 : première lecture de l’identité arrivée après un changement de compte (%s) → nouveau compte gardé, sans erreur', async (_, late) => {
    const me = held()
    vi.stubGlobal('fetch', vi.fn(() => me.promise))
    const queryClient = new QueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: queryClient }, children)
    const { result } = renderHook(() => useMe(), { wrapper })
    const next = { id: 1, first_name: 'Nouveau' } as unknown as CurrentUser
    act(() => clearClientSession(queryClient, next, false))
    await act(async () => {
      me.resolve(late())
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(result.current.data).toEqual(next)
    expect(result.current.isError).toBe(false)
    expect(result.current.fetchStatus).toBe('idle')
  })
})
