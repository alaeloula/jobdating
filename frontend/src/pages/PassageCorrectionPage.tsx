import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useBlocker, useLocation, useParams } from 'react-router'
import { useMe } from '../auth/queries'
import EvaluationGrid from '../companies/EvaluationGrid'
import { EMPTY_LABELS, labelsOf, mergeLabels, valuesOf, type EvaluationOptions, type SavedLabels } from '../companies/evaluationApi'
import { ActionButton, LeaveDialog, MoreActions } from '../companies/interviewParts'
import { hhmm } from '../companies/passagesApi'
import { AlertGlyph, ArrowLeftGlyph, Avatar, CheckGlyph, EmptyState, Spinner, XGlyph } from '../companies/ui'
import { useEvaluationAutosave, type Versions } from '../companies/useEvaluationAutosave'
import { cancelCorrection, civilDate, correctionKey, finishCorrection, followUpsUrl, invalidateAfterCorrection, isUncertain, saveCorrection, useCorrection, type CorrectionPassage } from '../corrections/api'
import ChangeLearnerDialog from '../corrections/ChangeLearnerDialog'
import { AccountNotice } from '../corrections/Picker'
import AdminMention from '../lib/AdminMention'
import { ApiError } from '../lib/api'
import { startTime } from '../lib/passageTime'

type Notice = { tone: 'ok' | 'warning'; text: string }

/** Correction d'un passage par l'administrateur (ADM-10, T-43) : même grille que l'entreprise, sans CV. */
export default function PassageCorrectionPage() {
  const { id } = useParams()
  const passageId = Number(id)
  const location = useLocation()
  const back = followUpsUrl(location.state)
  return (
    <section className="mx-auto max-w-3xl space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Link to={back} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 font-semibold text-slate-700 shadow-sm hover:bg-slate-50">
          <ArrowLeftGlyph className="h-4 w-4" />
          Suivi
        </Link>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Corriger un passage</h1>
      </div>
      {Number.isInteger(passageId) && passageId > 0 ? <Correction key={passageId} id={passageId} created={(location.state as { created?: unknown } | null)?.created === true} /> : <Missing />}
    </section>
  )
}

function Missing() {
  return (
    <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="Passage introuvable">
      <p role="alert" className="text-sm text-slate-600">
        Ce passage n’existe pas.
      </p>
    </EmptyState>
  )
}

function NoticeLine({ tone, children }: { tone: Notice['tone']; children: ReactNode }) {
  return (
    <div role={tone === 'ok' ? 'status' : 'alert'} className={`flex items-center gap-2 rounded-xl px-4 py-3 text-sm ring-1 ${tone === 'ok' ? 'bg-emerald-50 text-emerald-900 ring-emerald-200' : 'bg-amber-50 text-amber-900 ring-amber-200'}`}>
      {tone === 'ok' ? <CheckGlyph className="h-4 w-4 shrink-0" /> : <AlertGlyph className="h-4 w-4 shrink-0" />}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

function Correction({ id, created }: { id: number; created: boolean }) {
  const queryClient = useQueryClient()
  const query = useCorrection(id)
  const [notice, setNotice] = useState<Notice | null>(created ? { tone: 'ok', text: 'Passage créé. Vous pouvez remplir l’évaluation, ou la laisser vide.' } : null)
  // Apprenant affiché : s'il change sans que ce soit notre action, un autre administrateur l'a corrigé.
  const [shown, setShown] = useState<number | null>(null)
  const p = query.data
  if (p && shown !== p.learner.id) {
    setShown(p.learner.id)
    if (shown !== null) setNotice({ tone: 'warning', text: `L’apprenant de ce passage a été changé entre-temps : c’est maintenant ${p.learner.first_name} ${p.learner.last_name}.` })
  }

  if (query.error instanceof ApiError && query.error.status === 404) return <Missing />
  if (query.isPending) {
    return (
      <div role="status" aria-label="Chargement du passage…" className="space-y-3">
        <div className="h-28 rounded-2xl bg-slate-200/70 motion-safe:animate-pulse" />
        <div className="h-24 rounded-2xl bg-slate-200/70 motion-safe:animate-pulse" />
        <div className="h-40 rounded-2xl bg-slate-200/70 motion-safe:animate-pulse" />
      </div>
    )
  }
  if (!p) {
    return (
      <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="Le passage n’a pas pu être chargé." tone="error">
        <p role="alert" className="text-sm text-red-800">
          {query.error instanceof ApiError ? query.error.message : 'Une erreur est survenue.'}
        </p>
        <button type="button" onClick={() => void query.refetch()} className="min-h-11 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">
          Réessayer
        </button>
      </EmptyState>
    )
  }

  /** Réponse d'une écriture : le nouvel apprenant est mémorisé avec elle, pour ne pas l'annoncer comme un changement extérieur. */
  const accept = (result: CorrectionPassage, text: string) => {
    queryClient.setQueryData(correctionKey(id), result)
    setShown(result.learner.id)
    setNotice({ tone: 'ok', text })
    invalidateAfterCorrection(queryClient)
  }
  return (
    <>
      {notice && <NoticeLine tone={notice.tone}>{notice.text}</NoticeLine>}
      {/* Nouvel apprenant : la grille repart des valeurs enregistrées, avec le bon apprenant dans chaque envoi. */}
      <Body key={p.learner.id} passage={p} accept={accept} clearNotice={() => setNotice(null)} refetch={() => query.refetch()} fetching={query.isFetching} updatedAt={query.dataUpdatedAt} />
    </>
  )
}

const REFUSALS: Record<string, string> = {
  passage_cancelled: 'Ce passage a été annulé entre-temps.',
  passage_learner_changed: 'L’apprenant de ce passage a été changé entre-temps : la dernière demande n’a pas été enregistrée.',
}
const refusalText = (e: ApiError | null) => (e?.status === 404 ? 'Ce passage n’est plus accessible.' : ((e?.code ? REFUSALS[e.code] : undefined) ?? e?.message ?? 'La sauvegarde est arrêtée.'))

const allLabels = (o: EvaluationOptions): SavedLabels => ({ opportunities: o.opportunities, strengths: o.strengths, improvements: o.improvements })

function Body({
  passage: p,
  accept,
  clearNotice,
  refetch,
  fetching,
  updatedAt,
}: {
  passage: CorrectionPassage
  accept: (result: CorrectionPassage, text: string) => void
  clearNotice: () => void
  refetch: () => Promise<{ data?: CorrectionPassage; isSuccess: boolean }>
  fetching: boolean
  updatedAt: number
}) {
  const queryClient = useQueryClient()
  const l = p.learner
  const name = `${l.first_name} ${l.last_name}`
  const [action, setAction] = useState<'finish' | 'cancel' | 'learner' | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [kept, setKept] = useState(false)
  const [changing, setChanging] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  /** Refus définitif d'une sauvegarde : gardé à part des messages des boutons. */
  const [closed, setClosed] = useState<string | null>(null)
  /** Dernière relecture demandée en échec : aucune action tant que l'état réel n'est pas connu. */
  const [unread, setUnread] = useState(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // Carnet des libellés : une valeur choisie puis désactivée reste affichée et retirable (règle de T-31).
  const [labels, setLabels] = useState<SavedLabels>(() => mergeLabels(mergeLabels(EMPTY_LABELS, labelsOf(p.evaluation)), allLabels(p.options)))
  const [labelsFrom, setLabelsFrom] = useState(p)
  if (labelsFrom !== p) {
    setLabelsFrom(p)
    setLabels((book) => mergeLabels(mergeLabels(book, labelsOf(p.evaluation)), allLabels(p.options)))
  }

  /** Relecture demandée par la grille ou un bouton : reprise avec l'instantané pris à son lancement. */
  const reread = async (since: Versions) => {
    const result = await refetch()
    if (!mounted.current) return
    setUnread(!result.isSuccess)
    if (result.isSuccess && result.data) autosaveRef.current?.reconcile(result.data.evaluation, since)
    else autosaveRef.current?.failResync()
  }
  const autosaveRef = useRef<ReturnType<typeof useEvaluationAutosave> | null>(null)
  const autosave = useEvaluationAutosave({
    save: (saveId, changes) => saveCorrection(p.id, l.id, saveId, changes),
    initial: p.evaluation,
    onClosed: (error, since) => {
      setClosed(refusalText(error))
      void reread(since)
    },
    onRejected: (since) => void reread(since),
    onSaved: (evaluation) => {
      setLabels((book) => mergeLabels(book, labelsOf(evaluation)))
      queryClient.setQueryData<CorrectionPassage>(correctionKey(p.id), (old) => (old ? { ...old, evaluation, admin_mention: old.admin_mention ?? 'updated' } : old))
      invalidateAfterCorrection(queryClient)
    },
    isOther: (id) => id !== null && labels.opportunities.some((o) => o.id === id && o.is_other === true),
  })
  useEffect(() => {
    autosaveRef.current = autosave
  })

  // Ouverture sur une copie en mémoire pendant une lecture : sa réponse est reprise une fois (règle de T-32).
  const firstRead = useRef<{ at: number; since: Versions | null } | null>(fetching ? { at: updatedAt, since: null } : null)
  useEffect(() => {
    if (firstRead.current) firstRead.current.since = autosave.snapshot()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const first = firstRead.current
    if (!first || fetching) return
    firstRead.current = null
    if (updatedAt !== first.at && first.since) autosave.reconcile(p.evaluation, first.since)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetching, updatedAt])

  const unsaved = p.can_write && autosave.busy
  const blocker = useBlocker(({ currentLocation, nextLocation }) => unsaved && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (blocker.state === 'blocked' && !unsaved) blocker.proceed()
  }, [blocker, unsaved])
  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  const start = (kind: NonNullable<typeof action>) => {
    setAction(kind)
    setMessage(null)
    clearNotice()
  }

  /** Tout choix saisi est confirmé AVANT une action ; sinon rien n'est envoyé. */
  const flushed = async (what: string): Promise<boolean> => {
    const result = await autosave.flush()
    if (!mounted.current || result === 'saved') return result === 'saved'
    if (result !== 'closed') setMessage(result === 'rejected' ? `Un choix a été refusé : ${what}. Corrigez-le d’abord.` : `Des choix ne sont pas encore sauvegardés : ${what}. Réessayez dans un instant.`)
    return false
  }

  /** Refus ou issue incertaine : l'état réel est relu avant toute nouvelle action. */
  const failed = async (error: unknown) => {
    const since = autosave.snapshot()
    if (!isUncertain(error)) setMessage(refusalText(error as ApiError))
    else setMessage('La demande n’a pas pu être confirmée. Vérifiez l’état du passage avant de réessayer.')
    await reread(since)
  }

  const write = async (kind: 'finish' | 'cancel') => {
    if (action) return
    start(kind)
    try {
      if (kind === 'finish' && !(await flushed('le passage n’a pas été marqué comme évalué'))) return
      const result = await (kind === 'finish' ? finishCorrection(p.id, l.id) : cancelCorrection(p.id, l.id))
      accept(result, kind === 'finish' ? 'Passage marqué comme évalué.' : 'Passage annulé : il ne compte plus dans les statistiques.')
    } catch (error) {
      if (mounted.current) await failed(error)
    } finally {
      if (mounted.current) {
        setAction(null)
        setConfirming(false)
      }
    }
  }

  const openLearner = async () => {
    if (action) return
    start('learner')
    const ready = await flushed('l’apprenant n’a pas été changé')
    if (!mounted.current) return
    setAction(null)
    if (ready) setChanging(true)
  }

  // Chaque bouton suit la permission de sa route ; le serveur décide.
  const me = useMe().data
  const can = (permission: string) => me?.permissions.includes(permission) ?? false
  const cancelled = p.status === 'annule'
  const editable = p.can_write && !cancelled
  const blocked = action !== null || autosave.status === 'closed' || unread
  return (
    <div className={`space-y-3 ${editable ? 'pb-28 md:pb-0' : ''}`}>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200">
        <Avatar id={l.id} first={l.first_name} last={l.last_name} />
        <div className="min-w-0 flex-1 basis-56">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold text-slate-900 wrap-anywhere">{name}</h2>
            <AccountNotice account={l.account} />
            <AdminMention value={p.admin_mention} />
          </div>
          <p className="text-sm text-slate-600">
            {l.filiere} · {l.class} · {l.campus}
          </p>
          <p className="text-sm text-slate-600">
            <strong className="font-semibold text-slate-900">{p.company.name}</strong> · {p.event.name} · {civilDate(p.event.date)} · {startTime(p, hhmm)}
          </p>
        </div>
        {!cancelled && <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${p.status === 'evalue' ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}`}>{p.status === 'evalue' ? 'Évalué' : 'À évaluer'}</span>}
        {editable && can('passages.change_learner') && (
          <button type="button" disabled={blocked} onClick={() => void openLearner()} className="min-h-11 w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto">
            Changer l’apprenant
          </button>
        )}
      </div>

      {[closed, message].map((text) => text && <NoticeLine key={text} tone="warning">{text}</NoticeLine>)}
      {unread && (
        <NoticeLine tone="warning">
          <span className="min-w-0 flex-1">L’état du passage n’a pas pu être relu. Votre saisie est gardée tant que vous restez sur cette page.</span>
          <button type="button" disabled={fetching} onClick={() => void reread(autosave.snapshot())} className="min-h-11 cursor-pointer rounded-lg bg-amber-700 px-3 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-60">
            {fetching ? 'Vérification…' : 'Réessayer'}
          </button>
        </NoticeLine>
      )}
      {!cancelled && p.event.archived && <NoticeLine tone="warning">Cet événement est archivé : ce passage est en lecture seule. Désarchivez l’événement pour le corriger.</NoticeLine>}
      {cancelled ? (
        <div role="status" className="flex items-start gap-3 rounded-2xl bg-red-50 p-4 ring-1 ring-red-200">
          <XGlyph className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
          <div>
            <p className="font-bold text-red-900">Passage annulé par {p.cancelled_by_admin ? 'l’administration' : 'l’entreprise'}</p>
            <p className="text-sm text-red-800">Il ne compte plus dans les statistiques. Une annulation est définitive.</p>
          </div>
        </div>
      ) : (
        <EvaluationGrid
          values={editable ? autosave.values : valuesOf(p.evaluation)}
          errors={editable ? autosave.errors : {}}
          options={p.options}
          optionsState="ready"
          onRetryOptions={() => {}}
          refusal={autosave.refusal}
          saved={labels}
          savedRecruiter={p.evaluation?.recruiter ?? null}
          canAddRecruiter={false}
          status={autosave.status}
          disabled={!editable || blocked}
          readOnly={!editable}
          set={autosave.set}
          setComment={autosave.setComment}
          setOther={autosave.setOther}
          resync={editable ? autosave.resync : null}
          onRetryResync={autosave.retryResync}
          flushComment={autosave.flushComment}
        />
      )}

      {editable && (
        <div className="fixed inset-x-0 bottom-0 z-20 space-y-2 border-t border-slate-200 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur max-md:in-data-clavier:static max-md:[@media(max-height:500px)]:static md:in-data-clavier:[@media(max-height:500px)]:static md:sticky md:bottom-0 md:rounded-2xl md:border md:shadow-sm">
          {confirming ? (
            <div
              role="alertdialog"
              aria-labelledby="annuler-correction-titre"
              onKeyDown={(e) => {
                if (e.key === 'Escape' && !action) {
                  setKept(true)
                  setConfirming(false)
                }
              }}
              className="space-y-3 rounded-xl bg-red-50 p-4 text-red-900 ring-1 ring-red-200"
            >
              <p id="annuler-correction-titre" className="font-semibold">
                Annuler ce passage ?
              </p>
              <p className="text-sm">L’annulation est définitive : le passage disparaît pour l’entreprise et l’apprenant, et ne compte plus dans les statistiques.</p>
              <div className="flex flex-wrap gap-2 *:grow">
                <ActionButton
                  tone="neutral"
                  disabled={action !== null}
                  autoFocus
                  onClick={() => {
                    setKept(true)
                    setConfirming(false)
                  }}
                >
                  Garder le passage
                </ActionButton>
                <ActionButton tone="danger" disabled={blocked} onClick={() => void write('cancel')}>
                  {action === 'cancel' ? <Spinner className="h-4 w-4" /> : <XGlyph className="h-4 w-4" />}
                  Confirmer l’annulation
                </ActionButton>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              {p.status === 'a_evaluer' ? (
                <ActionButton tone="primary" disabled={blocked} onClick={() => void write('finish')}>
                  {action === 'finish' ? <Spinner className="h-4 w-4" /> : <CheckGlyph className="h-4 w-4" />}
                  {action === 'finish' ? 'Enregistrement…' : 'Marquer comme évalué'}
                </ActionButton>
              ) : (
                <p className="min-w-0 flex-1 text-sm text-slate-600">Chaque choix est sauvegardé automatiquement.</p>
              )}
              {can('passages.cancel') && (
                <MoreActions
                  disabled={blocked}
                  autoFocus={kept}
                  onCancel={() => {
                    setKept(false)
                    setConfirming(true)
                  }}
                />
              )}
            </div>
          )}
        </div>
      )}

      {changing && (
        <ChangeLearnerDialog
          passage={p}
          onClose={() => setChanging(false)}
          onChanged={(result) => accept(result, `Apprenant changé : le passage est maintenant celui de ${result.learner.first_name} ${result.learner.last_name}.`)}
          onRefused={(error) => {
            setChanging(false)
            void failed(error)
          }}
        />
      )}
      {blocker.state === 'blocked' && <LeaveDialog onStay={() => blocker.reset?.()} onLeave={() => blocker.proceed?.()} />}
    </div>
  )
}
