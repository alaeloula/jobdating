import { useId, useState } from 'react'
import { Modal } from '../companies/interviewParts'
import { AlertGlyph, Spinner } from '../companies/ui'
import { ApiError } from '../lib/api'
import { changeLearner, existingMeetings, isUncertain, useCorrectionOptions, type CorrectionPassage } from './api'
import { learnerItem } from './items'
import Picker from './Picker'

/** Changer l'apprenant : choix, puis confirmation avec les deux noms (DECISIONS 28/12). */
export default function ChangeLearnerDialog({ passage, onClose, onChanged, onRefused }: { passage: CorrectionPassage; onClose: () => void; onChanged: (passage: CorrectionPassage) => void; onRefused: (error: ApiError) => void }) {
  const id = useId()
  // Passage tel qu'à l'ouverture : une relecture ne rajeunit jamais une demande déjà partie (A → B → A entre-temps).
  const [p] = useState(passage)
  const options = useCorrectionOptions(p.event.id)
  const [chosen, setChosen] = useState<number | null>(null)
  const [meetings, setMeetings] = useState<number | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const learners = (options.data?.learners ?? []).filter((l) => l.id !== p.learner.id)
  const next = learners.find((l) => l.id === chosen)

  const confirm = async () => {
    if (pending || chosen === null) return
    setPending(true)
    setMessage(null)
    try {
      onChanged(await changeLearner(p, chosen, meetings ?? 0))
      return
    } catch (error) {
      const count = existingMeetings(error)
      if (count !== null) setMeetings(count)
      else if (isUncertain(error)) setMessage('Le changement n’a pas pu être confirmé. Réessayez : il ne sera fait qu’une fois.')
      else if (error instanceof ApiError && error.status === 422) {
        setMessage(error.message)
        void options.refetch()
      } else {
        onRefused(error as ApiError)
        return
      }
    }
    setPending(false)
  }

  return (
    <Modal titleId={`${id}-titre`} onClose={() => !pending && onClose()}>
      <h2 id={`${id}-titre`} className="text-lg font-bold text-slate-900">
        Changer l’apprenant
      </h2>
      {options.isPending ? (
        <p role="status" className="flex items-center gap-2 text-sm text-slate-600">
          <Spinner className="h-4 w-4" /> Chargement des inscrits…
        </p>
      ) : !options.data ? (
        <div role="alert" className="space-y-2 rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
          <p>Les inscrits n’ont pas pu être chargés.</p>
          <button type="button" onClick={() => void options.refetch()} className="min-h-11 cursor-pointer rounded-lg bg-indigo-600 px-4 font-semibold text-white">
            Réessayer
          </button>
        </div>
      ) : (
        <Picker
          label="Nouvel apprenant"
          items={learners.map(learnerItem)}
          value={chosen}
          disabled={pending}
          onChange={(v) => {
            setChosen(v)
            setMeetings(null)
            setMessage(null)
          }}
          empty="Aucun autre apprenant inscrit à cet événement."
        />
      )}
      {next && (
        <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700 ring-1 ring-slate-200">
          <p>
            <span className="line-through">
              {p.learner.first_name} {p.learner.last_name}
            </span>{' '}
            →{' '}
            <strong className="text-slate-900">
              {next.first_name} {next.last_name}
            </strong>
          </p>
          <p>L’évaluation, le suivi et les commentaires sont gardés et passent au nouvel apprenant.</p>
        </div>
      )}
      {meetings !== null && (
        <p role="alert" className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertGlyph className="mt-0.5 h-4 w-4 shrink-0" />
          Cet apprenant a déjà {meetings} passage{meetings > 1 ? 's' : ''} avec cette entreprise. Le changement en ajoutera un de plus.
        </p>
      )}
      {message && (
        <p role="alert" className="flex gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
          <AlertGlyph className="mt-0.5 h-4 w-4 shrink-0" />
          {message}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" data-autofocus disabled={pending} onClick={onClose} className="min-h-11 cursor-pointer rounded-xl border border-slate-300 px-4 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          Garder l’apprenant
        </button>
        <button type="button" disabled={pending || !next} onClick={() => void confirm()} className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
          {pending && <Spinner className="h-4 w-4" />}
          {meetings !== null ? 'Changer quand même' : 'Changer l’apprenant'}
        </button>
      </div>
    </Modal>
  )
}
