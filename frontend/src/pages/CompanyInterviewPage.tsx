import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useBlocker, useLocation, useNavigate, useParams } from 'react-router'
import { CvCard } from '../companies/CompanyLearnerSheet'
import EvaluationGrid from '../companies/EvaluationGrid'
import { EMPTY_LABELS, evaluationOptionsKey, labelsOf, mergeLabels, useEvaluationOptions, valuesOf, type SavedLabels } from '../companies/evaluationApi'
import { useEvaluationAutosave, type FlushResult, type Versions } from '../companies/useEvaluationAutosave'
import { cancelPassage, finishPassage, hhmm, invalidateAfterPassage, invalidatePassageLists, listUrlFrom, passageKey, usePassage, type Passage } from '../companies/passagesApi'
import { AlertGlyph, ArrowLeftGlyph, Avatar, CheckGlyph, ClockGlyph, EmptyState, MailGlyph, PencilGlyph, Spinner, XGlyph } from '../companies/ui'
import { ApiError } from '../lib/api'
import { onLayerEscape, pushLayer, removeLayer } from '../lib/modalLayers'

/** Titre selon le mode (plan T-32 v1.2, § 3.1) : le jour J, « Évalué » s'ouvre en « Modifier l'évaluation ». */
function titleOf(p: Passage): string {
  if (p.status === 'annule') return 'Passage annulé'
  if (!p.can_write) return 'Évaluation'
  return p.status === 'evalue' ? 'Modifier l’évaluation' : 'Entretien en cours'
}

/**
 * Écran « Entretien en cours » (ENT-04 ; maquettes entreprise-05 et entreprise-ordi-03 ; plan T-30 v1.3,
 * § 3.2 ; plan T-31 v1.2, § 3), aussi « Modifier l'évaluation » d'un passage « Évalué » le jour J et lecture
 * après le jour J (ENT-06, maquette entreprise-06 ; plan T-32 v1.2). Le passage existe déjà côté serveur : cet écran ne fait que le LIRE (jamais
 * de nouveau démarrage au rechargement ou au retour arrière), l'évaluer, le terminer ou l'annuler.
 * Ordinateur : CV TOUJOURS visible à gauche (largeur réglable), grille à droite ; téléphone : bascule
 * « CV | Évaluation » (validé le 04/12 : le premier contact se fait CV en main). Écran allégé le 22/12 (T-67) :
 * décision toujours visible, détails repliés, annulation dans le menu « … ».
 */
export default function CompanyInterviewPage() {
  const { id } = useParams()
  const passageId = Number(id)
  const valid = Number.isInteger(passageId) && passageId > 0
  return valid ? <Interview key={passageId} passageId={passageId} /> : <Missing />
}

const errorText = (error: unknown) => (error instanceof ApiError ? error.message : 'Une erreur est survenue.')

function Interview({ passageId }: { passageId: number }) {
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const listUrl = listUrlFrom(location.state)
  const passage = usePassage(passageId)

  const [action, setAction] = useState<'finish' | 'cancel' | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  /**
   * État non vérifié après un Terminer / Annuler incertain dont la relecture a échoué (revue T-30) : seul
   * ce cas remplace l'écran par « non chargé ». Une autre relecture en échec garde la grille et ses choix.
   * La grille est alors MASQUÉE, jamais démontée : sa file de sauvegarde et la saisie en attente restent
   * (revue du code T-67, constat 1). Message de l'échec, ou `null` : seule une LECTURE réussie du passage lève cet
   * état, jamais une sauvegarde acceptée (réponse tardive ou rejouée d'un passage annulé ; contre-revue 1, constat 1).
   */
  const [unverified, setUnverified] = useState<string | null>(null)
  /** Reprise par la grille de la prochaine lecture réussie, après une relecture de récupération en échec. */
  const recover = useRef<(() => (evaluation: Passage['evaluation']) => void) | undefined>(undefined)
  const refetch = async () => {
    const result = await passage.refetch()
    if (mounted.current) setUnverified((current) => (current === null || result.isSuccess ? null : errorText(result.error)))
    return result
  }
  const reading = useRef(false)
  const retryRead = async () => {
    if (reading.current) return
    reading.current = true
    const reconcile = recover.current?.()
    const result = await refetch()
    reading.current = false
    if (result.isSuccess && result.data && mounted.current) reconcile?.(result.data.evaluation)
  }
  const busy = useRef(false)
  // Départ voulu (après Terminer ou Annuler réussi) : jamais bloqué par la confirmation de départ.
  const leaving = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const back = (notice?: string) => navigate(listUrl, { replace: true, state: notice ? { passageNotice: notice } : undefined })
  /** Départ voulu après une issue confirmée : jamais retenu par la confirmation de départ. */
  const leave = (notice: string) => {
    leaving.current = true
    back(notice)
  }

  /**
   * `prepareReread` : appelé au LANCEMENT de la relecture de récupération ; rend la fonction qui reprend
   * l'évaluation relue dans la grille, avec l'instantané pris à ce moment (revue du code T-32, constat 1).
   */
  const write = async (kind: 'finish' | 'cancel', p: Passage, prepareReread?: () => (evaluation: Passage['evaluation']) => void) => {
    if (busy.current) return
    busy.current = true
    setAction(kind)
    setMessage(null)
    try {
      const result = await (kind === 'finish' ? finishPassage(p.id) : cancelPassage(p.id))
      invalidateAfterPassage(queryClient, p.learner.id, result)
      if (!mounted.current) return
      const name = `${p.learner.first_name} ${p.learner.last_name}`
      leaving.current = true
      back(kind === 'finish' ? `Entretien avec ${name} terminé.` : `Passage avec ${name} annulé : il ne compte plus.`)
    } catch (error) {
      invalidateAfterPassage(queryClient, p.learner.id)
      if (!mounted.current) return
      const e = error instanceof ApiError ? error : null
      // Issue incertaine ou refus : l'état réel est relu AVANT d'être annoncé, commandes bloquées
      // pendant la relecture (revue du code T-30, constat 2). Relecture en échec : l'écran passe à
      // l'état « non chargé » avec Réessayer, jamais un ancien état présenté comme vérifié.
      setConfirming(false)
      setChecking(true)
      setMessage(null)
      const reconcile = prepareReread?.()
      const reread = await passage.refetch()
      if (!mounted.current) return
      setChecking(false)
      if (reread.isSuccess && reread.data) reconcile?.(reread.data.evaluation)
      if (reread.isError) {
        recover.current = prepareReread
        setUnverified(errorText(reread.error))
        setMessage(null)
      }
      else if (e?.status === 409 && e.code === 'passage_closed') setMessage('Les entretiens de cet événement sont fermés : ce passage est désormais en lecture seule.')
      else if (e?.status === 409 && e.code === 'passage_cancelled') setMessage('Ce passage a été annulé entre-temps.')
      else if (e?.status === 404) setMessage(null)
      else setMessage('La demande n’a pas pu être confirmée. L’état ci-dessous vient d’être relu : vérifiez-le avant de réessayer.')
    } finally {
      busy.current = false
      if (mounted.current) setAction(null)
    }
  }

  const header = (title: string) => (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => back()}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 active:scale-[0.98]"
      >
        <ArrowLeftGlyph className="h-4 w-4" />
        {/* Retour vers l'écran d'origine (T-33) : « Mes passages », accueil ou « Apprenants ». */}
        {listUrl.startsWith('/entreprise/passages') ? 'Mes passages' : listUrl.startsWith('/entreprise/apprenants') ? 'Apprenants' : 'Accueil'}
      </button>
      <h1 className="text-lg font-bold text-slate-900 sm:text-xl">{title}</h1>
    </div>
  )

  if (passage.error instanceof ApiError && passage.error.status === 404) {
    return (
      <section className="space-y-4">
        {header('Entretien')}
        <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="Passage introuvable">
          <p role="alert" className="text-sm text-slate-600">
            Ce passage n’existe pas ou n’est plus accessible.
          </p>
          <button type="button" onClick={() => back()} className="min-h-10 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">
            Retour aux apprenants
          </button>
        </EmptyState>
      </section>
    )
  }
  if (passage.isPending) {
    return (
      <section className="space-y-4" role="status" aria-label="Chargement de l’entretien…">
        {header('Entretien')}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="order-2 h-80 rounded-2xl bg-slate-100 motion-safe:animate-pulse lg:order-1" />
          <div className="order-1 space-y-3 lg:order-2">
            <div className="h-28 rounded-2xl bg-slate-100 motion-safe:animate-pulse" />
            <div className="h-20 rounded-2xl bg-slate-100 motion-safe:animate-pulse" />
          </div>
        </div>
      </section>
    )
  }
  const hidden = unverified !== null || !passage.data

  return (
    <>
      {hidden && (
        <section className="space-y-4">
          {header('Entretien')}
          <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="L’entretien n’a pas pu être chargé." tone="error">
            <p role="alert" className="text-sm text-red-800">
              {unverified ?? errorText(passage.error)}
              {passage.data && ' Votre saisie est gardée tant que vous restez sur cet écran.'}
            </p>
            <button
              type="button"
              disabled={passage.isFetching}
              onClick={() => void retryRead()}
              className="min-h-10 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {passage.isFetching ? 'Vérification…' : 'Réessayer'}
            </button>
          </EmptyState>
        </section>
      )}
      {passage.data && (
        <div hidden={hidden}>
          <Body
            passage={passage.data}
            header={header}
            write={write}
            leave={leave}
            action={action}
            confirming={confirming}
            setConfirming={setConfirming}
            checking={checking}
            message={message}
            setMessage={setMessage}
            isLeaving={() => leaving.current}
            refetch={refetch}
            onSaveAccepted={() => {
              if (unverified !== null) void retryRead()
            }}
            fetching={passage.isFetching}
            updatedAt={passage.dataUpdatedAt}
          />
        </div>
      )}
    </>
  )
}

/** Largeur du CV sur ordinateur (pourcentage), mémorisée sur l'appareil. */
const CV_WIDTH_KEY = 'jobdating.entretien.cv'
const CV_MIN = 30
const CV_MAX = 65

function readCvWidth(): number {
  try {
    const value = Number(localStorage.getItem(CV_WIDTH_KEY))
    return Number.isFinite(value) && value >= CV_MIN && value <= CV_MAX ? value : 45
  } catch {
    return 45
  }
}

const CLOSED_MESSAGES: Record<string, string> = {
  passage_closed: 'Les entretiens de cet événement sont fermés : la grille est désormais en lecture seule.',
  passage_cancelled: 'Ce passage a été annulé entre-temps.',
}

/** Raison d'une fermeture définitive de la sauvegarde (409 métier, 404). */
function closedReason(error: ApiError | null): string {
  if (error?.status === 404) return 'Ce passage n’est plus accessible : la grille est en lecture seule.'
  return (error?.code ? CLOSED_MESSAGES[error.code] : undefined) ?? error?.message ?? 'La sauvegarde est arrêtée : la grille est en lecture seule.'
}

function Body({
  passage: p,
  header,
  write,
  leave,
  action,
  confirming,
  setConfirming,
  checking,
  message,
  setMessage,
  isLeaving,
  refetch,
  onSaveAccepted,
  fetching,
  updatedAt,
}: {
  passage: Passage
  header: (title: string) => ReactNode
  write: (kind: 'finish' | 'cancel', p: Passage, prepareReread?: () => (evaluation: Passage['evaluation']) => void) => Promise<void>
  leave: (notice: string) => void
  action: 'finish' | 'cancel' | null
  confirming: boolean
  setConfirming: (v: boolean) => void
  checking: boolean
  message: string | null
  setMessage: (m: string | null) => void
  isLeaving: () => boolean
  refetch: () => Promise<{ data?: Passage; isSuccess: boolean }>
  /** Sauvegarde acceptée : le serveur répond de nouveau, l'état incertain du passage peut être relu. */
  onSaveAccepted: () => void
  /** Lecture du passage en cours, et heure des dernières données (ouverture depuis une copie en cache). */
  fetching: boolean
  updatedAt: number
}) {
  const queryClient = useQueryClient()
  const l = p.learner
  const name = `${l.first_name} ${l.last_name}`
  // « Évalué » reste modifiable le jour J (T-32, décision 4) : même grille, même sauvegarde automatique.
  const writable = p.can_write && p.status !== 'annule'
  const editable = writable
  const editing = writable && p.status === 'evalue'
  const options = useEvaluationOptions(p.status !== 'annule')
  const [finalizing, setFinalizing] = useState(false)
  /**
   * Raison d'une fermeture définitive (fin du jour J, annulation ailleurs, 404), gardée À PART : ni l'échec
   * d'une relecture, ni celui d'une finalisation ne la remplacent (revue du plan T-32, constat 1).
   */
  const [closedNotice, setClosedNotice] = useState<string | null>(null)
  /** Avertissement d'une relecture demandée en échec : s'ajoute aux autres messages, sans les remplacer. */
  const [rereadNotice, setRereadNotice] = useState<string | null>(null)
  const [mobileView, setMobileView] = useState<'cv' | 'grille'>('grille')
  const [cvWidth, setCvWidth] = useState(readCvWidth)
  // Carnet des libellés des valeurs choisies : une relecture (CV compris) n'en retire jamais un élément.
  const [labels, setLabels] = useState<SavedLabels>(() => mergeLabels(EMPTY_LABELS, labelsOf(p.evaluation)))
  const [labelsFrom, setLabelsFrom] = useState(p.evaluation)
  if (labelsFrom !== p.evaluation) {
    setLabelsFrom(p.evaluation)
    setLabels((book) => mergeLabels(book, labelsOf(p.evaluation)))
  }
  // … et par les valeurs proposées : tout libellé vu dans les options est connu avant même la sauvegarde.
  // Départ à `undefined` : des options DÉJÀ en mémoire à l'ouverture (réouverture de l'écran) sont reprises
  // aussi. Sans elles, « Autre » n'était pas reconnue (`is_other`) et une réponse arrivée entre la frappe et
  // l'enregistrement vidait son texte avant l'envoi (échec intermittent de l'e2e, 18/12).
  const [optionsFrom, setOptionsFrom] = useState<typeof options.data>(undefined)
  if (optionsFrom !== options.data) {
    setOptionsFrom(options.data)
    if (options.data) {
      const o = options.data
      setLabels((book) => mergeLabels(book, { opportunities: o.opportunities, strengths: o.strengths, improvements: o.improvements }))
    }
  }

  /**
   * Relecture DEMANDÉE par la grille (refus, fermeture) : seule SA réponse est réconciliée, avec l'instantané
   * pris à son lancement (vérification du code T-31). Les autres relectures du passage (CV) ne touchent
   * jamais la grille.
   */
  const reread = (since: Versions) => {
    void refetch().then((result) => {
      if (result.isSuccess && result.data) {
        autosaveRef.current?.reconcile(result.data.evaluation, since)
        setRereadNotice(null)
      }
      // Relecture en échec : la grille et ses choix restent, l'utilisateur est prévenu ; une resynchronisation
      // du groupe de l'opportunité reste en attente, avec « Réessayer » (T-65).
      else {
        setRereadNotice('L’état du passage n’a pas pu être relu : les choix affichés n’ont peut-être pas tous été vérifiés.')
        autosaveRef.current?.failResync()
      }
    })
  }
  const autosaveRef = useRef<ReturnType<typeof useEvaluationAutosave> | null>(null)
  const autosave = useEvaluationAutosave({
    passageId: p.id,
    initial: p.evaluation,
    onClosed: (error, since) => {
      setClosedNotice(closedReason(error))
      reread(since)
    },
    // Carnet des libellés : nourri aussi par chaque sauvegarde acceptée (troisième vérification T-31, constat 2).
    // Copie du passage en cache tenue à jour par chaque sauvegarde acceptée (revue du code T-32, constat 1) :
    // une réouverture montre les valeurs confirmées même si la relecture qui suit a échoué.
    onSaved: (evaluation, sent) => {
      setLabels((book) => mergeLabels(book, labelsOf(evaluation)))
      // Recruteur choisi et confirmé : le dernier recruteur a pu changer côté serveur (décision 13). Les options
      // sont RELUES (contre-revue 1, constat 2) plutôt que déduites de la réponse, qui peut être plus ancienne
      // qu'une préférence déjà relue ou rejouée (`replayed`) (contre-revue 2, constat 2). Fenêtre de la
      // relecture : E-16.
      const chosen = sent.recruiter_id ?? null
      if (chosen !== null && evaluation?.recruiter?.id === chosen) void queryClient.invalidateQueries({ queryKey: evaluationOptionsKey })
      queryClient.setQueryData<Passage>(passageKey(p.id), (old) => (old ? { ...old, evaluation } : old))
      onSaveAccepted()
      // « Mes passages » et résumé (T-33) : suite envisagée affichée dans la liste. La grille n'en dépend pas.
      invalidatePassageLists(queryClient)
    },
    onRejected: (since) => {
      void queryClient.invalidateQueries({ queryKey: evaluationOptionsKey })
      reread(since)
    },
    // « Autre » reconnue par le serveur (`is_other`), d'après le carnet des libellés (options comprises).
    isOther: (id) => id !== null && labels.opportunities.some((o) => o.id === id && o.is_other === true),
  })
  useEffect(() => {
    autosaveRef.current = autosave
  })

  /**
   * Ouverture sur une copie en cache pendant qu'une lecture est en cours : sa réponse est reprise UNE fois
   * par la grille, avec l'instantané pris à l'ouverture (rubriques touchées depuis protégées). Les autres
   * relectures passives (CV) ne touchent toujours pas la grille.
   */
  const firstRead = useRef<{ at: number; since: Versions | null } | null>(fetching ? { at: updatedAt, since: null } : null)
  useEffect(() => {
    if (firstRead.current) firstRead.current.since = autosave.snapshot()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const pending = firstRead.current
    if (!pending || fetching) return
    firstRead.current = null
    if (updatedAt !== pending.at && pending.since) autosave.reconcile(p.evaluation, pending.since)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetching, updatedAt])
  const unsaved = editable && autosave.busy

  // Départ avec des choix non confirmés (décision 12) : routeur (bouton, menu, retour) et onglet.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => unsaved && !isLeaving() && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (blocker.state === 'blocked' && !unsaved) blocker.proceed()
  }, [blocker, unsaved])
  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  const saveWidth = (value: number) => {
    const next = Math.min(CV_MAX, Math.max(CV_MIN, Math.round(value)))
    setCvWidth(next)
    try {
      localStorage.setItem(CV_WIDTH_KEY, String(next))
    } catch {
      // Stockage indisponible : largeur gardée jusqu'au rechargement.
    }
  }
  const container = useRef<HTMLDivElement>(null)
  const drag = (e: React.PointerEvent) => {
    const box = container.current?.getBoundingClientRect()
    if (!box) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => saveWidth(((ev.clientX - box.left) / box.width) * 100)
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  /**
   * Message « choix refusé » d'une finalisation : retiré dès que plus aucun refus n'est affiché sous les
   * rubriques (recette du 05/12 : il restait visible après la correction, jusqu'au clic suivant).
   * `seen` : un refus a bien été affiché depuis ce message ; sans cela, rien n'est retiré.
   */
  const refusal = useRef<{ seen: boolean } | null>(null)
  const hasErrors = Object.keys(autosave.errors).length > 0
  useEffect(() => {
    const current = refusal.current
    if (!current) return
    if (hasErrors) current.seen = true
    else if (current.seen) {
      refusal.current = null
      setMessage(null)
    }
    // `message` : relu après l'affichage du message, quand le refus est arrivé pendant l'attente.
  }, [hasErrors, message, setMessage])

  /** Message d'une finalisation qui n'a pas abouti ; fermeture : la raison déjà affichée suffit. */
  const failure = (result: Exclude<FlushResult, 'saved'>, what: string): string | null => {
    refusal.current = result === 'rejected' ? { seen: false } : null
    if (result === 'closed') return null
    if (result === 'rejected') return `Un choix a été refusé : ${what}. Corrigez-le ou choisissez une autre valeur.`
    return `Des choix ne sont pas encore sauvegardés : ${what}. Réessayez dans un instant.`
  }

  /** Finalisation : tout ce qui est saisi est confirmé AVANT d'envoyer Terminer. */
  const finish = async () => {
    if (finalizing || action) return
    setFinalizing(true)
    setMessage(null)
    const result = await autosave.flush()
    if (result !== 'saved') {
      setFinalizing(false)
      setMessage(failure(result, 'l’entretien n’a pas été terminé'))
      return
    }
    await write('finish', p, prepareReread)
    setFinalizing(false)
  }

  /** Relecture de récupération de Terminer / Annuler : reprise par la grille avec son instantané. */
  const prepareReread = () => {
    const since = autosave.snapshot()
    return (evaluation: Passage['evaluation']) => autosaveRef.current?.reconcile(evaluation, since)
  }

  /**
   * « Enregistrer les modifications » (T-32, décisions 1 et 8) : même barrière que Terminer, en mode strict,
   * SANS appel `finish` (statut et heure de fin inchangés). Rien en attente et aucun refus affiché : retour
   * direct, chaque choix ayant déjà été confirmé par le serveur.
   */
  const saveChanges = async () => {
    if (finalizing || action) return
    setFinalizing(true)
    setMessage(null)
    const result = await autosave.flush({ strict: true })
    setFinalizing(false)
    if (result !== 'saved') {
      setMessage(failure(result, 'les modifications n’ont pas toutes été enregistrées'))
      return
    }
    // Caches relus (passage, liste, fiche) : la réouverture montre les valeurs confirmées, jamais une copie ancienne.
    void queryClient.invalidateQueries({ queryKey: passageKey(p.id) })
    invalidateAfterPassage(queryClient, l.id)
    leave(`Évaluation de ${name} enregistrée.`)
  }

  const pending = action !== null || finalizing
  /** « Garder le passage » : le focus revient sur le menu « … ». */
  const [kept, setKept] = useState(false)
  const keep = () => {
    setKept(true)
    setConfirming(false)
  }
  const values = editable ? autosave.values : valuesOf(p.evaluation)

  const identity = (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <Avatar id={l.id} first={l.first_name} last={l.last_name} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <h2 className="break-words font-bold text-slate-900">{name}</h2>
          {p.number !== null && <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-800 ring-1 ring-indigo-100">Passage n° {p.number}</span>}
        </div>
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-slate-600">
          <span>
            {l.filiere.label} · {l.campus.label}
          </span>
          {l.email && (
            <span className="inline-flex items-center gap-1 break-all text-slate-500">
              <MailGlyph className="h-3.5 w-3.5 shrink-0" />
              {l.email}
            </span>
          )}
        </p>
      </div>
    </div>
  )

  return (
    <section className={`space-y-3 ${writable ? 'pb-44 md:pb-0' : ''}`}>
      {header(titleOf(p))}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200">{identity}</div>
      {checking && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">
          <Spinner className="h-4 w-4 shrink-0" />
          Vérification de l’état du passage…
        </p>
      )}
      {closedNotice && (
        <p role="alert" className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertGlyph className="h-4 w-4 shrink-0" />
          {closedNotice}
        </p>
      )}
      {[message, rereadNotice].map(
        (text) =>
          text && (
            <p key={text} role="alert" className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
              <AlertGlyph className="h-4 w-4 shrink-0" />
              {text}
            </p>
          ),
      )}
      {editing ? <EditBanner passage={p} /> : p.status !== 'a_evaluer' && <StatusBanner passage={p} />}
      {!p.can_write && p.status !== 'annule' && (
        <p className="flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">
          <ClockGlyph className="h-4 w-4 shrink-0" />
          Les modifications ne sont plus possibles après le jour de l’événement.
        </p>
      )}

      {p.status !== 'annule' && (
        <>
          {/* Clavier du téléphone ouvert (`useKeyboardArea`) : seule la décision reste fixe. */}
          <div className="sticky top-[var(--haut-visible,0px)] z-20 bg-slate-100 pb-1 pt-1 in-data-clavier:static lg:hidden">
            <div role="group" aria-label="Affichage" className="grid grid-cols-2 rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-200">
              {(['cv', 'grille'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={mobileView === v}
                  onClick={() => setMobileView(v)}
                  className={`min-h-9 cursor-pointer rounded-full text-sm font-semibold transition ${mobileView === v ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}
                >
                  {v === 'cv' ? 'CV' : 'Évaluation'}
                </button>
              ))}
            </div>
          </div>

          <div ref={container} className="lg:flex lg:h-[calc(100vh-11.5rem)] lg:min-h-[32rem] lg:gap-0" style={{ ['--cv' as string]: `${cvWidth}%` }}>
            <div className={`relative min-w-0 lg:block lg:h-full lg:w-[var(--cv)] lg:shrink-0 lg:overflow-y-auto lg:pr-2 ${mobileView === 'cv' ? 'block' : 'hidden'}`}>
              <CvCard learner={l} onOutdated={() => void queryClient.invalidateQueries({ queryKey: passageKey(p.id) })} />
            </div>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Largeur du CV"
              aria-valuemin={CV_MIN}
              aria-valuemax={CV_MAX}
              aria-valuenow={cvWidth}
              tabIndex={0}
              onPointerDown={drag}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') saveWidth(cvWidth - 5)
                if (e.key === 'ArrowRight') saveWidth(cvWidth + 5)
              }}
              className="group hidden w-3 shrink-0 cursor-col-resize items-center justify-center focus-visible:outline-none lg:flex"
            >
              <span className="h-12 w-1 rounded-full bg-slate-300 transition group-hover:bg-indigo-400 group-focus-visible:bg-indigo-600" />
            </div>
            <div className={`relative min-w-0 flex-1 space-y-3 lg:block lg:h-full lg:overflow-y-auto lg:pl-2 ${mobileView === 'grille' ? 'block' : 'hidden'}`}>
              <EvaluationGrid
                values={values}
                errors={editable ? autosave.errors : {}}
                options={options.data}
                optionsState={options.data ? (options.isError ? 'stale' : 'ready') : options.isError ? 'error' : 'loading'}
                onRetryOptions={() => void options.refetch()}
                refusal={autosave.refusal}
                saved={labels}
                savedRecruiter={p.evaluation?.recruiter ?? null}
                status={autosave.status}
                disabled={!editable || pending || autosave.status === 'closed'}
                set={autosave.set}
                setComment={autosave.setComment}
                setOther={autosave.setOther}
                resync={editable ? autosave.resync : null}
                onRetryResync={autosave.retryResync}
                flushComment={autosave.flushComment}
                readOnly={!editable}
              />
              {writable && (
                // Au-dessus de la navigation du téléphone ; dès que le menu est à gauche (tablette), dans la colonne.
                // Écran très bas (clavier du téléphone ouvert, téléphone couché) : à sa place dans la page, pour laisser voir le champ.
                <div className="fixed inset-x-0 bottom-16 z-20 space-y-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur max-md:in-data-clavier:static max-md:[@media(max-height:500px)]:static md:sticky md:bottom-0 md:rounded-2xl md:border md:shadow-sm">
                  {confirming ? (
                    <div
                      role="alertdialog"
                      aria-labelledby="annuler-passage-titre"
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' && !pending) keep()
                      }}
                      className="space-y-3 rounded-xl bg-red-50 p-4 text-red-900 ring-1 ring-red-200"
                    >
                      <p id="annuler-passage-titre" className="font-semibold">
                        Annuler ce passage ?
                      </p>
                      <p className="text-sm">Le passage sera annulé définitivement et ne comptera plus dans les statistiques.</p>
                      <div className="flex flex-wrap gap-2 *:grow">
                        <ActionButton tone="neutral" disabled={pending} onClick={keep} autoFocus>
                          Garder le passage
                        </ActionButton>
                        <ActionButton
                          tone="danger"
                          disabled={pending}
                          // La protection de départ reste active pendant l'envoi : `write` ne la lève qu'après
                          // une annulation RÉUSSIE (revue du code T-31, constat 5).
                          onClick={() => void write('cancel', p, prepareReread)}
                        >
                          {action === 'cancel' ? <Spinner className="h-4 w-4" /> : <XGlyph className="h-4 w-4" />}
                          Confirmer l’annulation
                        </ActionButton>
                      </div>
                    </div>
                  ) : (
                    // Une ligne, même sur téléphone ; l'annulation est dans le menu « … » (T-67).
                    <div className="flex gap-2">
                      {p.status === 'a_evaluer' && (
                        <ActionButton tone="primary" disabled={pending || autosave.status === 'closed'} onClick={() => void finish()} grow>
                          {pending && action !== 'cancel' ? <Spinner className="h-4 w-4" /> : <CheckGlyph className="h-4 w-4" />}
                          {finalizing && !action ? 'Sauvegarde des choix…' : action === 'finish' ? 'Enregistrement…' : 'Terminer l’entretien'}
                        </ActionButton>
                      )}
                      {editing && (
                        <ActionButton tone="primary" disabled={pending || autosave.status === 'closed'} onClick={() => void saveChanges()} grow label="Enregistrer les modifications">
                          {finalizing ? <Spinner className="h-4 w-4" /> : <CheckGlyph className="h-4 w-4" />}
                          {/* Libellé complet seulement si la colonne est assez large (nom accessible complet partout). */}
                          <span className="xl:hidden">{finalizing ? 'Sauvegarde…' : 'Enregistrer'}</span>
                          <span className="hidden xl:inline">{finalizing ? 'Sauvegarde des choix…' : 'Enregistrer les modifications'}</span>
                        </ActionButton>
                      )}
                      <MoreActions
                        disabled={pending}
                        autoFocus={kept}
                        onCancel={() => {
                          setKept(false)
                          setConfirming(true)
                        }}
                      />
                    </div>
                  )}
                  {p.status === 'a_evaluer' && !confirming && (
                    <div className="hidden space-y-0.5 text-xs text-slate-500 sm:block">
                      <p>Il est déjà compté dans les statistiques, même si l’évaluation reste vide.</p>
                      <p>Chaque choix est sauvegardé automatiquement. Si vous quittez l’écran sans terminer, le passage reste « À évaluer ».</p>
                    </div>
                  )}
                  {editing && !confirming && <p className="hidden text-xs text-slate-500 sm:block">Chaque choix est sauvegardé automatiquement.</p>}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {blocker.state === 'blocked' && <LeaveDialog onStay={() => blocker.reset?.()} onLeave={() => blocker.proceed?.()} />}
    </section>
  )
}

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * Confirmation de départ (décision 12), vraie fenêtre modale (revue du code T-31, constat 6) : reste de la
 * page inerte, Tab et Maj+Tab gardés dans la fenêtre, Échap = Rester, focus rendu à l'élément d'origine.
 */
function LeaveDialog({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const stayRef = useRef(onStay)
  useEffect(() => {
    stayRef.current = onStay
  })
  useEffect(() => {
    const origin = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const host = box.current
    const others = [...document.body.children].filter((el): el is HTMLElement => el !== host && el instanceof HTMLElement && !el.inert)
    others.forEach((el) => {
      el.inert = true
    })
    host?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    // Couche de la pile commune (contre-revue du code T-31, constat 2) : seule la couche du dessus traite
    // Échap ; le plein écran du CV, en dessous, reste ouvert.
    const layer = pushLayer('confirmation-depart')
    const escape = onLayerEscape(layer, () => stayRef.current())
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('keydown', escape)
      removeLayer(layer)
      others.forEach((el) => {
        el.inert = false
      })
      if (origin?.isConnected) origin.focus()
    }
  }, [])
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !box.current) return
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }
  return createPortal(
    <div ref={box} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onKeyDown={trap}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="quitter-titre" aria-describedby="quitter-texte" className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl">
        <p id="quitter-titre" className="font-bold text-slate-900">
          Des choix ne sont pas encore sauvegardés.
        </p>
        <p id="quitter-texte" className="text-sm text-slate-600">
          Si vous quittez maintenant, ils seront perdus. La sauvegarde continue tant que vous restez sur l’écran.
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onLeave} className="min-h-10 cursor-pointer rounded-xl border border-slate-300 px-4 font-semibold text-slate-700 hover:bg-slate-50">
            Quitter quand même
          </button>
          <button type="button" data-autofocus onClick={onStay} className="min-h-10 cursor-pointer rounded-xl bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700">
            Rester
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** Bandeau du mode « Modifier l'évaluation » (maquette entreprise-06). */
function EditBanner({ passage: p }: { passage: Passage }) {
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl bg-indigo-50 p-4 ring-1 ring-indigo-200">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700">
        <PencilGlyph className="h-5 w-5" />
      </span>
      <div>
        <p className="font-bold text-indigo-900">Passage du {hhmm(p.started_at)} · évalué</p>
        <p className="text-sm text-indigo-800">Vous modifiez l’évaluation de ce passage. L’apprenant, l’heure et l’événement ne changent pas. Chaque modification est tracée.</p>
      </div>
    </div>
  )
}

function StatusBanner({ passage: p }: { passage: Passage }) {
  if (p.status === 'annule') {
    return (
      <div role="status" className="flex items-start gap-3 rounded-2xl bg-red-50 p-4 ring-1 ring-red-200">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700">
          <XGlyph className="h-5 w-5" />
        </span>
        <div>
          <p className="font-bold text-red-900">Ce passage a été annulé</p>
          <p className="text-sm text-red-800">Il ne compte plus dans les statistiques.</p>
        </div>
      </div>
    )
  }
  const done = p.status === 'evalue'
  return (
    <div role="status" className={`flex items-start gap-3 rounded-2xl p-4 ring-1 ${done ? 'bg-indigo-50 ring-indigo-200' : 'bg-emerald-50 ring-emerald-200'}`}>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${done ? 'bg-indigo-100 text-indigo-700' : 'bg-emerald-100 text-emerald-700'}`}>
        <CheckGlyph className="h-5 w-5" />
      </span>
      <div>
        <p className={`font-bold ${done ? 'text-indigo-900' : 'text-emerald-900'}`}>
          {done && p.ended_at ? `Entretien terminé à ${hhmm(p.ended_at)}` : `Passage enregistré à ${hhmm(p.started_at)}`}
        </p>
        <p className={`text-sm ${done ? 'text-indigo-800' : 'text-emerald-800'}`}>
          {done ? `Commencé à ${hhmm(p.started_at)}. Il compte dans les statistiques.` : 'Il est déjà compté dans les statistiques, même si l’évaluation reste vide.'}
        </p>
      </div>
    </div>
  )
}

const TONES = {
  primary: 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700 focus-visible:ring-indigo-200',
  danger: 'bg-red-700 text-white hover:bg-red-800 focus-visible:ring-red-200',
  outlineDanger: 'border border-red-300 bg-white text-red-700 hover:bg-red-50 focus-visible:ring-red-100',
  neutral: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 focus-visible:ring-indigo-200',
} as const

function ActionButton({ tone, disabled, onClick, children, grow = true, label, autoFocus }: { tone: keyof typeof TONES; disabled: boolean; onClick: () => void; children: ReactNode; grow?: boolean; label?: string; autoFocus?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      autoFocus={autoFocus}
      aria-label={label}
      className={`inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 font-bold ${grow ? 'flex-1' : 'w-auto shrink-0'} transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100 ${TONES[tone]}`}
    >
      {children}
    </button>
  )
}

/** Menu « … » de la barre du bas (T-67) : la seule action rare de l'écran, toujours suivie d'une confirmation. */
function MoreActions({ disabled, autoFocus, onCancel }: { disabled: boolean; autoFocus: boolean; onCancel: () => void }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  // Une finalisation en cours ferme le menu : aucune annulation pendant l'envoi.
  if (open && disabled) setOpen(false)

  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const onMenuKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div ref={root} className="relative shrink-0">
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        autoFocus={autoFocus}
        aria-label="Autres actions"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-12 w-12 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="h-5 w-5">
          <path d="M5.5 10a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm6 0a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm4.5 1.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
        </svg>
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Autres actions"
          onKeyDown={onMenuKey}
          className="absolute bottom-full right-0 z-30 mb-2 w-56 origin-bottom-right rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg ring-1 ring-black/5 motion-safe:animate-pop-in"
        >
          <button
            type="button"
            role="menuitem"
            onClick={onCancel}
            className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold text-red-700 outline-none hover:bg-red-50 focus-visible:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-400"
          >
            <XGlyph className="h-4 w-4" />
            Annuler ce passage
          </button>
        </div>
      )}
    </div>
  )
}

function Missing() {
  const navigate = useNavigate()
  return (
    <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="Passage introuvable">
      <button type="button" onClick={() => navigate('/entreprise/apprenants')} className="min-h-10 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">
        Retour aux apprenants
      </button>
    </EmptyState>
  )
}
