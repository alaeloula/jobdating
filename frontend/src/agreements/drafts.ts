import type { Agreement } from './api'

/** Contenu saisi dans un ajout, à comparer avec la convention déjà enregistrée. */
export interface Typed {
  signed_on: string | null
  remark: string | null
}

/**
 * Saisie en cours : ajout (`id` nul) ou correction. `signed_on` nul : date proposée par le serveur.
 * `key` identifie la saisie jusqu'à la réponse du serveur, même si l'événement affiché change entre-temps.
 */
export interface Draft {
  key: number
  id: number | null
  revision: number
  company_id: number | null
  company_name: string
  signed_on: string | null
  remark: string
  /** Correction : valeurs enregistrées dont elle est partie. */
  base?: { signed_on: string; remark: string | null }
  /** Ajout converti en correction : saisie d'origine, tant qu'aucun choix n'est fait. */
  typed?: Typed
  /** Ajout d'où vient la correction : terminé en même temps qu'elle. */
  from?: number
}

/** Saisie gardée d'un événement qui n'est plus affiché. */
export interface Kept {
  eventId: number
  eventName: string
  draft: Draft
  /** Correction ou recréation, passée devant l'ajout commencé. */
  detour: boolean
}

export interface Problem {
  message: string
  fields: Record<string, string[]>
  /** Version enregistrée par quelqu'un d'autre pendant la correction. */
  current?: Agreement
  /** Liste non relue après un refus : nouvelle lecture depuis le formulaire. */
  reload?: () => void
}

let lastKey = 0

export const clean = (text: string) => text.trim() || null

export function blankDraft(): Draft {
  lastKey += 1
  return { key: lastKey, id: null, revision: 0, company_id: null, company_name: '', signed_on: null, remark: '' }
}

export function draftOf(a: Agreement): Draft {
  return { ...blankDraft(), id: a.id, revision: a.revision, company_id: a.company.id, company_name: a.company.name, signed_on: a.signed_on, remark: a.remark ?? '', base: { signed_on: a.signed_on, remark: a.remark } }
}

/** Correction ouverte depuis un ajout : la saisie est montrée à part si elle dit autre chose que la convention. */
export function correctionFrom(a: Agreement, source: Draft): Draft {
  const typed: Typed = {
    signed_on: source.signed_on !== a.signed_on ? source.signed_on : null,
    remark: clean(source.remark) !== a.remark ? clean(source.remark) : null,
  }
  return { ...draftOf(a), from: source.key, typed: typed.signed_on !== null || typed.remark !== null ? typed : undefined }
}

export function isDirty(draft: Draft): boolean {
  if (!draft.base) return draft.company_id !== null || draft.signed_on !== null || draft.remark.trim() !== ''
  return draft.typed !== undefined || draft.signed_on !== draft.base.signed_on || clean(draft.remark) !== draft.base.remark
}
