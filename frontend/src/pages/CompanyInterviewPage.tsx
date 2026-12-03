import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { CvCard } from '../companies/CompanyLearnerSheet'
import { cancelPassage, finishPassage, hhmm, invalidateAfterPassage, listUrlFrom, passageKey, usePassage, type Passage } from '../companies/passagesApi'
import { AlertGlyph, ArrowLeftGlyph, Avatar, CheckGlyph, ClipboardGlyph, ClockGlyph, EmptyState, MailGlyph, Spinner, XGlyph } from '../companies/ui'
import { ApiError } from '../lib/api'

const TITLES = { a_evaluer: 'Entretien en cours', evalue: 'Entretien terminé', annule: 'Passage annulé' } as const

/**
 * Écran « Entretien en cours » (ENT-04 ; maquettes entreprise-05 et entreprise-ordi-03 ; plan T-30 v1.3,
 * § 3.2). Le passage existe déjà côté serveur : cet écran ne fait que le LIRE (jamais de nouveau
 * démarrage au rechargement ou au retour arrière), le terminer ou l'annuler. Ordinateur : CV à gauche.
 */
export default function CompanyInterviewPage() {
  const { id } = useParams()
  const passageId = Number(id)
  const valid = Number.isInteger(passageId) && passageId > 0
  return valid ? <Interview key={passageId} passageId={passageId} /> : <Missing />
}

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
  const busy = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const back = (notice?: string) => navigate(listUrl, { replace: true, state: notice ? { passageNotice: notice } : undefined })

  const write = async (kind: 'finish' | 'cancel', p: Passage) => {
    if (busy.current) return
    busy.current = true
    setAction(kind)
    setMessage(null)
    try {
      const result = await (kind === 'finish' ? finishPassage(p.id) : cancelPassage(p.id))
      invalidateAfterPassage(queryClient, p.learner.id, result)
      if (!mounted.current) return
      const name = `${p.learner.first_name} ${p.learner.last_name}`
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
      const reread = await passage.refetch()
      if (!mounted.current) return
      setChecking(false)
      if (reread.isError) setMessage(null)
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
        Apprenants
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
  if (passage.isError) {
    return (
      <section className="space-y-4">
        {header('Entretien')}
        <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="L’entretien n’a pas pu être chargé." tone="error">
          <p role="alert" className="text-sm text-red-800">
            {passage.error instanceof ApiError ? passage.error.message : 'Une erreur est survenue.'}
          </p>
          <button type="button" onClick={() => void passage.refetch()} className="min-h-10 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">
            Réessayer
          </button>
        </EmptyState>
      </section>
    )
  }

  const p = passage.data
  const l = p.learner
  const name = `${l.first_name} ${l.last_name}`
  const writable = p.can_write && p.status !== 'annule'
  const pending = action !== null

  return (
    <section className={`space-y-4 ${writable ? 'pb-40 md:pb-0' : ''}`}>
      {header(TITLES[p.status])}
      {checking && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">
          <Spinner className="h-4 w-4 shrink-0" />
          Vérification de l’état du passage…
        </p>
      )}
      {message && (
        <p role="alert" className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertGlyph className="h-4 w-4 shrink-0" />
          {message}
        </p>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="order-2 min-w-0 lg:order-1">
          <CvCard learner={l} onOutdated={() => void queryClient.invalidateQueries({ queryKey: passageKey(p.id) })} />
        </div>

        <div className="order-1 space-y-4 lg:order-2">
          <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <div className="flex items-start gap-4">
              <Avatar id={l.id} first={l.first_name} last={l.last_name} size="md" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="break-words text-lg font-bold text-slate-900">{name}</h2>
                  {p.number !== null && <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-800 ring-1 ring-indigo-100">Passage n° {p.number}</span>}
                </div>
                <p className="text-sm text-slate-600">
                  {l.filiere.label} · {l.campus.label}
                </p>
                {l.email && (
                  <p className="mt-1 flex items-center gap-1.5 break-all text-sm text-slate-500">
                    <MailGlyph className="h-3.5 w-3.5 shrink-0" />
                    {l.email}
                  </p>
                )}
              </div>
            </div>
          </article>

          <StatusBanner passage={p} />

          {p.status !== 'annule' && (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-6 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                <ClipboardGlyph className="h-5 w-5" />
              </span>
              <p className="font-semibold text-slate-700">Grille d’évaluation</p>
              <p className="text-sm text-slate-500">Disponible prochainement. Vous pouvez déjà terminer l’entretien : l’évaluation est facultative.</p>
            </div>
          )}

          {!p.can_write && p.status !== 'annule' && (
            <p className="flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">
              <ClockGlyph className="h-4 w-4 shrink-0" />
              Événement terminé : ce passage est en lecture seule.
            </p>
          )}

          {writable && (
            <div className="fixed inset-x-0 bottom-16 z-20 space-y-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:static md:space-y-3 md:border-0 md:bg-transparent md:p-0">
              {confirming ? (
                <div role="alertdialog" aria-labelledby="annuler-passage-titre" className="space-y-3 rounded-xl bg-red-50 p-4 text-red-900 ring-1 ring-red-200">
                  <p id="annuler-passage-titre" className="font-semibold">
                    Annuler ce passage ?
                  </p>
                  <p className="text-sm">Le passage et l’évaluation saisie seront supprimés et ne compteront plus.</p>
                  <div className="flex flex-col-reverse gap-2 sm:flex-row">
                    <ActionButton tone="neutral" disabled={pending} onClick={() => setConfirming(false)}>
                      Garder le passage
                    </ActionButton>
                    <ActionButton tone="danger" disabled={pending} onClick={() => void write('cancel', p)}>
                      {action === 'cancel' ? <Spinner className="h-4 w-4" /> : <XGlyph className="h-4 w-4" />}
                      Confirmer l’annulation
                    </ActionButton>
                  </div>
                </div>
              ) : (
                // Mobile : Terminer en haut, pleine largeur ; à partir de 640 px : côte à côte, sans retour à la ligne.
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  <ActionButton tone="outlineDanger" disabled={pending} onClick={() => setConfirming(true)} grow={p.status !== 'a_evaluer'}>
                    <XGlyph className="h-4 w-4" />
                    Annuler ce passage
                  </ActionButton>
                  {p.status === 'a_evaluer' && (
                    <ActionButton tone="primary" disabled={pending} onClick={() => void write('finish', p)} grow>
                      {action === 'finish' ? <Spinner className="h-4 w-4" /> : <CheckGlyph className="h-4 w-4" />}
                      {action === 'finish' ? 'Enregistrement…' : 'Terminer l’entretien'}
                    </ActionButton>
                  )}
                </div>
              )}
              {p.status === 'a_evaluer' && !confirming && (
                <p className="text-center text-xs text-slate-500 md:text-left">Si vous quittez l’écran sans terminer, le passage reste « À évaluer ».</p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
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

function ActionButton({ tone, disabled, onClick, children, grow = true }: { tone: keyof typeof TONES; disabled: boolean; onClick: () => void; children: ReactNode; grow?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 font-bold ${grow ? 'sm:flex-1' : 'sm:w-auto'} transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100 ${TONES[tone]}`}
    >
      {children}
    </button>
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
