import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../lib/api'
import { OUTCOMES_WITH_OPPORTUNITIES, sameValue, valuesOf, type Evaluation, type GridField, type GridValues, type SaveResponse } from './evaluationApi'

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
  ['outcome', 'opportunity_id', 'opportunity_other'],
  ['followup_requested', 'recruiter_id'],
]

/** Groupe de l'opportunité (T-65) : un refus qui le désigne déclenche la règle simple (plan § 3.1). */
const OPPORTUNITY_GROUP: GridField[] = ['outcome', 'opportunity_id', 'opportunity_other']

/** Rubriques de texte libre : envoyées après une pause de frappe. */
type TextField = 'comment' | 'opportunity_other'
const TEXT_FIELDS: TextField[] = ['comment', 'opportunity_other']

/**
 * Resynchronisation du groupe de l'opportunité après un refus (règle simple, décision du 16/12) :
 * `reading` relecture en cours, `failed` relecture en échec, `restored` valeurs enregistrées rétablies.
 */
export type Resync = 'reading' | 'failed' | 'restored' | null

/** Dernier refus 422 : `id` change à chaque refus, même si un autre message est encore affiché (T-67). */
export interface Refusal {
  id: number
  fields: GridField[]
}

/** Étend un ensemble de rubriques protégées à leur couple. */
function withGroups(protectedFields: Set<GridField>): Set<GridField> {
  for (const group of GROUPS) if (group.some((f) => protectedFields.has(f))) group.forEach((f) => protectedFields.add(f))
  return protectedFields
}

const RETRY_DELAYS = [1000, 2000, 4000, 8000, 10000]
const COMMENT_DELAY = 1000

/**
 * Rubriques déclenchant un effet automatique côté serveur (décisions 7 et 8 ; T-65 : la suite emporte
 * l'opportunité, une opportunité autre que « Autre » emporte son texte).
 */
function cascade(values: GridValues, isOther: (id: number | null) => boolean): GridValues {
  const next = { ...values }
  if (!next.outcome || !OUTCOMES_WITH_OPPORTUNITIES.includes(next.outcome)) next.opportunity_id = null
  if (!isOther(next.opportunity_id)) next.opportunity_other = ''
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
  save,
  initial,
  onClosed,
  onRejected,
  onSaved,
  isOther = () => false,
}: {
  /** Envoi d'une sauvegarde : route de l'entreprise, ou de l'administrateur (T-43). */
  save: (saveId: string, changes: Partial<GridValues>) => Promise<SaveResponse>
  initial: Evaluation | null
  /** L'opportunité donnée est-elle « Autre » (ouvre le texte libre) ? */
  isOther?: (id: number | null) => boolean
  /** `since` : versions des rubriques au lancement de la relecture, à rendre à `reconcile`. */
  onClosed: (error: ApiError | null, since: Versions) => void
  onRejected: (since: Versions) => void
  /** Sauvegarde acceptée : évaluation renvoyée par le serveur (libellés des choix confirmés) et contenu envoyé. */
  onSaved?: (evaluation: Evaluation | null, sent: Partial<GridValues>) => void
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
  const [refusal, setRefusal] = useState<Refusal | null>(null)

  const valuesRef = useRef(values)
  const server = useRef<GridValues>(valuesOf(initial))
  const pending = useRef<Changes>({})
  const inflight = useRef<InFlight | null>(null)
  const versions = useRef<Partial<Record<GridField, number>>>({})
  const closed = useRef(false)
  /** Minuteries de frappe des rubriques de texte (commentaire, texte « Autre »). */
  const textTimers = useRef<Partial<Record<TextField, ReturnType<typeof setTimeout>>>>({})
  const typing = (field?: TextField) => (field ? textTimers.current[field] !== undefined : TEXT_FIELDS.some((f) => textTimers.current[f] !== undefined))
  const [resync, setResyncState] = useState<Resync>(null)
  const resyncRef = useRef<Resync>(null)
  const setResync = (value: Resync) => {
    resyncRef.current = value
    setResyncState(value)
  }
  const resyncing = () => resyncRef.current === 'reading' || resyncRef.current === 'failed'
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const attempts = useRef(0)
  /** Nombre de refus 422 reçus : une finalisation échoue si un refus arrive pendant son attente. */
  const rejections = useRef(0)
  const mounted = useRef(true)
  const listeners = useRef(new Set<() => void>())
  const callbacks = useRef({ save, onClosed, onRejected, onSaved, isOther })
  useEffect(() => {
    callbacks.current = { save, onClosed, onRejected, onSaved, isOther }
  })
  /**
   * Règle commune d'alignement. « Autre » est reconnue par le carnet des libellés OU par le marqueur
   * `is_other` de la réponse appliquée (revue du code T-65, constat 2) : le carnet du rendu précédent peut
   * ignorer une option « Autre » désactivée ou pas encore chargée, et le texte enregistré resterait affiché vide.
   */
  const align = (v: GridValues, confirmed?: Evaluation | null) => {
    const otherId = confirmed?.opportunity?.is_other === true ? confirmed.opportunity.id : null
    return cascade(v, (id) => (id !== null && id === otherId) || callbacks.current.isOther(id))
  }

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
    for (const field of TEXT_FIELDS) if (typing(field)) since[field] = -1
    // Effets automatiques d'un choix occupé (décisions 7 et 8, troisième vérification T-31, constat 1) :
    // la suite emporte l'opportunité, l'opportunité emporte son texte, l'interrupteur emporte le recruteur.
    if (since.outcome === -1) since.opportunity_id = -1
    if (since.opportunity_id === -1) since.opportunity_other = -1
    if (since.followup_requested === -1) since.recruiter_id = -1
    return since
  }
  const refresh = () => setBusy(Object.keys(pending.current).length > 0 || inflight.current !== null || typing() || resyncing())

  const apply = useCallback((next: GridValues) => {
    valuesRef.current = next
    setValues(next)
  }, [])

  /** Frappe d'un texte abandonnée (choix qui l'efface, resynchronisation) : rien ne partira de cette frappe. */
  const stopTyping = (field: TextField) => {
    const timer = textTimers.current[field]
    if (timer !== undefined) clearTimeout(timer)
    delete textTimers.current[field]
  }

  /**
   * Règle simple après un refus du groupe de l'opportunité (plan T-65 § 3.1, décision du 16/12) : le groupe ne
   * part plus (file vidée, frappe abandonnée), il reprend tout de suite la dernière valeur confirmée et reste
   * désactivé jusqu'à la relecture, qui impose l'état enregistré (`reconcile`). Abandon toujours annoncé.
   */
  const startResync = () => {
    const restored = { ...valuesRef.current }
    for (const field of OPPORTUNITY_GROUP) {
      delete (pending.current as Record<string, unknown>)[field]
      versions.current[field] = (versions.current[field] ?? 0) + 1
      ;(restored as Record<GridField, unknown>)[field] = server.current[field]
    }
    stopTyping('opportunity_other')
    apply(restored)
    setErrors((prev) => {
      const copy = { ...prev }
      for (const field of OPPORTUNITY_GROUP) delete copy[field]
      return copy
    })
    setResync('reading')
  }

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
      const response = await callbacks.current.save(current.saveId, current.changes)
      if (!mounted.current) return
      inflight.current = null
      callbacks.current.onSaved?.(response.data, current.changes)
      const confirmed = valuesOf(response.data)
      server.current = confirmed
      // Rubriques modifiées localement depuis l'envoi (ou encore en attente) : la saisie locale gagne.
      const next = { ...valuesRef.current }
      const guarded = new Set<GridField>()
      for (const field of Object.keys(confirmed) as GridField[]) {
        const touched = (versions.current[field] ?? 0) !== (current.versions[field] ?? 0)
        const isPending = field in pending.current || ((field === 'comment' || field === 'opportunity_other') && typing(field))
        if (touched || isPending) guarded.add(field)
      }
      withGroups(guarded)
      for (const field of Object.keys(confirmed) as GridField[]) {
        if (!guarded.has(field)) (next as Record<GridField, unknown>)[field] = confirmed[field]
      }
      // Règle commune à toute réponse : les dépendances suivent la suite et l'interrupteur affichés.
      apply(align(next, response.data))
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
        // Règle simple (T-65, décision du 16/12) : seulement si le refus DÉSIGNE un champ du groupe de l'opportunité.
        const groupRefused = OPPORTUNITY_GROUP.some((f) => rejected.has(f))
        const messages: Partial<Record<GridField, string>> = {}
        const keepsClear = (field: GridField) =>
          (field === 'opportunity_id' || field === 'recruiter_id') && current.changes[field] === null && valuesRef.current[field] === null
        for (const field of Object.keys(current.changes) as GridField[]) {
          if (groupRefused && OPPORTUNITY_GROUP.includes(field)) continue
          if (rejected.has(field)) {
            messages[field] = e.errors[field]?.[0] ?? e.message
            // Valeur du serveur rétablie seulement si la rubrique n'a pas changé depuis l'envoi.
            if ((versions.current[field] ?? 0) === (current.versions[field] ?? 0) && !(field in pending.current)) {
              apply({ ...valuesRef.current, [field]: server.current[field] })
            }
          } else if (!(field in pending.current) && ((versions.current[field] ?? 0) === (current.versions[field] ?? 0) || keepsClear(field))) {
            // Rubrique valide de la requête refusée : renvoyée (nouvel identifiant), sauf saisie plus récente —
            // un effacement automatique compte comme une saisie (contre-revue 5 du plan T-65, scénario 2 septies).
            // Exception (contre-revue 2 du code T-65, constat 1) : l'effacement d'une dépendance refusé avec son
            // lot repart tant que l'écran l'affiche toujours vide ; un retour à « Adéquat » ou une réactivation ne
            // le perd plus. Un nouveau choix explicite (valeur non vide, ou en file) garde la priorité.
            ;(pending.current as Record<GridField, unknown>)[field] = current.changes[field]
          }
        }
        // `save_id` en conflit : tout le contenu repart avec un nouvel identifiant.
        if (rejected.has('save_id')) Object.assign(pending.current, { ...current.changes, ...pending.current })
        if (groupRefused) startResync()
        setErrors((prev) => ({ ...prev, ...messages }))
        const refused = Object.keys(messages) as GridField[]
        if (refused.length > 0) setRefusal({ id: rejections.current, fields: refused })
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
  }, [apply, setErrors])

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
      // Groupe de l'opportunité en resynchronisation : aucun choix avant la relecture (règle simple).
      if (resyncing() && OPPORTUNITY_GROUP.includes(field)) return
      if (resyncRef.current === 'restored' && OPPORTUNITY_GROUP.includes(field)) setResync(null)
      const before = valuesRef.current
      const next = align({ ...before, [field]: value })
      const changes: Changes = { [field]: value }
      versions.current[field] = (versions.current[field] ?? 0) + 1
      // Effets automatiques : la valeur locale suit ; une valeur en attente devenue incompatible est remplacée.
      // Un effacement DEMANDÉ est mémorisé même si la dépendance était déjà vide (quatrième vérification
      // T-31, constat 1) : sa version change, donc aucune réponse partie avant ce choix ne la rétablit.
      const clears = (field === 'outcome' && next.opportunity_id === null) || (field === 'followup_requested' && next.recruiter_id === null)
      for (const dep of ['opportunity_id', 'recruiter_id'] as const) {
        const cleared = clears && (dep === 'opportunity_id' ? field === 'outcome' : field === 'followup_requested')
        if (cleared || !sameValue(next[dep], before[dep])) {
          versions.current[dep] = (versions.current[dep] ?? 0) + 1
          // Effacement automatique d'une valeur AFFICHÉE : inscrit dans la file au moment où le parent l'efface
          // (revue du code T-65, constat 1), sinon un retour à la suite (ou à l'interrupteur) avant l'envoi ne
          // laisserait partir que le parent et le serveur garderait l'ancienne valeur. Encore en file, il y reste
          // jusqu'à un nouveau choix. Déjà parti, il n'est PAS répété au retour (contre-revue 1, constat 1) : il
          // effacerait une valeur choisie entre-temps par une autre session ; seule la version change.
          const clearsSomething = cleared && before[dep] !== null
          if (dep in pending.current || clearsSomething) (changes as Record<string, unknown>)[dep] = next[dep]
        }
      }
      // Texte « Autre » (plan T-65 § 3.1, contre-revue 1) : un choix qui quitte « Autre » inscrit TOUJOURS son
      // effacement dans la file — un texte déjà enregistré est effacé même si l'on revient vite à « Autre ».
      if ((field === 'outcome' || field === 'opportunity_id') && callbacks.current.isOther(before.opportunity_id) && !callbacks.current.isOther(next.opportunity_id)) {
        versions.current.opportunity_other = (versions.current.opportunity_other ?? 0) + 1
        stopTyping('opportunity_other')
        changes.opportunity_other = ''
      }
      setErrors((prev) => {
        const copy = { ...prev }
        delete copy[field]
        // Interrupteur touché : le refus d'un recruteur choisi avant n'a plus d'objet (contre-revue 1 de T-67, constat 3).
        if (field === 'followup_requested') delete copy.recruiter_id
        return copy
      })
      apply(next)
      enqueue(changes)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apply, enqueue, setErrors],
  )

  /** Rubrique de texte : envoyée après une pause de frappe, ou tout de suite par `flushComment`. */
  const setText = useCallback(
    (field: TextField, text: string) => {
      if (closed.current) return
      if (field === 'opportunity_other' && resyncing()) return
      versions.current[field] = (versions.current[field] ?? 0) + 1
      apply({ ...valuesRef.current, [field]: text })
      const timer = textTimers.current[field]
      if (timer !== undefined) clearTimeout(timer)
      textTimers.current[field] = setTimeout(() => {
        delete textTimers.current[field]
        enqueue({ [field]: valuesRef.current[field] })
      }, COMMENT_DELAY)
      refresh()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apply, enqueue],
  )
  const setComment = useCallback((text: string) => setText('comment', text), [setText])
  const setOther = useCallback((text: string) => setText('opportunity_other', text), [setText])

  /** Textes en cours de frappe envoyés tout de suite (commentaire et texte « Autre »). */
  const flushComment = useCallback(() => {
    for (const field of TEXT_FIELDS) {
      const timer = textTimers.current[field]
      if (timer === undefined) continue
      clearTimeout(timer)
      delete textTimers.current[field]
      enqueue({ [field]: valuesRef.current[field] })
    }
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
      // Cliqué PENDANT une resynchronisation : attend son issue, puis échoue (l'utilisateur vérifie et recommence).
      const duringResync = resyncing()
      return new Promise((resolve) => {
        const check = () => {
          const idle = inflight.current === null && Object.keys(pending.current).length === 0 && !typing()
          // Un refus 422 pendant l'attente fait échouer la finalisation (revue du code T-31, constat 2),
          // même si les autres rubriques sont ensuite enregistrées.
          const result: FlushResult | null = closed.current
            ? 'closed'
            : resyncRef.current === 'reading'
              ? null
              : rejections.current !== refusedBefore || duringResync || resyncRef.current === 'failed'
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
      // Resynchronisation : le groupe de l'opportunité prend l'état relu, quelles que soient ses versions.
      const forcing = resyncing()
      const guarded = new Set<GridField>()
      for (const field of Object.keys(fresh) as GridField[]) {
        if (forcing && OPPORTUNITY_GROUP.includes(field)) continue
        // Rubrique touchée depuis le lancement de la relecture : la réponse est plus ancienne qu'elle.
        const newer = (versions.current[field] ?? 0) !== (since[field] ?? 0)
        const busyField = field in pending.current || field in current || ((field === 'comment' || field === 'opportunity_other') && typing(field))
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
      const aligned = align(next, evaluation)
      if (changed || aligned.opportunity_id !== next.opportunity_id || aligned.opportunity_other !== next.opportunity_other || aligned.recruiter_id !== next.recruiter_id) apply(aligned)
      if (forcing) {
        for (const field of OPPORTUNITY_GROUP) versions.current[field] = (versions.current[field] ?? 0) + 1
        setResync('restored')
        refresh()
        notify()
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apply],
  )

  /** Relecture demandée en échec pendant une resynchronisation : le groupe reste désactivé, avec « Réessayer ». */
  const failResync = useCallback(() => {
    if (resyncRef.current !== 'reading') return
    setResync('failed')
    refresh()
    notify()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** « Réessayer » : nouvelle relecture du passage. */
  const retryResync = useCallback(() => {
    if (resyncRef.current !== 'failed') return
    setResync('reading')
    refresh()
    callbacks.current.onRejected(snapshot())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      for (const field of TEXT_FIELDS) stopTyping(field)
      if (retryTimer.current) clearTimeout(retryTimer.current)
    }
  }, [])

  return { values, status, errors, refusal, busy, resync, set, setComment, setOther, flushComment, flush, reconcile, snapshot, failResync, retryResync }
}
