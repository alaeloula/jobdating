import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { useMe } from '../auth/queries'
import { AlertGlyph, ArrowLeftGlyph, CalendarGlyph, CheckGlyph, EmptyState, PlusGlyph, Spinner } from '../companies/ui'
import { civilDate, correctionKey, createPassage, existingMeetings, followUpsUrl, invalidateAfterCorrection, isRefused, forgetPending, isUncertain, keepPending, readPending, useCorrectionOptions, type NewPassage, type PendingCreations } from '../corrections/api'
import { companyItem, learnerItem } from '../corrections/items'
import Picker from '../corrections/Picker'
import { ApiError } from '../lib/api'

const errorText = (error: unknown) => (error instanceof ApiError ? error.message : 'Une erreur est survenue.')

/** « Ajouter un passage » au nom d'une entreprise (ADM-10, T-43) : administrateur seulement. */
export default function PassageCreatePage() {
  const location = useLocation()
  const back = followUpsUrl(location.state)
  // Les choix sont aussi lus pour changer un apprenant : la création garde sa propre permission.
  const me = useMe().data
  const allowed = me?.permissions.includes('passages.create') ?? false
  const events = useCorrectionOptions(null, allowed)
  if (!me || !allowed) return <Navigate to={back} replace />

  let content: ReactNode
  if (events.isPending) content = <Loading />
  else if (!events.data) content = <LoadError error={events.error} onRetry={() => void events.refetch()} />
  else if (events.data.events.length === 0)
    content = (
      <EmptyState icon={<CalendarGlyph className="h-6 w-6" />} title="Aucun événement ne peut recevoir de passage.">
        <p className="text-sm text-slate-600">Un passage s’ajoute à partir du jour de l’événement, si celui-ci n’est pas archivé.</p>
      </EmptyState>
    )
  else content = <Form key={me.id} userId={me.id} events={events.data.events} back={back} />

  return (
    <section className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link to={back} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 font-semibold text-slate-700 shadow-sm hover:bg-slate-50">
          <ArrowLeftGlyph className="h-4 w-4" />
          Suivi
        </Link>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Ajouter un passage</h1>
      </div>
      <p className="text-sm text-slate-600">Pour une rencontre qui a eu lieu mais que l’entreprise n’a pas enregistrée. L’entreprise verra « Créé par l’administration ».</p>
      {content}
    </section>
  )
}

function Loading() {
  return (
    <div role="status" aria-label="Chargement…" className="space-y-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-24 rounded-2xl bg-slate-200/70 motion-safe:animate-pulse" />
      ))}
    </div>
  )
}

function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="Les inscrits n’ont pas pu être chargés." tone="error">
      <p role="alert" className="text-sm text-red-800">
        {errorText(error)}
      </p>
      <button type="button" onClick={onRetry} className="min-h-11 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">
        Réessayer
      </button>
    </EmptyState>
  )
}

type Field = 'event_id' | 'company_id' | 'learner_id' | 'time'

function Form({ userId, events, back }: { userId: number; events: { id: number; name: string; date: string; current: boolean }[]; back: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const id = useId()
  const [eventId, setEventId] = useState((events.find((e) => e.current) ?? events[0]).id)
  const [companyId, setCompanyId] = useState<number | null>(null)
  const [learnerId, setLearnerId] = useState<number | null>(null)
  const [time, setTime] = useState('')
  const [unknown, setUnknown] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [message, setMessage] = useState<string | null>(null)
  const [meetings, setMeetings] = useState<number | null>(null)
  const [pending, setPending] = useState(false)
  /** Même contenu renvoyé après une réponse perdue, même après un rechargement de la page : même identifiant. */
  const waiting = useRef<PendingCreations>({})
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const enrolled = useCorrectionOptions(eventId)
  const event = events.find((e) => e.id === eventId)

  /** Tout changement efface les messages de l'envoi précédent, confirmation comprise. */
  const edit = (field: Field, apply: () => void) => {
    apply()
    setErrors((all) => ({ ...all, [field]: undefined }))
    setMessage(null)
    setMeetings(null)
  }

  const submit = async (confirmed: number) => {
    if (pending) return
    const missing: Partial<Record<Field, string>> = {}
    if (companyId === null) missing.company_id = 'Choisissez une entreprise.'
    if (learnerId === null) missing.learner_id = 'Choisissez un apprenant.'
    if (!unknown && time === '') missing.time = 'Indiquez l’heure, ou cochez « Je ne connais pas l’heure ».'
    setErrors(missing)
    setMessage(null)
    if (companyId === null || learnerId === null || missing.time) return

    const passage: NewPassage = { event_id: eventId, company_id: companyId, learner_id: learnerId, time: unknown ? null : time }
    const content = JSON.stringify(passage)
    const attempts = waiting.current
    const attemptId = (attempts[content] ??= readPending(userId)[content] ?? crypto.randomUUID())
    keepPending(userId, content, attemptId)
    const settled = () => {
      delete attempts[content]
      forgetPending(userId, content, attemptId)
    }
    setPending(true)
    try {
      const created = await createPassage(passage, attemptId, confirmed)
      settled()
      queryClient.setQueryData(correctionKey(created.id), created)
      invalidateAfterCorrection(queryClient)
      // Formulaire quitté avant la réponse : la page ouverte depuis n'est jamais remplacée.
      if (mounted.current) navigate(`/suivi-passages/${created.id}/corriger`, { replace: true, state: { followUps: back, created: true } })
    } catch (error) {
      const count = existingMeetings(error)
      if (isRefused(error)) settled()
      if (count !== null) setMeetings(count)
      else if (isUncertain(error)) setMessage('La création n’a pas pu être confirmée. Réessayez : aucun doublon ne sera créé.')
      else if (error instanceof ApiError && error.status === 422) {
        const known = Object.fromEntries((['event_id', 'company_id', 'learner_id', 'time'] as const).filter((f) => error.errors[f]).map((f) => [f, error.errors[f][0]]))
        setErrors(known)
        if (Object.keys(known).length === 0) setMessage(error.message)
        // Inscription retirée entre-temps : les listes sont relues.
        void enrolled.refetch()
      } else setMessage(errorText(error))
    } finally {
      setPending(false)
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (meetings === null) void submit(0)
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-6">
      <div>
        <label htmlFor={`${id}-evenement`} className="mb-1.5 block text-sm font-semibold text-slate-800">
          Événement
        </label>
        <select
          id={`${id}-evenement`}
          value={eventId}
          disabled={pending}
          onChange={(e) =>
            edit('event_id', () => {
              setEventId(Number(e.target.value))
              setCompanyId(null)
              setLearnerId(null)
            })
          }
          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100 pointer-coarse:text-base"
        >
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} · {civilDate(e.date)}
              {e.current ? ' (courant)' : ''}
            </option>
          ))}
        </select>
        {errors.event_id && (
          <p role="alert" className="mt-1 text-sm text-red-700">
            {errors.event_id}
          </p>
        )}
      </div>

      {enrolled.isPending ? (
        <Loading />
      ) : !enrolled.data ? (
        <LoadError error={enrolled.error} onRetry={() => void enrolled.refetch()} />
      ) : (
        <>
          <Picker label="Entreprise" items={enrolled.data.companies.map(companyItem)} value={companyId} onChange={(v) => edit('company_id', () => setCompanyId(v))} error={errors.company_id} empty="Aucune entreprise inscrite à cet événement." disabled={pending} />
          <Picker label="Apprenant" items={enrolled.data.learners.map(learnerItem)} value={learnerId} onChange={(v) => edit('learner_id', () => setLearnerId(v))} error={errors.learner_id} empty="Aucun apprenant inscrit à cet événement." disabled={pending} />

          <div>
            <label htmlFor={`${id}-heure`} className="mb-1.5 block text-sm font-semibold text-slate-800">
              Heure de la rencontre{event ? `, le ${civilDate(event.date)}` : ''}
            </label>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <input
                id={`${id}-heure`}
                type="time"
                value={time}
                disabled={unknown || pending}
                aria-invalid={errors.time ? true : undefined}
                onChange={(e) => edit('time', () => setTime(e.target.value))}
                className="min-h-11 w-36 rounded-xl border border-slate-300 px-3 text-sm tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100 disabled:bg-slate-100 disabled:text-slate-400 pointer-coarse:text-base"
              />
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={unknown} disabled={pending} onChange={(e) => edit('time', () => setUnknown(e.target.checked))} className="h-4 w-4 accent-indigo-600" />
                Je ne connais pas l’heure
              </label>
            </div>
            {unknown && <p className="mt-1 text-xs text-slate-500">« Heure non renseignée » sera affiché partout.</p>}
            {errors.time && (
              <p role="alert" className="mt-1 text-sm text-red-700">
                {errors.time}
              </p>
            )}
          </div>

          {message && (
            <p role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
              <AlertGlyph className="h-4 w-4 shrink-0" />
              {message}
            </p>
          )}

          {meetings !== null ? (
            <div role="alertdialog" aria-labelledby={`${id}-doublon`} className="space-y-3 rounded-xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-200">
              <p id={`${id}-doublon`} className="font-semibold">
                Cet apprenant a déjà {meetings} passage{meetings > 1 ? 's' : ''} avec cette entreprise. En ajouter un de plus ?
              </p>
              <p className="text-sm">Le nouveau passage sera compté en plus.</p>
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <button type="button" autoFocus disabled={pending} onClick={() => setMeetings(null)} className="min-h-11 cursor-pointer rounded-xl border border-slate-300 bg-white px-4 font-semibold text-slate-800 hover:bg-slate-50">
                  Ne pas ajouter
                </button>
                <button type="button" disabled={pending} onClick={() => void submit(meetings)} className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 font-bold text-white hover:bg-indigo-700 disabled:opacity-60">
                  {pending ? <Spinner className="h-4 w-4" /> : <PlusGlyph className="h-4 w-4" />}
                  Ajouter quand même
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">L’évaluation, facultative, se remplit à l’étape suivante.</p>
              <button type="submit" disabled={pending} className="shrink-0 whitespace-nowrap inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 font-bold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 disabled:cursor-not-allowed disabled:opacity-60">
                {pending ? <Spinner className="h-4 w-4" /> : <CheckGlyph className="h-4 w-4" />}
                {pending ? 'Création…' : 'Créer le passage'}
              </button>
            </div>
          )}
        </>
      )}
    </form>
  )
}
