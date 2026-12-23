import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import WatchBlock from '../alerts/WatchBlock'
import { useMe } from '../auth/queries'
import { AlertGlyph, ArrowRightGlyph, CalendarGlyph, EmptyState } from '../companies/ui'
import { ApiError, apiRequest, notifyForbidden, notifyUnauthorized } from '../lib/api'
import { outcomeOf, useAutoRefresh, type RefreshOutcome } from '../lib/autoRefresh'
import { isEditing } from '../lib/editing'
import UpdatedAt from '../lib/UpdatedAt'
import { OverviewContent } from '../stats/OverviewContent'
import { EMPTY_STATE, STATS_KEY, STATS_OPTIONS_KEY, addressFrom, latestEvent, overviewUrl, useStats, type Overview, type StatsOptions } from '../stats/statsApi'

const DASHBOARD_GLOBAL = 'dashboard.global'

type Event = StatsOptions['events'][number]

/** Réponse AFFICHÉE : chiffres, libellé de l'événement, heure et lien viennent toujours de la même réponse. */
interface Shown {
  data: Overview
  at: number
  /** Événement de repli (aucun événement courant), sinon `null`. */
  fallback: Event | null
}

/** Repli : rien encore, une vue de repli lue, ou aucun événement du tout (lectures réussies). */
type Fallback = { kind: 'idle' } | { kind: 'shown'; event: Event; data: Overview; at: number } | { kind: 'none' }

const fallbackUrl = (event: Event) => overviewUrl({ ...EMPTY_STATE, event_ids: [String(event.id)] })
const dateFr = (iso: string) => iso.split('-').reverse().join('/')
const interrupted = () => document.visibilityState === 'hidden' || isEditing()
/** Issue d'une étape en échec : 401 / 403 arrêtent l'actualisation, une panne non. */
const outcomeOfError = (error: unknown): RefreshOutcome => outcomeOf([{ error }])

/**
 * Étapes du repli : lectures SILENCIEUSES (aucun effet global à la réponse). Un refus n'est traité
 * globalement (retour à la connexion, accueil du rôle) que si le cycle est encore actif : une réponse arrivée
 * après la sortie de l'écran ne redirige plus la page devenue active (contre-revue 2 du code T-62, constat 2).
 */
function signalRefusal(error: unknown): void {
  if (!(error instanceof ApiError)) return
  if (error.status === 401) notifyUnauthorized()
  else if (error.status === 403) notifyForbidden()
}

/**
 * Tableau de bord (`/pilotage` ; administrateur, CME, Direction ; plan T-62 v1.3, § 3.4) : vue globale des
 * statistiques de l'événement courant, relue toutes les 60 s. Sans droit `dashboard.global` : aucune requête.
 */
export default function DashboardPage() {
  const { data: me } = useMe()
  const allowed = me?.permissions.includes(DASHBOARD_GLOBAL) ?? false
  return (
    <section className="space-y-5">
      {allowed ? (
        <Dashboard readOnly={me?.role === 'direction'} />
      ) : (
        <>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Tableau de bord</h1>
          {me?.role === 'direction' && <p className="text-sm text-slate-600">Lecture seule</p>}
          <p className="text-sm text-slate-600">Le tableau de bord n’est pas disponible pour votre compte.</p>
        </>
      )}
    </section>
  )
}

function Dashboard({ readOnly }: { readOnly: boolean }) {
  const queryClient = useQueryClient()
  const base = useStats<Overview>(overviewUrl(EMPTY_STATE))
  const noCurrent = base.data !== undefined && base.data.event_ids.length === 0
  const [fallback, setFallback] = useState<Fallback>({ kind: 'idle' })
  /** Dernière étape du repli en échec : les chiffres affichés restent, avec un avertissement. */
  const [stepFailed, setStepFailed] = useState(false)
  /** Numéro du cycle : seule la réponse du DERNIER cycle s'applique ; changé à la sortie de l'écran. */
  const cycle = useRef(0)
  // Sortie de l'écran : le cycle en cours est abandonné — plus aucun envoi ni aucun effet (contre-revue 1, constat 4).
  useEffect(
    () => () => {
      cycle.current += 1
    },
    [],
  )

  /**
   * Étapes du repli (aucun événement courant), lancées UNIQUEMENT par un cycle (revue du code T-62,
   * constat 4) : liste des événements, puis vue du dernier événement. Le contrôle commun est revérifié AVANT
   * chaque envoi ; ni nouvelle tentative, ni relecture au retour du réseau.
   */
  const fallbackSteps = async (n: number): Promise<RefreshOutcome> => {
    if (n !== cycle.current) return 'ok'
    if (interrupted()) return 'pending'
    let events: StatsOptions
    try {
      events = await queryClient.fetchQuery({
        queryKey: STATS_OPTIONS_KEY,
        queryFn: ({ signal }) => apiRequest<StatsOptions>('/stats/options', { signal, silent: true }),
        staleTime: 0,
        retry: false,
        // Jamais mise en pause hors ligne puis relancée seule au retour du réseau (contre-revue 1, constat 5).
        networkMode: 'always',
      })
    } catch (error) {
      if (n !== cycle.current) return 'ok'
      signalRefusal(error)
      setStepFailed(true)
      return outcomeOfError(error)
    }
    if (n !== cycle.current) return 'ok'
    const event = latestEvent(events.events)
    if (!event) {
      // Lectures réussies : plus aucun événement. L'ancien repli et son lien disparaissent (constat 5).
      setFallback({ kind: 'none' })
      setStepFailed(false)
      return 'ok'
    }
    if (interrupted()) return 'pending'
    try {
      const data = await queryClient.fetchQuery({
        queryKey: [...STATS_KEY, fallbackUrl(event)],
        queryFn: ({ signal }) => apiRequest<Overview>(fallbackUrl(event), { signal, silent: true }),
        staleTime: 0,
        retry: false,
        networkMode: 'always',
      })
      if (n === cycle.current) {
        setFallback({ kind: 'shown', event, data, at: Date.now() })
        setStepFailed(false)
      }
      return 'ok'
    } catch (error) {
      if (n !== cycle.current) return 'ok'
      signalRefusal(error)
      setStepFailed(true)
      return outcomeOfError(error)
    }
  }

  // OUVERTURE seulement : après la première lecture par défaut RÉUSSIE ET FAITE À L'OUVERTURE (jamais d'après
  // une réponse ancienne du cache ; contre-revue 2 du code T-62, constat 3), un premier repli s'il n'y a pas
  // d'événement courant. Les bascules suivantes ne passent que par les cycles de l'actualisation.
  const opened = useRef(false)
  const freshlyRead = base.isFetchedAfterMount && base.isSuccess && !base.isFetching
  useEffect(() => {
    if (!freshlyRead || opened.current) return
    opened.current = true
    if (!noCurrent) return
    cycle.current += 1
    void fallbackSteps(cycle.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freshlyRead])

  // Un cycle : requête par défaut, puis (sans événement courant) les étapes du repli.
  const refresh = async (): Promise<RefreshOutcome> => {
    cycle.current += 1
    const n = cycle.current
    const first = await base.refetch()
    if (n !== cycle.current) return 'ok'
    if (outcomeOf([first]) === 'stop') return 'stop'
    // Lecture par défaut en échec : rien ne dépend de sa réponse ancienne ; derniers chiffres gardés avec le
    // bandeau (contre-revue 1, constat 2).
    if (first.isError || !first.data) return 'ok'
    if (first.data.event_ids.length > 0) {
      // Courant affiché : l'ancien repli est oublié ; il ne reviendra jamais à une bascule (constat 3).
      setFallback({ kind: 'idle' })
      return 'ok'
    }
    return fallbackSteps(n)
  }
  useAutoRefresh({ refresh, enabled: true })

  const candidate: Shown | null =
    base.data && base.data.event_ids.length > 0
      ? { data: base.data, at: base.dataUpdatedAt, fallback: null }
      : noCurrent && fallback.kind === 'shown'
        ? { data: fallback.data, at: fallback.at, fallback: fallback.event }
        : null
  // Courant publié, QUELLE QUE SOIT la lecture qui l'apporte : l'ancien repli est oublié et ne reviendra jamais
  // à une bascule (contre-revue 2 du code T-62, constat 3).
  if (base.data && base.data.event_ids.length > 0 && fallback.kind !== 'idle') setFallback({ kind: 'idle' })
  // Pendant une bascule (repli ↔ courant), l'ancienne réponse reste affichée avec son propre libellé ; plus
  // aucun événement (lectures réussies) : rien n'est affiché.
  const [shown, setShown] = useState<Shown | null>(null)
  if (candidate && (shown === null || candidate.data !== shown.data || candidate.at !== shown.at || candidate.fallback?.id !== shown.fallback?.id)) setShown(candidate)
  const empty = noCurrent && fallback.kind === 'none'
  if (empty && shown !== null) setShown(null)

  const eventLabel = shown?.data.filters.find((p) => p.key === 'events')?.values.join(', ')
  // Lien vers l'événement AFFICHÉ, courant comme de repli (revue du code T-62, constat 6).
  const statsLink = shown ? `/statistiques${addressFrom({ ...EMPTY_STATE, event_ids: shown.data.event_ids.map(String) })}` : null
  // « Réessayer » : un cycle complet, depuis la lecture par défaut (contre-revue 1, constat 2).
  const retry = () => {
    void refresh()
  }

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Tableau de bord</h1>
          {eventLabel && <p className="mt-1 text-sm text-slate-600">{eventLabel}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {readOnly && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">Lecture seule</span>}
          <UpdatedAt at={shown?.at} />
        </div>
      </header>

      {shown?.fallback && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertGlyph className="h-4 w-4 shrink-0" />
          Aucun événement courant : dernier événement affiché ({dateFr(shown.fallback.date)}).
        </p>
      )}

      <WatchBlock />

      <Body shown={shown} empty={empty} failed={base.isError || (noCurrent && stepFailed)} error={base.error} retry={retry} />

      {shown && statsLink && (
        <div className="flex justify-end">
          <Link to={statsLink} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50">
            Voir les statistiques détaillées
            <ArrowRightGlyph className="h-4 w-4" />
          </Link>
        </div>
      )}
    </>
  )
}

function Body({ shown, empty, failed, error, retry }: { shown: Shown | null; empty: boolean; failed: boolean; error: unknown; retry: () => void }) {
  if (empty) {
    // Échec signalé même quand le dernier résultat était « aucun événement » (contre-revue 1, constat 2).
    return (
      <div className="space-y-4">
        {failed && <StaleBanner />}
        <EmptyState icon={<CalendarGlyph className="h-6 w-6" />} title="Aucun événement pour l’instant.">
          <p className="text-sm text-slate-600">Le tableau de bord se remplira dès qu’un événement sera créé.</p>
        </EmptyState>
      </div>
    )
  }
  if (!shown && failed) {
    return (
      <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="Le tableau de bord n’a pas pu être chargé." tone="error">
        <p role="alert" className="text-sm text-red-800">
          {error instanceof ApiError && error.message ? error.message : 'Une erreur est survenue.'}
        </p>
        <button type="button" onClick={retry} className="min-h-10 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">
          Réessayer
        </button>
      </EmptyState>
    )
  }
  if (!shown) {
    return (
      <div role="status" aria-label="Chargement…" className="space-y-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200/70 motion-safe:animate-pulse" />
          ))}
        </div>
        <div className="h-56 rounded-2xl bg-slate-200/60 motion-safe:animate-pulse" />
      </div>
    )
  }
  return (
    <div className="space-y-4 motion-safe:animate-fade-in">
      {failed && <StaleBanner />}
      <OverviewContent d={shown.data} charts={false} />
    </div>
  )
}

function StaleBanner() {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
      <AlertGlyph className="h-4 w-4 shrink-0" />
      <span>Actualisation impossible : vous voyez les derniers chiffres chargés. Nouvel essai automatique à la prochaine actualisation.</span>
    </div>
  )
}
