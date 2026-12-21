import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useMyLearnerEvent } from '../events/api'
import { GridGlyph, ListGlyph } from '../companies/ui'
import { LearnerCompanyCard, LearnerCompanyRow, SuggestedCount } from '../learner/LearnerCompanyCard'
import { MISSING, applyFilters, floorOptions, normalize, readMetFilter, sectorOptions, type FilterOption } from '../learner/companyFilters'

const select = 'mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2'
const button = 'min-h-9 cursor-pointer rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50'

type View = 'cards' | 'list'
const VIEW_KEY = 'jobdating.entreprises.vue'

/** Présentation choisie sur ordinateur (T-47) : cartes par défaut, mémorisée dans ce navigateur seulement. */
function readView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'cards'
  } catch {
    return 'cards'
  }
}

/** Valeur de filtre lue dans l'adresse, normalisée comme les options (plan v1.1, § 3.2 bis). */
function readFilter(raw: string | null, prefix: 's:' | 'f:'): string {
  if (raw === null || raw === '') return ''
  if (raw === MISSING) return MISSING
  return raw.startsWith(prefix) ? `${prefix}${normalize(raw.slice(2))}` : raw
}

/**
 * « Entreprises présentes » de l'apprenant (APP-01, maquette apprenant-02, T-40) : les entreprises de
 * l'événement COURANT auquel il est inscrit (même réponse et même cache que « Ma journée »), suggérées
 * d'abord. Recherche et filtres dans le navigateur ; leur état est dans l'adresse (retour arrière).
 */
export default function LearnerCompaniesPage() {
  const day = useMyLearnerEvent()
  const [params, setParams] = useSearchParams()
  const [view, setViewState] = useState<View>(readView)
  const setView = (next: View) => {
    setViewState(next)
    try {
      localStorage.setItem(VIEW_KEY, next)
    } catch {
      // Stockage indisponible (navigation privée) : le choix vaut pour cette page seulement.
    }
  }
  const q = params.get('q') ?? ''
  const sector = readFilter(params.get('secteur'), 's:')
  const floor = readFilter(params.get('etage'), 'f:')
  // T-40b : « Rencontre » ; une valeur inconnue vaut « Toutes » (retirée de l'adresse ci-dessous).
  const rawMet = params.get('rencontre')
  const met = readMetFilter(rawMet)

  // Ouverte depuis le bas de « Ma journée » (« Tout voir ») : on part du haut, où sont la recherche et les filtres.
  useEffect(() => {
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
  }, [])

  const companies = useMemo(() => day.data?.companies ?? [], [day.data])
  const sectors = useMemo(() => sectorOptions(companies), [companies])
  const floors = useMemo(() => floorOptions(companies), [companies])
  const shown = useMemo(() => applyFilters(companies, { q, sector, floor, met }), [companies, q, sector, floor, met])
  const suggestedCount = companies.filter((c) => c.suggested).length
  const filtered = q.trim() !== '' || sector !== '' || floor !== '' || met !== ''

  // Constat 2 de la revue du plan : valeurs inconnues retirées seulement après une lecture RÉUSSIE avec
  // un événement ; la recherche et les filtres encore valides sont gardés ; rien pendant un chargement,
  // une erreur ou sans événement. Revue du code, constat 1 : une liste en cache reste « réussie » pendant
  // une relecture ; on attend donc que la lecture soit À L'ARRÊT (`fetchStatus` « idle » : ni en cours, ni
  // suspendue hors connexion — contre-revue), sinon un filtre valide pour la nouvelle liste serait retiré
  // d'après l'ancienne.
  const ready = day.isSuccess && day.fetchStatus === 'idle' && day.data != null
  useEffect(() => {
    if (!ready) return
    const known = (value: string, list: FilterOption[]) => value === '' || list.some((o) => o.value === value)
    const next = new URLSearchParams(params)
    let changed = false
    if (!known(sector, sectors)) {
      next.delete('secteur')
      changed = true
    }
    if (!known(floor, floors)) {
      next.delete('etage')
      changed = true
    }
    if (rawMet !== null && met === '') {
      next.delete('rencontre')
      changed = true
    }
    if (changed) setParams(next, { replace: true })
  }, [ready, sector, floor, sectors, floors, rawMet, met, params, setParams])

  const update = (key: 'q' | 'secteur' | 'etage' | 'rencontre', value: string) => {
    const next = new URLSearchParams(params)
    if (value === '') next.delete(key)
    else next.set(key, value)
    setParams(next, { replace: key === 'q' })
  }

  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Entreprises présentes</h1>
        <p className="text-slate-600">Retrouvez les entreprises de la journée et leur emplacement.</p>
      </div>

      {day.isPending && <p className="text-slate-600">Chargement…</p>}
      {day.isError && !day.data && (
        <div>
          <p role="alert" className="text-red-800">
            Les entreprises n’ont pas pu être chargées.
          </p>
          <button type="button" onClick={() => void day.refetch()} className={`${button} mt-2`}>
            Réessayer
          </button>
        </div>
      )}
      {day.isError && day.data != null && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <span>Actualisation impossible : vous voyez les dernières informations connues, qui peuvent avoir changé.</span>
          <button type="button" onClick={() => void day.refetch()} className="cursor-pointer font-semibold underline">
            Réessayer
          </button>
        </div>
      )}
      {day.isSuccess && day.data === null && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-700">Aucun événement ne vous concerne pour le moment.</p>}

      {day.data && (
        <>
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div>
              <label htmlFor="company-search" className="block font-semibold text-slate-700">
                Rechercher une entreprise
              </label>
              <input
                id="company-search"
                type="search"
                value={q}
                placeholder="Nom de l’entreprise"
                onChange={(e) => update('q', e.target.value)}
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="min-w-0">
                <label htmlFor="company-sector" className="block text-sm font-semibold text-slate-700">
                  Secteur
                </label>
                <select id="company-sector" value={sector} onChange={(e) => update('secteur', e.target.value)} className={select}>
                  <option value="">Tous</option>
                  {sectors.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label htmlFor="company-floor" className="block text-sm font-semibold text-slate-700">
                  Étage
                </label>
                <select id="company-floor" value={floor} onChange={(e) => update('etage', e.target.value)} className={select}>
                  <option value="">Tous</option>
                  {floors.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.value === MISSING ? o.label : `Étage ${o.label}`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <label htmlFor="company-met" className="block text-sm font-semibold text-slate-700">
                  Rencontre
                </label>
                <select id="company-met" value={met} onChange={(e) => update('rencontre', e.target.value)} className={select}>
                  <option value="">Toutes</option>
                  <option value="oui">Rencontrées</option>
                  <option value="non">Pas encore rencontrées</option>
                </select>
              </div>
            </div>
            {filtered && (
              <button type="button" onClick={() => setParams(new URLSearchParams(), { replace: true })} className={button}>
                Effacer les filtres
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold">
              {filtered ? `${shown.length} résultat${shown.length > 1 ? 's' : ''} sur ${companies.length}` : `${companies.length} entreprise${companies.length > 1 ? 's' : ''}`}
            </h2>
            {!filtered && <SuggestedCount count={suggestedCount} />}
            {/* Bascule sur ordinateur seulement (choix du 02/12) : sur mobile, toujours les cartes. */}
            {shown.length > 0 && (
              <div role="group" aria-label="Affichage" className="ml-auto hidden items-center gap-1 rounded-full bg-slate-100 p-1 lg:inline-flex">
                {(
                  [
                    ['cards', 'Cartes', <GridGlyph key="c" />],
                    ['list', 'Liste', <ListGlyph key="l" />],
                  ] as const
                ).map(([value, label, icon]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={view === value}
                    onClick={() => setView(value)}
                    className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition ${view === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                  >
                    {icon}
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {companies.length === 0 && <p className="text-slate-600">Les entreprises seront bientôt annoncées.</p>}
          {companies.length > 0 && shown.length === 0 && <p className="text-slate-600">Aucune entreprise ne correspond à votre recherche.</p>}
          {shown.length > 0 && (
            <>
              {/* Cartes : toujours sur mobile ; sur ordinateur, si la vue Cartes est choisie (par défaut). */}
              <ul className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 ${view === 'list' ? 'lg:hidden' : ''}`} aria-label="Entreprises présentes">
                {shown.map((c) => (
                  <LearnerCompanyCard key={c.id} company={c} />
                ))}
              </ul>
              {view === 'list' && (
                <ul className="hidden divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:block" aria-label="Entreprises présentes, vue en liste">
                  {shown.map((c) => (
                    <LearnerCompanyRow key={c.id} company={c} />
                  ))}
                </ul>
              )}
            </>
          )}
          <p>
            <Link to="/ma-journee" className="text-sm font-semibold text-indigo-700 underline">
              Retour à « Ma journée »
            </Link>
          </p>
        </>
      )}
    </section>
  )
}
