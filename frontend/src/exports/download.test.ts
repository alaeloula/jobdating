import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../lib/api'
import { downloadExport, EXPORT_MESSAGES, fileNameFrom } from './download'

/**
 * Téléchargement d'un export (plan T-61 v1.4, décision 10) : statut, taille reçue = `X-Export-Size`, nom tiré
 * de `Content-Disposition` ; rien n'est enregistré en cas d'erreur. Données fictives.
 */
const CSV = '﻿Export : fictif\n'
const size = (text: string) => String(new TextEncoder().encode(text).byteLength)

function fileResponse(body: string, headers: Record<string, string>): Response {
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/csv; charset=UTF-8', ...headers } })
}

let saved: string[]
let created: Blob[]

beforeEach(() => {
  saved = []
  created = []
  Object.assign(URL, {
    createObjectURL: vi.fn((blob: Blob) => {
      created.push(blob)
      return 'blob:fictif'
    }),
    revokeObjectURL: vi.fn(),
  })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push(this.download)
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError)
    return e as ApiError
  }
  throw new Error('Une erreur était attendue.')
}

describe('downloadExport', () => {
  it('taille vérifiée : enregistré sous le nom du serveur, appel avec la session et sans cache', async () => {
    const fetchMock = vi.fn(async () =>
      fileResponse(CSV, { 'X-Export-Size': size(CSV), 'Content-Disposition': 'attachment; filename="jobdating-mes-passages-20261216-1200.csv"' }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(downloadExport('/me/passages/export?format=csv')).resolves.toBe('jobdating-mes-passages-20261216-1200.csv')
    expect(saved).toEqual(['jobdating-mes-passages-20261216-1200.csv'])
    expect(created[0]?.size).toBe(Number(size(CSV)))
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/me/passages/export?format=csv', expect.objectContaining({ credentials: 'same-origin', cache: 'no-store' }))
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers).toMatchObject({ Accept: 'application/json' })
  })

  it('corps complet mais compressé en route (Content-Length différent) : accepté', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => fileResponse(CSV, { 'X-Export-Size': size(CSV), 'Content-Length': '7' })))
    await expect(downloadExport('/audit-logs/export?format=csv')).resolves.toBe('export.csv')
    expect(saved).toHaveLength(1)
  })

  it('corps tronqué : refusé, rien enregistré', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => fileResponse(CSV, { 'X-Export-Size': String(Number(size(CSV)) + 10) })))
    expect((await failure(downloadExport('/stats/export?format=xlsx'))).message).toBe(EXPORT_MESSAGES.incomplete)
    expect(saved).toEqual([])
  })

  it('lecture interrompue : refusé, rien enregistré', async () => {
    const broken = { ok: true, status: 200, headers: new Headers({ 'X-Export-Size': '10' }), arrayBuffer: () => Promise.reject(new TypeError('coupé')) }
    vi.stubGlobal('fetch', vi.fn(async () => broken as unknown as Response))
    expect((await failure(downloadExport('/stats/export?format=xlsx'))).message).toBe(EXPORT_MESSAGES.incomplete)
    expect(saved).toEqual([])
  })

  it('taille indisponible (en-tête absent ou invalide) : refusé, rien enregistré', async () => {
    for (const headers of [{}, { 'X-Export-Size': 'abc' }] as Record<string, string>[]) {
      vi.stubGlobal('fetch', vi.fn(async () => fileResponse(CSV, headers)))
      const error = await failure(downloadExport('/stats/export?format=csv&view=passages'))
      expect([error.message, error.code]).toEqual([EXPORT_MESSAGES.sizeUnknown, 'size_unknown'])
    }
    expect(saved).toEqual([])
  })

  it('erreurs 403, 422, 429, 500 et réseau : messages lisibles, rien enregistré', async () => {
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
    const cases: [Response | 'network', string][] = [
      [json(403, { message: 'Accès refusé.' }), EXPORT_MESSAGES.forbidden],
      [json(422, { message: 'Invalide.', errors: { format: ['Format d’export inconnu.'] } }), 'Format d’export inconnu.'],
      [json(429, { message: 'Too Many Attempts.' }), EXPORT_MESSAGES.throttled],
      [json(409, { message: 'L’événement courant a changé depuis l’affichage : actualisez la page avant d’exporter.' }), EXPORT_MESSAGES.outdated],
      [json(500, { message: 'L’export n’a pas pu être préparé.' }), EXPORT_MESSAGES.failed],
      ['network', 'Connexion au serveur impossible. Vérifiez votre réseau et réessayez.'],
    ]
    for (const [response, message] of cases) {
      vi.stubGlobal('fetch', vi.fn(async () => {
        if (response === 'network') throw new TypeError('Failed to fetch')
        return response
      }))
      expect((await failure(downloadExport('/stats/export?format=xlsx'))).message).toBe(message)
    }
    expect(saved).toEqual([])
  })

  it('nom de fichier : celui du serveur, sinon un nom générique ; jamais de chemin', () => {
    expect(fileNameFrom('attachment; filename="jobdating-statistiques-20261216-1200.xlsx"', 'export.xlsx')).toBe('jobdating-statistiques-20261216-1200.xlsx')
    expect(fileNameFrom(null, 'export.xlsx')).toBe('export.xlsx')
    expect(fileNameFrom('attachment; filename="../x.csv"', 'export.csv')).toBe('export.csv')
  })
})
