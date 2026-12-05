import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../lib/api'
import { OUTCOMES_WITH_OPPORTUNITIES, saveEvaluation, sameValue, valuesOf, type Evaluation, type GridField, type GridValues } from './evaluationApi'

export type AutosaveStatus = 'saved' | 'saving' | 'retrying' | 'closed'

/**
 * Issue de la barrière de finalisation (plan T-32 v1.2, § 3.1) : tout confirmé ; nouvelle tentative en
 * cours ; choix refusé (pendant l'attente, ou encore non corrigé en mode strict) ; fermeture définitive.
 */
export type FlushResult = 'saved' | 'retrying' | 'rejected' | 'closed'

type Changes = Partial<GridValues>

/** Versions des rubriques (une par changement local) : instantané pris au lancement d'une relecture. */
export type Versions = Partial<Record<GridField, number>>

interface InFlight {
  saveId: string
  changes: Changes
  /** Version de chaque rubrique au moment de l'envoi : une saisie plus récente n'est jamais écrasée. */
  versions: Partial<Record<GridField, number>>
}

/**
 * Couples parent / dépendance (décisions 7 et 8) : fusionnés COMME UN TOUT (cinquième vérification T-31) :
 * si l'un des deux est protégé, une réponse ne touche à aucun des deux ; sinon la règle `cascade` aligne la
 * dépendance sur le parent.
 */
const GROUPS: GridField[][] = [
  ['outcome', 'opportunity_ids'],
  ['followup_requested', 'recruiter_id'],
]

/** Étend un ensemble de rubriques protégées à leur couple. */
function withGroups(protectedFields: Set<GridField>): Set<GridField> {
  for (const group of GROUPS) if (group.some((f) => protectedFields.has(f))) group.forEach((f) => protectedFields.add(f))
  return protectedFields
}

const RETRY_DELAYS = [1000, 2000, 4000, 8000, 10000]
const COMMENT_DELAY = 1000

/** Rubriques déclenchant un effet automatique côté serveur (décisions 7 et 8). */
function cascade(values: GridValues): GridValues {
  const next = { ...values }
  if (!next.outcome || !OUTCOMES_WITH_OPPORTUNITIES.includes(next.outcome)) next.opportunity_ids = []
  if (!next.followup_requested) next.recruiter_id = null
  return next
}

/**
 * Sauvegarde automatique de la grille (plan T-31 v1.2, § 3.2) :
 * - changements en attente PAR RUBRIQUE ; une seule requête en vol, au contenu et à l'identifiant FIGÉS ;
 * - nouvelle tentative (réseau, 5xx, `event_busy`) avec le même identifiant et le même contenu ;
 * - la réponse ne remplace que les rubriques non modifiées localement depuis l'envoi ;
 * - 422 : seules les rubriques refusées sont signalées ; les autres repartent avec un nouvel identifiant ;
 * - fermeture (404, 409 métier) : file arrêtée, `onClosed`.
 */
export function useEvaluationAutosave({
  passageId,
  initial,
  onClosed,
  onRejected,
  onSaved,
}: {
  passageId: number
  initial: Evaluation | null
  /** `since` : versions des rubriques au lancement de la relecture, à rendre à `reconcile`. */
  onClosed: (error: ApiError | null, since: Versions) => void
  onRejected: (since: Versions) => void
  /** Sauvegarde acceptée : évaluation renvoyée par le serveur (libellés des choix confirmés). */
  onSaved?: (evaluation: Evaluation | null) => void
}) {
  const [values, setValues] = useState<GridValues>(() => valuesOf(initial))
  const [status, setStatus] = useState<AutosaveStatus>('saved')
  const [errors, setErrorsState] = useState<Partial<Record<GridField, string>>>({})
  // Copie synchrone des refus affichés : la barrière stricte la lit sans attendre un rendu.
  const errorsRef = useRef<Partial<Record<GridField, string>>>({})
  const setErrors = useCallback((update: (prev: Partial<Record<GridField, string>>) => Partial<Record<GridField, string>>) => {
    errorsRef.current = update(errorsRef.current)
    setErrorsState(errorsRef.current)
  }, [])
  const [busy, setBusy] = useState(false)

  const valuesRef = useRef(values)
  const server = useRef<GridValues>(valuesOf(initial))
  const pending = useRef<Changes>({})
  const inflight = useRef<InFlight | null>(null)
  const versions = useRef<Partial<Record<GridField, number>>>({})
  const closed = useRef(false)
  const commentTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const attempts = useRef(0)
  /** Nombre de refus 422 reçus : une finalisation échoue si un refus arrive pendant son attente. */
  const rejections = useRef(0)
  const mounted = useRef(true)
  const listeners = useRef(new Set<() => void>())
  const callbacks = useRef({ onClosed, onRejected, onSaved })
  useEffect(() => {
    callbacks.current = { onClosed, onRejected, onSaved }
  })

  const notify = () => listeners.current.forEach((l) => l())

  /**
   * Instantané pris au lancement d'une relecture : versions des rubriques, et -1 pour toute rubrique déjà
   * en attente, en vol ou en cours de frappe (seconde vérification T-31, constat 1) : sa confirmation peut
   * arriver avant la réponse de la relecture, qui ne doit jamais la remplacer.
   */
  const snapshot = (): Versions => {
    const since: Versions = { ...versions.current }
    for (const field of Object.keys(pending.current) as GridField[]) since[field] = -1
    for (const field of Object.keys(inflight.current?.changes ?? {}) as GridField[]) since[field] = -1
    if (commentTimer.current !== null) since.comment = -1
    // Effets automatiques d'un choix occupé (décisions 7 et 8, troisième vérification T-31, constat 1) :
    // la suite emporte les opportunités, l'interrupteur emporte le recruteur.
    if (since.outcome === -1) since.opportunity_ids = -1
    if (since.followup_requested === -1) since.recruiter_id = -1
    return since
  }
  const refresh = () => setBusy(Object.keys(pending.current).length > 0 || inflight.current !== null || commentTimer.current !== null)

  const apply = useCallback((next: GridValues) => {
    valuesRef.current = next
    setValues(next)
  }, [])

  const pump = useCallback(() => {
    if (closed.current || inflight.current !== null || Object.keys(pending.current).length === 0) {
      refresh()
      notify()
      return
    }
    const changes = pending.current
    pending.current = {}
    // Versions de TOUTES les rubriques à l'envoi : une rubrique touchée ensuite garde la saisie locale.
    inflight.current = { saveId: crypto.randomUUID(), changes, versions: { ...versions.current } }
    attempts.current = 0
    void send()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const send = useCallback(async () => {
    const current = inflight.current
    if (current === null) return
    setStatus('saving')
    refresh()
    try {
      const response = await saveEvaluation(passageId, current.saveId, current.changes)
      if (!mounted.current) return
      inflight.current = null
      callbacks.current.onSaved?.(response.data)
      const confirmed = valuesOf(response.data)
      server.current = confirmed
      // Rubriques modifiées localement depuis l'envoi (ou encore en attente) : la saisie locale gagne.
      const next = { ...valuesRef.current }
      const guarded = new Set<GridField>()
      for (const field of Object.keys(confirmed) as GridField[]) {
        const touched = (versions.current[field] ?? 0) !== (current.versions[field] ?? 0)
        const isPending = field in pending.current || (field === 'comment' && commentTimer.current !== null)
        if (touched || isPending) guarded.add(field)
      }
      withGroups(guarded)
      for (const field of Object.keys(confirmed) as GridField[]) {
        if (!guarded.has(field)) (next as Record<GridField, unknown>)[field] = confirmed[field]
      }
      // Règle commune à toute réponse : les dépendances suivent la suite et l'interrupteur affichés.
      apply(cascade(next))
      setErrors((prev) => {
        const copy = { ...prev }
        for (const field of Object.keys(current.changes) as GridField[]) delete copy[field]
        return copy
      })
      setStatus('saved')
      pump()
    } catch (error) {
      if (!mounted.current) return
      const e = error instanceof ApiError ? error : null
      const retryable = e === null || e.status === 0 || e.status >= 500 || e.code === 'event_busy'
      if (retryable) {
        setStatus('retrying')
        const delay = RETRY_DELAYS[Math.min(attempts.current, RETRY_DELAYS.length - 1)]
        attempts.current += 1
        retryTimer.current = setTimeout(() => {
          retryTimer.current = null
          void send()
        }, delay)
        notify()
        return
      }
      inflight.current = null
      if (e.status === 422) {
        rejections.current += 1
        const rejected = new Set(Object.keys(e.errors))
        const messages: Partial<Record<GridField, string>> = {}
        for (const field of Object.keys(current.changes) as GridField[]) {
          if (rejected.has(field)) {
            messages[field] = e.errors[field]?.[0] ?? e.message
            // Valeur du serveur rétablie seulement si la rubrique n'a pas changé depuis l'envoi.
            if ((versions.current[field] ?? 0) === (current.versions[field] ?? 0) && !(field in pending.current)) {
              apply({ ...valuesRef.current, [field]: server.current[field] })
            }
          } else if (!(field in pending.current)) {
            // Rubrique valide de la requête refusée : renvoyée (nouvel identifiant), sauf saisie plus récente.
            ;(pending.current as Record<GridField, unknown>)[field] = current.changes[field]
          }
        }
        // `save_id` en conflit : tout le contenu repart avec un nouvel identifiant.
        if (rejected.has('save_id')) Object.assign(pending.current, { ...current.changes, ...pending.current })
        setErrors((prev) => ({ ...prev, ...messages }))
        setStatus('saved')
        callbacks.current.onRejected(snapshot())
        pump()
        return
      }
      closed.current = true
      setStatus('closed')
      refresh()
      notify()
      callbacks.current.onClosed(e, snapshot())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passageId, apply, setErrors])

  const enqueue = useCallback(
    (changes: Changes) => {
      if (closed.current) return
      Object.assign(pending.current, changes)
      pump()
    },
    [pump],
  )

  /** Changement d'une rubrique par un choix (immédiatement mis en file). */
  const set = useCallback(
    <K extends GridField>(field: K, value: GridValues[K]) => {
      if (closed.current) return
      const before = valuesRef.current
      const next = cascade({ ...before, [field]: value })
      const changes: Changes = { [field]: value }
      versions.current[field] = (versions.current[field] ?? 0) + 1
      // Effets automatiques : la valeur locale suit ; une valeur en attente devenue incompatible est remplacée.
      // Un effacement DEMANDÉ est mémorisé même si la dépendance était déjà vide (quatrième vérification
      // T-31, constat 1) : sa version change, donc aucune réponse partie avant ce choix ne la rétablit.
      const clears = (field === 'outcome' && next.opportunity_ids.length === 0) || (field === 'followup_requested' && next.recruiter_id === null)
      for (const dep of ['opportunity_ids', 'recruiter_id'] as const) {
        const cleared = clears && (dep === 'opportunity_ids' ? field === 'outcome' : field === 'followup_requested')
        if (cleared || !sameValue(next[dep], before[dep])) {
          versions.current[dep] = (versions.current[dep] ?? 0) + 1
          if (dep in pending.current) (changes as Record<string, unknown>)[dep] = next[dep]
        }
      }
      setErrors((prev) => {
        const copy = { ...prev }
        delete copy[field]
        return copy
      })
      apply(next)
      enqueue(changes)
    },
    [apply, enqueue, setErrors],
  )

  /** Commentaire : envoyé après une pause de frappe, ou tout de suite par `flushComment`. */
  const setComment = useCallback(
    (text: string) => {
      if (closed.current) return
      versions.current.comment = (versions.current.comment ?? 0) + 1
      apply({ ...valuesRef.current, comment: text })
      if (commentTimer.current) clearTimeout(commentTimer.current)
      commentTimer.current = setTimeout(() => {
        commentTimer.current = null
        enqueue({ comment: valuesRef.current.comment })
      }, COMMENT_DELAY)
      refresh()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apply, enqueue],
  )

  const flushComment = useCallback(() => {
    if (commentTimer.current === null) return
    clearTimeout(commentTimer.current)
    commentTimer.current = null
    enqueue({ comment: valuesRef.current.comment })
  }, [enqueue])

  /**
   * Barrière de finalisation (décision 12) : commentaire envoyé tout de suite, puis attente que tout soit
   * confirmé. Résout `'saved'` si tout est sauvegardé, sinon l'issue de la première difficulté : Terminer
   * ou « Enregistrer les modifications » ne doit alors rien annoncer.
   * `strict` (« Enregistrer les modifications », contre-revue du plan T-32) : un refus encore affiché, reçu
   * AVANT l'appel et non corrigé, fait aussi échouer la barrière ; la file vide ne suffit pas.
   */
  const flush = useCallback(
    ({ strict = false }: { strict?: boolean } = {}): Promise<FlushResult> => {
      flushComment()
      const refusedBefore = rejections.current
      return new Promise((resolve) => {
        const check = () => {
          const idle = inflight.current === null && Object.keys(pending.current).length === 0 && commentTimer.current === null
          // Un refus 422 pendant l'attente fait échouer la finalisation (revue du code T-31, constat 2),
          // même si les autres rubriques sont ensuite enregistrées.
          const result: FlushResult | null = closed.current
            ? 'closed'
            : rejections.current !== refusedBefore
              ? 'rejected'
              : retryTimer.current !== null
                ? 'retrying'
                : idle && strict && Object.keys(errorsRef.current).length > 0
                  ? 'rejected'
                  : idle
                    ? 'saved'
                    : null
          if (result !== null) {
            listeners.current.delete(check)
            resolve(result)
          }
        }
        listeners.current.add(check)
        check()
      })
    },
    [flushComment],
  )

  /**
   * État relu sur le serveur (relecture du passage après un refus, revue du code T-31, constat 3) : il
   * remplace la copie du serveur et les rubriques SANS modification locale en cours (ni en attente, ni en
   * vol, ni commentaire en cours de frappe) ; une saisie plus récente n'est jamais écrasée.
   */
  const reconcile = useCallback(
    (evaluation: Evaluation | null, since: Versions) => {
      const fresh = valuesOf(evaluation)
      const current = inflight.current?.changes ?? {}
      const next = { ...valuesRef.current }
      let changed = false
      const guarded = new Set<GridField>()
      for (const field of Object.keys(fresh) as GridField[]) {
        // Rubrique touchée depuis le lancement de la relecture : la réponse est plus ancienne qu'elle.
        const newer = (versions.current[field] ?? 0) !== (since[field] ?? 0)
        const busyField = field in pending.current || field in current || (field === 'comment' && commentTimer.current !== null)
        if (newer || busyField) guarded.add(field)
      }
      withGroups(guarded)
      for (const field of Object.keys(fresh) as GridField[]) {
        if (guarded.has(field)) continue
        ;(server.current as Record<GridField, unknown>)[field] = fresh[field]
        if (!sameValue(next[field], fresh[field])) {
          ;(next as Record<GridField, unknown>)[field] = fresh[field]
          changed = true
        }
      }
      // Même règle commune que pour les sauvegardes (dépendances alignées sur la suite et l'interrupteur).
      const aligned = cascade(next)
      if (changed || !sameValue(aligned.opportunity_ids, next.opportunity_ids) || aligned.recruiter_id !== next.recruiter_id) apply(aligned)
    },
    [apply],
  )

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (commentTimer.current) clearTimeout(commentTimer.current)
      if (retryTimer.current) clearTimeout(retryTimer.current)
    }
  }, [])

  return { values, status, errors, busy, set, setComment, flushComment, flush, reconcile, snapshot }
}
