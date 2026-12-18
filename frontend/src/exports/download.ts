// Téléchargement d'un export (plan T-61 v1.4, décision 10). Le fichier est lu par `fetch` (cookies de session,
// erreurs reçues en JSON), puis enregistré SEULEMENT si sa taille est celle annoncée par le serveur
// (`X-Export-Size`, taille du fichier préparé ; `Content-Length` peut désigner un corps compressé en route).
// Trois cas : taille vérifiée → enregistré ; lecture interrompue ou taille différente → erreur ;
// taille indisponible → erreur. Rien n'est enregistré en cas d'erreur.

import { ApiError, NETWORK_ERROR_MESSAGE, currentSessionEpoch, notifyUnauthorized, staleSessionError } from '../lib/api'

export const EXPORT_MESSAGES = {
  throttled: 'Trop d’exports à la suite. Réessayez dans une minute.',
  forbidden: 'Vous n’avez pas accès à cet export.',
  failed: 'L’export n’a pas pu être préparé. Réessayez dans quelques instants.',
  incomplete: 'Le fichier reçu est incomplet. Rien n’a été enregistré ; réessayez.',
  sizeUnknown: 'Taille du fichier indisponible : impossible de vérifier qu’il est complet. Rien n’a été enregistré ; réessayez.',
  invalid: 'Paramètres d’export invalides.',
  outdated: 'L’événement courant a changé depuis l’affichage : actualisez la page avant d’exporter.',
} as const

/** Nom proposé par le serveur (`Content-Disposition`), sinon un nom générique. */
export function fileNameFrom(disposition: string | null, fallback: string): string {
  const match = disposition?.match(/filename="([^"]+)"/)
  const name = match?.[1]?.trim()
  return name && !/[\\/]/.test(name) ? name : fallback
}

async function errorFrom(response: Response, epoch: number): Promise<ApiError> {
  const payload = (await response.json().catch(() => null)) as { message?: unknown; errors?: Record<string, string[]> } | null
  if (epoch !== currentSessionEpoch()) return staleSessionError()
  if (response.status === 401) {
    notifyUnauthorized(epoch)
    return new ApiError(401, 'Votre session a expiré. Reconnectez-vous.')
  }
  if (response.status === 429) return new ApiError(429, EXPORT_MESSAGES.throttled)
  if (response.status === 403) return new ApiError(403, EXPORT_MESSAGES.forbidden)
  if (response.status === 409) {
    return new ApiError(409, typeof payload?.message === 'string' ? payload.message : EXPORT_MESSAGES.outdated, { code: 'current_event_changed' })
  }
  if (response.status === 422) {
    const first = payload?.errors ? Object.values(payload.errors).flat()[0] : undefined
    return new ApiError(422, first ?? (typeof payload?.message === 'string' ? payload.message : EXPORT_MESSAGES.invalid), { errors: payload?.errors })
  }
  return new ApiError(response.status, EXPORT_MESSAGES.failed)
}

/** Enregistrement par un lien temporaire, puis libération de l'adresse. */
function save(bytes: ArrayBuffer, type: string, name: string): void {
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.rel = 'noopener'
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
}

/**
 * Télécharge `/api/v1{path}` et l'enregistre. Renvoie le nom du fichier enregistré ; lève une `ApiError`
 * lisible sinon (le fichier n'est alors jamais enregistré).
 */
export async function downloadExport(path: string): Promise<string> {
  // Numéro de session au départ (plan T-62 v1.3, § 3.1) : un ancien export n'a aucun effet sur la session actuelle.
  const epoch = currentSessionEpoch()
  let response: Response
  try {
    response = await fetch(`/api/v1${path}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    })
  } catch {
    throw new ApiError(0, NETWORK_ERROR_MESSAGE, { code: 'network_error' })
  }

  if (!response.ok) throw await errorFrom(response, epoch)
  if (epoch !== currentSessionEpoch()) throw staleSessionError()

  const announced = response.headers.get('X-Export-Size')
  const expected = announced !== null && /^\d+$/.test(announced) ? Number(announced) : null
  if (expected === null) {
    await response.body?.cancel().catch(() => undefined)
    throw new ApiError(response.status, EXPORT_MESSAGES.sizeUnknown, { code: 'size_unknown' })
  }

  let bytes: ArrayBuffer
  try {
    bytes = await response.arrayBuffer()
  } catch {
    throw new ApiError(response.status, EXPORT_MESSAGES.incomplete, { code: 'incomplete' })
  }
  if (bytes.byteLength !== expected) {
    throw new ApiError(response.status, EXPORT_MESSAGES.incomplete, { code: 'incomplete' })
  }

  if (epoch !== currentSessionEpoch()) throw staleSessionError()
  const type = response.headers.get('Content-Type') ?? 'application/octet-stream'
  const name = fileNameFrom(response.headers.get('Content-Disposition'), type.includes('csv') ? 'export.csv' : 'export.xlsx')
  save(bytes, type, name)
  return name
}
