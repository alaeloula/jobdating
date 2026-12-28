import { useEffect } from 'react'
import { Link } from 'react-router'
import { CompanyAvatar } from '../companies/CompanyBadges'
import { civilDate, meetingTime, rankLabel, useLearnerPassages } from '../learner/passagesApi'
import { startDateTime } from '../lib/passageTime'

const button = 'min-h-9 cursor-pointer rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50'

/**
 * « Mes passages » de l'apprenant (APP-02, maquette apprenant, T-40b) : les entreprises qu'il a rencontrées,
 * par événement, avec la date et l'heure de chaque rencontre. Aucun statut, aucune évaluation, suite,
 * opportunité ni commentaire (RG-EVA-04, PC-12) : seuls les champs de la liste blanche du serveur sont affichés.
 */
export default function LearnerPassagesPage() {
  const passages = useLearnerPassages()
  const groups = passages.data ?? []
  // Revue du code, constat 1 : une relecture en échec garde le résultat précédent. Sans ligne à montrer
  // (rien en mémoire, ou une liste vide) → erreur et « Réessayer » ; avec des lignes → bandeau « dernières
  // informations connues ». L'état vide n'est affiché qu'après une lecture réussie.
  const failed = passages.isError
  const empty = groups.length === 0
  // Contre-revue 1, constat 1 : pendant une lecture (relecture au retour, nouvel essai automatique ou demandé),
  // une liste vide connue n'est pas présentée comme le résultat : chargement à la place ; l'état vide attend
  // la fin d'une lecture réussie ; « Réessayer » est désactivé tant que la lecture est en cours.
  const fetching = passages.isFetching
  // Contre-revue 2, constat 1 : une lecture EN PAUSE hors connexion (`fetchStatus` « paused ») n'est pas
  // terminée non plus : l'état vide attend une lecture À L'ARRÊT (« idle »), comme le filtre de « Entreprises ».
  const paused = passages.fetchStatus === 'paused'
  const busy = passages.fetchStatus !== 'idle'
  const loading = passages.isPending || (empty && busy && !failed)
  const retryLabel = fetching ? 'Nouvel essai…' : paused ? 'En attente du réseau…' : 'Réessayer'

  // Revue du code, constat 2 : ouverte depuis un autre onglet, la page part du haut (groupes récents d'abord).
  useEffect(() => {
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
  }, [])

  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Mes passages</h1>
        <p className="text-slate-600">Les entreprises que vous avez rencontrées.</p>
      </div>

      {loading && paused && (
        <p role="status" className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-700">
          En attente du réseau : vos passages seront chargés au retour de la connexion.
        </p>
      )}
      {loading && !paused && (
        <div role="status" aria-label="Chargement…" className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 rounded-2xl bg-slate-200/70 motion-safe:animate-pulse" />
          ))}
        </div>
      )}
      {paused && !empty && !failed && (
        <p role="status" className="rounded-xl bg-white px-4 py-3 text-sm text-slate-700 ring-1 ring-slate-200">
          Hors connexion : vous voyez les dernières informations connues ; elles seront mises à jour au retour du réseau.
        </p>
      )}
      {failed && empty && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4">
          <p className="text-red-800">
            Vos passages n’ont pas pu être chargés.
          </p>
          <button type="button" disabled={busy} onClick={() => void passages.refetch()} className={`${button} mt-2 disabled:cursor-wait disabled:opacity-60`}>
            {retryLabel}
          </button>
        </div>
      )}
      {failed && !empty && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <span>Actualisation impossible : vous voyez les dernières informations connues, qui peuvent avoir changé.</span>
          <button type="button" disabled={busy} onClick={() => void passages.refetch()} className="cursor-pointer font-semibold underline disabled:cursor-wait disabled:no-underline disabled:opacity-60">
            {retryLabel}
          </button>
        </div>
      )}
      {passages.isSuccess && empty && !busy && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-700">
          <p>Vous n’avez encore rencontré aucune entreprise.</p>
          <Link to="/ma-journee/entreprises" className="mt-2 inline-block text-sm font-semibold text-indigo-700 underline">
            Voir les entreprises présentes
          </Link>
        </div>
      )}

      {groups.map((group) => (
        <section key={group.event.id} aria-label={`${group.event.name}, ${civilDate(group.event.date)}`} className="space-y-2">
          <h2 className="flex flex-wrap items-baseline gap-x-2 text-base font-bold text-slate-900">
            <span className="[overflow-wrap:anywhere]">{group.event.name}</span>
            <span className="text-sm font-normal text-slate-500">{civilDate(group.event.date)}</span>
          </h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {group.passages.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                <CompanyAvatar company={p.company} />
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold text-slate-900 [overflow-wrap:anywhere]">{p.company.name}</p>
                  <p className="text-sm text-slate-600">{startDateTime(p, meetingTime)}</p>
                </div>
                {p.rank > 1 && <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">{rankLabel(p.rank)}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  )
}
