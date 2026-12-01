import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import CvViewer from '../cv/CvViewer'
import { cvFileName } from '../cv/pdf'
import { ApiError } from '../lib/api'
import { eventLearnerKey, useEventLearner, type EventLearnerSheet } from './learnersApi'
import { AlertGlyph, Avatar, CalendarGlyph, CapGlyph, CheckGlyph, CopyGlyph, EmptyState, FileGlyph, MailGlyph, PinGlyph, PlayGlyph, SparkGlyph, UsersGlyph } from './ui'

const DATE = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Africa/Casablanca' })

export type SheetLayout = 'dialog' | 'page'

/**
 * Contenu de la fiche d'un apprenant côté entreprise (ENT-03 ; maquettes entreprise-03 et
 * entreprise-ordi-02 ; plan T-24 v1.1, § 3.2). `dialog` : deux colonnes (identité, CV) ; `page` : blocs
 * empilés (mobile). Le serveur reste juge du périmètre : un 404 n'affiche jamais une ancienne fiche.
 */
export default function CompanyLearnerSheet({ id, titleId, layout, onGone }: { id: number; titleId: string; layout: SheetLayout; onGone?: () => void }) {
  const queryClient = useQueryClient()
  const sheet = useEventLearner(id)
  const gone = sheet.error instanceof ApiError && sheet.error.status === 404

  // Apprenant devenu indisponible : la liste est relue (elle montrera « non participante » le cas échéant).
  const onGoneRef = useRef(onGone)
  useEffect(() => {
    onGoneRef.current = onGone
  })
  useEffect(() => {
    if (!gone) return
    void queryClient.invalidateQueries({ queryKey: ['event-learners'] })
    onGoneRef.current?.()
  }, [gone, queryClient])

  // Retrait ou remplacement du CV : relecture de la fiche et de la liste (revue du plan, constat 3).
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: eventLearnerKey(id) })
    void queryClient.invalidateQueries({ queryKey: ['event-learners'] })
  }

  if (gone) {
    return (
      <div className="p-1">
        <h2 id={titleId} className="sr-only">
          Fiche apprenant
        </h2>
        <EmptyState icon={<UsersGlyph className="h-6 w-6" />} title="Fiche indisponible">
          <p role="alert" className="text-sm text-slate-600">
            Cet apprenant n’est plus disponible.
          </p>
        </EmptyState>
      </div>
    )
  }
  if (sheet.isPending) {
    return (
      <div role="status" aria-label="Chargement de la fiche…" className={layout === 'dialog' ? 'grid gap-5 md:grid-cols-[20rem_minmax(0,1fr)]' : 'space-y-4'}>
        <h2 id={titleId} className="sr-only">
          Fiche apprenant
        </h2>
        <div className="space-y-3 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <div className="mx-auto h-20 w-20 rounded-full bg-slate-200 motion-safe:animate-pulse" />
          <div className="mx-auto h-4 w-2/3 rounded bg-slate-200 motion-safe:animate-pulse" />
          <div className="mx-auto h-3 w-1/2 rounded bg-slate-100 motion-safe:animate-pulse" />
        </div>
        <div className="h-64 rounded-2xl bg-slate-100 motion-safe:animate-pulse" />
      </div>
    )
  }
  if (sheet.isError) {
    return (
      <div>
        <h2 id={titleId} className="sr-only">
          Fiche apprenant
        </h2>
        <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="La fiche n’a pas pu être chargée." tone="error">
          <p role="alert" className="text-sm text-red-800">
            {sheet.error instanceof ApiError ? sheet.error.message : 'Une erreur est survenue.'}
          </p>
          <button type="button" className="min-h-10 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700" onClick={() => void sheet.refetch()}>
            Réessayer
          </button>
        </EmptyState>
      </div>
    )
  }

  const l = sheet.data
  return (
    <div className={layout === 'dialog' ? 'grid items-start gap-5 md:grid-cols-[20rem_minmax(0,1fr)]' : 'space-y-4'}>
      <Identity learner={l} titleId={titleId} />
      <CvCard learner={l} onOutdated={refresh} />
    </div>
  )
}

function Identity({ learner: l, titleId }: { learner: EventLearnerSheet; titleId: string }) {
  const name = `${l.first_name} ${l.last_name}`
  return (
    <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
      <div className="h-16 bg-gradient-to-r from-indigo-600 to-violet-600" />
      <div className="-mt-10 px-5 pb-5">
        <Avatar id={l.id} first={l.first_name} last={l.last_name} size="lg" />
        <h2 id={titleId} className="mt-3 break-words text-xl font-bold text-slate-900">
          {name}
        </h2>
        <p className="text-slate-600">
          {l.filiere.label} · {l.campus.label}
        </p>

        <dl className="mt-4 space-y-2.5 text-sm">
          <Info icon={<CapGlyph />} label="Classe" value={l.school_class.label} />
          <Info icon={<CalendarGlyph />} label="Promotion" value={l.promotion.label} />
          <Info icon={<PinGlyph />} label="Campus" value={l.campus.label} />
          {l.email && <EmailInfo email={l.email} />}
        </dl>

        <div className="mt-5">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <SparkGlyph className="h-3.5 w-3.5" />
            Compétences
          </h3>
          {l.competences.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`Compétences de ${name}`}>
              {l.competences.map((c) => (
                <li key={c.id} className="rounded-full bg-indigo-50 px-3 py-1 text-sm font-medium text-indigo-800 ring-1 ring-indigo-100">
                  {c.label}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Aucune compétence renseignée.</p>
          )}
        </div>
      </div>
    </section>
  )
}

function Info({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">{icon}</span>
      <div className="min-w-0">
        <dt className="text-xs text-slate-500">{label}</dt>
        <dd className="break-words font-medium text-slate-900">{value}</dd>
      </div>
    </div>
  )
}

/** E-mail du badge, pour recontacter l'apprenant après le JobDating (ENT-03), avec copie en un clic. */
function EmailInfo({ email }: { email: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(email)
      setCopied(true)
    } catch {
      // Presse-papiers indisponible : l'e-mail reste sélectionnable à la main.
    }
  }
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        <MailGlyph />
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-slate-500">E-mail</dt>
        <dd className="break-all font-medium text-slate-900">{email}</dd>
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={copied ? 'E-mail copié' : 'Copier l’e-mail'}
        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
      >
        {copied ? <CheckGlyph className="h-4 w-4 text-emerald-600" /> : <CopyGlyph />}
      </button>
    </div>
  )
}

function CvCard({ learner: l, onOutdated }: { learner: EventLearnerSheet; onOutdated: () => void }) {
  const name = `${l.first_name} ${l.last_name}`
  return (
    <section aria-label="CV" className="min-w-0 space-y-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-bold text-slate-900">
          <FileGlyph className="h-5 w-5 text-indigo-600" />
          CV
        </h3>
        {l.cv && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
            <CheckGlyph className="h-3 w-3" />
            Ajouté le {DATE.format(new Date(l.cv.added_at))}
            {l.cv.source === 'plateforme_cme' ? ' · plateforme CME' : ''}
          </span>
        )}
      </div>
      {l.cv ? (
        <CvViewer key={`${l.id}:${l.cv.version}`} owner={`event:${l.id}`} version={l.cv.version} title={name} fileName={cvFileName(l.first_name, l.last_name)} onOutdated={onOutdated} />
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
          <FileGlyph className="h-8 w-8 text-slate-400" />
          <p className="font-semibold text-slate-700">CV non disponible</p>
          <p className="text-sm text-slate-500">L’apprenant n’a pas encore de CV validé.</p>
        </div>
      )}
    </section>
  )
}

/** Action principale de la fiche (maquette entreprise-03) : livrée avec les entretiens (T-30). */
export function InterviewAction({ describedBy }: { describedBy: string }) {
  return (
    <div className="flex flex-col items-stretch gap-1 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
      <p id={describedBy} className="order-2 text-center text-xs text-slate-500 sm:order-1 sm:text-right">
        Disponible avec la saisie des entretiens.
      </p>
      <button
        type="button"
        disabled
        aria-describedby={describedBy}
        className="order-1 inline-flex min-h-12 cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 font-bold text-white opacity-50 sm:order-2"
      >
        <PlayGlyph className="h-4 w-4" />
        Démarrer l’entretien
      </button>
    </div>
  )
}
