import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '../lib/api'
import { useEventLearner } from './learnersApi'
import { timeKnown } from '../lib/passageTime'
import { hhmm, invalidateAfterPassage, newAttempt, startPassage, type StartAttempt } from './passagesApi'
import { AlertGlyph, HistoryGlyph, PlayGlyph, PlusGlyph, Spinner } from './ui'

const STATUS_LABEL = { a_evaluer: 'à évaluer', evalue: 'évalué' } as const

/** Bouton d'ouverture du dernier passage (plan T-32 v1.2, § 3.2) : jamais de création. */
const OPEN_LABEL = {
  a_evaluer: { open: 'Compléter', read: 'Voir le passage' },
  evalue: { open: 'Modifier l’évaluation', read: 'Voir l’évaluation' },
} as const

/**
 * Action principale de la fiche (maquettes entreprise-03 et 04 ; plan T-30 v1.3, §§ 3.1 et 3.4).
 * « Démarrer » crée le passage côté serveur puis ouvre l'écran d'entretien ; « Compléter », « Modifier
 * l'évaluation » (jour J) ou « Voir… » (après) rouvrent le dernier passage sans rien créer (T-32) ;
 * « Nouvel entretien » demande une confirmation (ENT-03).
 *
 * Une tentative garde son identifiant tant que son issue reste incertaine (réseau, serveur occupé) :
 * « Réessayer » renvoie le même, et le serveur rend le même passage. Une issue définitive l'abandonne.
 */
export default function InterviewAction({ learnerId, describedBy, listUrl }: { learnerId: number; describedBy: string; listUrl: string }) {
  const sheet = useEventLearner(learnerId)
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const [attempt, setAttempt] = useState<StartAttempt | null>(null)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<{ text: string; retry: boolean } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const busy = useRef(false)
  // Une issue incertaine a déjà eu lieu : un refus ultérieur ne prouve pas qu'aucun passage n'existe.
  const uncertain = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const run = async (current: StartAttempt) => {
    if (busy.current) return
    busy.current = true
    setAttempt(current)
    setPending(true)
    setMessage(null)
    try {
      const passage = await startPassage(current)
      invalidateAfterPassage(queryClient, learnerId, passage)
      // Réponse tardive : caches à jour, mais aucune navigation si la fiche a été quittée.
      if (mounted.current) navigate(`/entreprise/entretien/${passage.id}`, { state: { listUrl } })
      return
    } catch (error) {
      if (!mounted.current) return
      const e = error instanceof ApiError ? error : null
      const retryable = e === null || e.status === 0 || e.status >= 500 || e.code === 'event_busy'
      if (retryable) {
        uncertain.current = true
        setMessage({ text: 'Le démarrage n’a pas pu être confirmé. Réessayez : aucun doublon ne sera créé.', retry: true })
        return
      }
      setAttempt(null)
      invalidateAfterPassage(queryClient, learnerId)
      if (e.status === 409 && e.code === 'passage_cancelled') {
        setMessage({ text: 'Ce passage a été annulé.', retry: false })
      } else if (e.status === 404) {
        setMessage({ text: 'Cet apprenant n’est plus disponible.', retry: false })
      } else if (e.status === 409 && e.code === 'passage_closed') {
        setMessage({
          text: uncertain.current
            ? 'Les entretiens de cet événement sont fermés. Vérifiez la liste : la demande précédente a pu être enregistrée.'
            : 'Les entretiens de cet événement sont fermés.',
          retry: false,
        })
      } else if (e.status === 422) {
        setMessage({ text: 'Demande incohérente : rechargez la fiche.', retry: false })
      } else {
        setMessage({ text: e.message, retry: false })
      }
      uncertain.current = false
    } finally {
      busy.current = false
      if (mounted.current) setPending(false)
    }
  }

  // Fiche en erreur (même avec d'anciennes données en cache) : jamais d'action tirée d'un état périmé
  // (revue du code T-30, constat 1).
  const l = sheet.isError ? undefined : sheet.data
  const last = l?.last_meeting ?? null
  const canStart = l?.can_start === true
  const gone = sheet.error instanceof ApiError && sheet.error.status === 404

  const feedback = message && (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
      <AlertGlyph className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">{message.text}</span>
      {message.retry && attempt && (
        <button type="button" disabled={pending} onClick={() => void run(attempt)} className="cursor-pointer font-semibold underline underline-offset-2 disabled:cursor-not-allowed">
          Réessayer
        </button>
      )}
    </div>
  )

  const primary =
    'inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 font-bold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100'
  const secondary =
    'inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 font-semibold text-slate-800 transition hover:bg-slate-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200'

  if (gone) {
    return (
      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
        <p id={describedBy} className="text-center text-sm text-slate-600 sm:text-right">
          Cet apprenant n’est plus disponible : aucun entretien ne peut être démarré.
        </p>
        <button type="button" className={secondary} onClick={() => navigate(listUrl)}>
          Retour aux apprenants
        </button>
      </div>
    )
  }

  if (confirming && last) {
    return (
      <div role="alertdialog" aria-labelledby={`${describedBy}-confirmer`} className="space-y-3 rounded-xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-200">
        <p id={`${describedBy}-confirmer`} className="font-semibold">
          Cet apprenant a déjà été rencontré{timeKnown(last) ? ` à ${hhmm(last.started_at)}` : ''}. Démarrer un nouvel entretien ?
        </p>
        <p className="text-sm">Un nouveau passage sera compté, en plus du précédent.</p>
        {feedback}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" className={secondary} disabled={pending} onClick={() => setConfirming(false)}>
            Annuler
          </button>
          <button type="button" className={primary} disabled={pending} onClick={() => void run(attempt?.newMeeting ? attempt : newAttempt(learnerId, true))}>
            {pending ? <Spinner className="h-4 w-4" /> : <PlusGlyph className="h-4 w-4" />}
            Confirmer le nouvel entretien
          </button>
        </div>
      </div>
    )
  }

  if (last) {
    return (
      <div className="space-y-2">
        {feedback}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800">
              <HistoryGlyph className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">Déjà rencontré{timeKnown(last) ? ` à ${hhmm(last.started_at)}` : ' · heure non renseignée'}</p>
              <p id={describedBy} className="text-sm text-slate-600">
                Dernier passage : {STATUS_LABEL[last.status]}
                {l && l.meetings > 1 ? ` · ${l.meetings} rencontres` : ''}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button type="button" className={secondary} onClick={() => navigate(`/entreprise/entretien/${last.id}`, { state: { listUrl } })}>
              {OPEN_LABEL[last.status][canStart ? 'open' : 'read']}
            </button>
            {canStart && (
              <button type="button" className={primary} disabled={pending} onClick={() => setConfirming(true)}>
                <PlusGlyph className="h-4 w-4" />
                Nouvel entretien
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const reason = sheet.isPending ? 'Chargement…' : sheet.isError ? 'Fiche non chargée : rechargez-la pour démarrer.' : canStart ? 'Le passage est enregistré dès le démarrage.' : 'Les entretiens s’enregistrent le jour de l’événement.'
  return (
    <div className="space-y-2">
      {feedback}
      <div className="flex flex-col items-stretch gap-1 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
        <p id={describedBy} className="order-2 text-center text-xs text-slate-500 sm:order-1 sm:text-right">
          {reason}
        </p>
        <button
          type="button"
          disabled={!canStart || pending}
          aria-describedby={describedBy}
          onClick={() => void run(attempt && !attempt.newMeeting ? attempt : newAttempt(learnerId, false))}
          className={`order-1 sm:order-2 ${primary}`}
        >
          {pending ? <Spinner className="h-4 w-4" /> : <PlayGlyph className="h-4 w-4" />}
          {pending ? 'Démarrage…' : 'Démarrer l’entretien'}
        </button>
      </div>
    </div>
  )
}
