import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useMe } from '../auth/queries'
import CvActions from '../cv/CvActions'
import CvHistoryPanel from '../cv/CvHistoryPanel'
import CvImportBanner from '../cv/CvImportBanner'
import CvViewer from '../cv/CvViewer'
import { cvFileName } from '../cv/pdf'
import { CV_HISTORY, CV_UPLOAD, LATEST_IMPORT_KEY, countImport, createImport, cvLabel, isImportActive, useLatestImport, type ImportSelection, type LatestImport } from '../cv/api'
import { useCvOperations } from '../cv/useCvOperations'
import { ApiError } from '../lib/api'
import { EMPTY_FILTERS, filtersBody, useLearners, type Learner, type LearnerFilters } from '../learners/api'
import { useReferentialOptions, type ReferentialOption } from '../referentials/api'

const button = 'min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50'
const primary = 'min-h-9 rounded-lg bg-teal-700 px-3 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50'

/** Confirmation d'un import de groupe : clé créée à l'ouverture, réutilisée si la réponse se perd. */
interface ImportDialog {
  selection: ImportSelection
  key: string
  count?: number
  pending: boolean
  error?: string
}

const HIDDEN_IMPORT_KEY = 'jobdating.cv-import.hidden'

function readHiddenImport(): number | null {
  try {
    const value = Number(localStorage.getItem(HIDDEN_IMPORT_KEY))
    return Number.isInteger(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return Object.values(e.errors ?? {}).flat()[0] ?? e.message
  return 'Une erreur est survenue. Réessayez dans quelques instants.'
}

/**
 * CV des apprenants (CV-01, CV-04, maquette cme-01 ; T-20) : administrateur et équipe CME. Le dernier
 * CV ajouté remplace le précédent. Import depuis la plateforme CME (T-22) : par ligne, par sélection ou
 * pour tout le filtre, avec comptage serveur et bandeau « Dernier import ». Le serveur reste juge des droits.
 */
export default function CvPage() {
  const { data: me } = useMe()
  const canUpload = me?.permissions.includes(CV_UPLOAD) ?? false
  const canHistory = me?.permissions.includes(CV_HISTORY) ?? false
  const [filters, setFilters] = useState<LearnerFilters>({ ...EMPTY_FILTERS, cv: '' })
  const [page, setPage] = useState(1)
  const [history, setHistory] = useState<Learner | null>(null)
  // CV affiché (T-21) : identifiant seulement ; la version vient de la ligne à jour de la liste.
  const [viewing, setViewing] = useState<number | null>(null)
  const ops = useCvOperations()
  const queryClient = useQueryClient()
  const latest = useLatestImport(canUpload)
  const importEnabled = canUpload && latest.data?.enabled === true
  const [checked, setChecked] = useState<number[]>([])
  const [wholeFilter, setWholeFilter] = useState(false)
  const [dialog, setDialog] = useState<ImportDialog | null>(null)
  // Message « Import lancé » lié à l'import créé : affiché seulement tant que cet import est en cours.
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null)
  // Bandeau masqué (import terminé ou interrompu) : mémorisé dans ce navigateur, revient au prochain import.
  const [hiddenImport, setHiddenImport] = useState<number | null>(readHiddenImport)
  const request = useRef(0)
  const current = latest.data?.data ?? null
  const noticeText = notice && current?.id === notice.id && isImportActive(current) ? notice.text : null
  const hideBanner = (id: number) => {
    setHiddenImport(id)
    try {
      localStorage.setItem(HIDDEN_IMPORT_KEY, String(id))
    } catch {
      // Stockage indisponible : masqué jusqu'au rechargement de la page seulement.
    }
  }

  const list = useLearners(filters, page)
  const campuses = useReferentialOptions('campus', true)
  const filieres = useReferentialOptions('filieres', true)
  const classes = useReferentialOptions('classes', true)
  const rows = list.data?.data ?? []
  const meta = list.data?.meta
  const withoutCv = list.data?.counts?.without_cv
  const withCv = list.data?.counts?.with_cv
  const viewed = rows.find((r) => r.id === viewing)
  const pageIds = rows.map((r) => r.id)
  const allChecked = pageIds.length > 0 && pageIds.every((id) => checked.includes(id))
  const columns = importEnabled ? 5 : 4

  /** Sélection vidée (changement de filtre ou de page, fin d'import) ; réponses en attente ignorées. */
  const clearSelection = () => {
    request.current++
    setChecked([])
    setWholeFilter(false)
    setDialog(null)
  }

  const change = (next: Partial<LearnerFilters>) => {
    setViewing(null)
    clearSelection()
    setFilters((f) => ({ ...f, ...next }))
    setPage(1)
  }

  const goTo = (next: number) => {
    clearSelection()
    setPage(next)
  }

  const toggle = (id: number) => {
    request.current++
    setDialog(null)
    setChecked((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
  }

  const refreshLatest = (e: unknown) => {
    if (e instanceof ApiError && (e.code === 'import_running' || e.code === 'cme_disabled')) {
      void queryClient.invalidateQueries({ queryKey: LATEST_IMPORT_KEY })
    }
  }

  const openImport = async (selection: ImportSelection, whole: boolean) => {
    const id = ++request.current
    setNotice(null)
    setWholeFilter(whole)
    if (whole) setChecked([])
    setDialog({ selection, key: crypto.randomUUID(), pending: true })
    try {
      const count = await countImport(selection)
      if (id === request.current) setDialog((d) => d && { ...d, count, pending: false })
    } catch (e) {
      if (id === request.current) setDialog((d) => d && { ...d, pending: false, error: errorMessage(e) })
      refreshLatest(e)
    }
  }

  const confirmImport = async () => {
    if (!dialog || dialog.pending) return
    const id = ++request.current
    setDialog({ ...dialog, pending: true, error: undefined })
    try {
      const created = await createImport(dialog.selection, dialog.key)
      // Revue Codex T-22, constat 3 : réponse d'une demande abandonnée → simple relecture du dernier
      // import ; sinon écriture, jamais vers un import plus ancien que celui déjà connu.
      if (id !== request.current) {
        void queryClient.invalidateQueries({ queryKey: LATEST_IMPORT_KEY })
        return
      }
      queryClient.setQueryData<LatestImport>(LATEST_IMPORT_KEY, (known) =>
        known?.data && known.data.id > created.id ? known : { data: created, enabled: known?.enabled ?? true },
      )
      clearSelection()
      setNotice({ id: created.id, text: `Import lancé pour ${created.total} apprenant(s).` })
    } catch (e) {
      // Même clé conservée : un nouvel essai après une réponse perdue renvoie le même import.
      if (id === request.current) setDialog({ ...dialog, pending: false, error: errorMessage(e) })
      refreshLatest(e)
    }
  }

  const select = (key: 'campus_id' | 'filiere_id' | 'class_id', label: string, options: ReferentialOption[] | undefined) => (
    <select aria-label={label} value={filters[key]} onChange={(e) => change({ [key]: e.target.value })} className="min-h-9 rounded-full border border-slate-300 bg-white px-3 text-sm">
      <option value="">{label}</option>
      {(options ?? []).map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
          {o.active ? '' : ' (inactive)'}
        </option>
      ))}
    </select>
  )

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">CV des apprenants</h1>
        <p className="text-slate-600">Le dernier CV ajouté remplace le précédent. Seule la dernière version est conservée.</p>
      </div>

      {canUpload && latest.isError && !latest.data && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-red-800">
            L’état de l’import depuis la plateforme CME n’a pas pu être chargé.
          </p>
          <button type="button" className={button} onClick={() => void latest.refetch()}>
            Réessayer
          </button>
        </div>
      )}
      {canUpload && latest.data && !latest.data.enabled && <p className="text-sm text-slate-600">Import depuis la plateforme CME non activé.</p>}
      {canUpload && current && (isImportActive(current) || current.id !== hiddenImport) && <CvImportBanner current={current} onHide={() => hideBanner(current.id)} />}
      {noticeText && (
        <p role="status" className="text-sm text-green-800">
          {noticeText}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {/* Liste « CV » (validée le 30/11, au lieu du seul bouton « Sans CV » de la maquette cme-01). */}
        <select
          aria-label="CV"
          value={filters.cv ?? ''}
          onChange={(e) => change({ cv: e.target.value as LearnerFilters['cv'] })}
          className={`min-h-9 rounded-full border bg-white px-3 text-sm ${filters.cv ? 'border-teal-700 font-semibold text-teal-800' : 'border-slate-300'}`}
        >
          <option value="">CV : tous</option>
          <option value="with">Avec CV{withCv !== undefined ? ` (${withCv})` : ''}</option>
          <option value="without">Sans CV{withoutCv !== undefined ? ` (${withoutCv})` : ''}</option>
        </select>
        {select('campus_id', 'Campus', campuses.data)}
        {select('filiere_id', 'Filière', filieres.data)}
        {select('class_id', 'Classe', classes.data)}
        <input
          type="search"
          aria-label="Rechercher un apprenant"
          placeholder="Rechercher (nom, e-mail)"
          value={filters.search}
          onChange={(e) => change({ search: e.target.value })}
          className="min-h-9 min-w-56 flex-1 rounded-lg border border-slate-300 px-3"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <section className="space-y-3">
          {importEnabled && meta && meta.total > 0 && (
            <div role="region" aria-label="Import depuis la plateforme CME" className="space-y-3 rounded-2xl border border-teal-200 bg-teal-50 p-4">
              <div className="flex flex-wrap items-center gap-2">
                {checked.length > 0 && (
                  <button type="button" className={button} onClick={() => void openImport({ ids: checked }, false)}>
                    Importer depuis la plateforme CME ({checked.length} sélectionné(s))
                  </button>
                )}
                <button type="button" className={button} onClick={() => void openImport({ filters: filtersBody(filters) }, true)}>
                  Importer tout le filtre ({meta.total})
                </button>
                {(checked.length > 0 || wholeFilter) && (
                  <button type="button" className={button} onClick={clearSelection}>
                    Vider la sélection
                  </button>
                )}
              </div>
              {dialog && (
                <div role="dialog" aria-label="Confirmer l’import depuis la plateforme CME" className="rounded-lg border border-slate-300 bg-white p-4">
                  {dialog.count === undefined && dialog.pending && <p className="text-sm text-slate-600">Comptage des apprenants…</p>}
                  {dialog.count !== undefined && (
                    <p className="text-sm">
                      {dialog.count} apprenant(s) à importer depuis la plateforme CME. Un apprenant sans CV validé sur la plateforme garde son CV actuel.
                    </p>
                  )}
                  {dialog.error && (
                    <p role="alert" className="mt-2 text-sm text-red-800">
                      {dialog.error}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {dialog.count !== undefined && dialog.count > 0 && (
                      <button type="button" className={primary} disabled={dialog.pending} onClick={() => void confirmImport()}>
                        {dialog.pending ? 'Lancement…' : 'Confirmer l’import'}
                      </button>
                    )}
                    <button
                      type="button"
                      className={button}
                      onClick={() => {
                        request.current++
                        setDialog(null)
                        setWholeFilter(false)
                      }}
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="text-slate-600">
                <tr>
                  {importEnabled && (
                    <th className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Sélectionner la page"
                        checked={allChecked}
                        disabled={wholeFilter}
                        onChange={() => {
                          request.current++
                          setDialog(null)
                          setChecked(allChecked ? [] : pageIds)
                        }}
                      />
                    </th>
                  )}
                  <th className="px-4 py-3">Apprenant</th>
                  <th className="px-4 py-3">Filière</th>
                  <th className="px-4 py-3">CV</th>
                  <th className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.isLoading && (
                  <tr>
                    <td colSpan={columns} className="px-4 py-6 text-slate-600">
                      Chargement…
                    </td>
                  </tr>
                )}
                {list.isError && (
                  <tr>
                    <td colSpan={columns} className="px-4 py-6">
                      <p role="alert" className="text-red-800">
                        {list.error instanceof ApiError ? list.error.message : 'La liste n’a pas pu être chargée.'}
                      </p>
                      <button type="button" className={`${button} mt-2`} onClick={() => void list.refetch()}>
                        Réessayer
                      </button>
                    </td>
                  </tr>
                )}
                {list.isSuccess && rows.length === 0 && (
                  <tr>
                    <td colSpan={columns} className="px-4 py-6 text-slate-600">
                      Aucun apprenant.
                    </td>
                  </tr>
                )}
                {rows.map((l) => (
                  <tr key={l.id} className="border-t border-slate-100 align-top">
                    {importEnabled && (
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Sélectionner ${l.first_name} ${l.last_name}`}
                          checked={wholeFilter || checked.includes(l.id)}
                          disabled={wholeFilter}
                          onChange={() => toggle(l.id)}
                        />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <p className="font-semibold">
                        {l.first_name} {l.last_name}
                      </p>
                      <p className="text-slate-600">
                        {l.campus.label} · {l.school_class.label}
                      </p>
                    </td>
                    <td className="px-4 py-3">{l.filiere.label}</td>
                    <td className={`px-4 py-3 font-semibold ${l.cv ? 'text-teal-800' : 'text-amber-800'}`}>{cvLabel(l.cv)}</td>
                    <td className="px-4 py-3">
                      {l.cv && (
                        <div className="mb-2 flex justify-end">
                          <button type="button" className={button} aria-label={`Voir le CV de ${l.first_name} ${l.last_name}`} onClick={() => setViewing(l.id)}>
                            Voir
                          </button>
                        </div>
                      )}
                      <CvActions learner={l} ops={ops} canUpload={canUpload} canImport={importEnabled} onHistory={canHistory ? () => setHistory(l) : undefined} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {meta && meta.last_page > 1 && (
            <nav aria-label="Pagination" className="flex items-center gap-2">
              <button type="button" className={button} disabled={page <= 1} onClick={() => goTo(page - 1)}>
                Précédent
              </button>
              <span className="text-sm">
                Page {meta.current_page} sur {meta.last_page}
              </span>
              <button type="button" className={button} disabled={page >= meta.last_page} onClick={() => goTo(page + 1)}>
                Suivant
              </button>
            </nav>
          )}
        </section>
        <div className="space-y-4">
          {viewed?.cv && (
            <aside aria-label={`CV de ${viewed.first_name} ${viewed.last_name}`} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-bold">
                  CV · {viewed.first_name} {viewed.last_name}
                </h2>
                <button type="button" className={button} onClick={() => setViewing(null)}>
                  Fermer
                </button>
              </div>
              <CvViewer
                key={`${viewed.id}:${viewed.cv.version}`}
                owner={viewed.id}
                version={viewed.cv.version}
                title={`${viewed.first_name} ${viewed.last_name}`}
                fileName={cvFileName(viewed.first_name, viewed.last_name)}
                onOutdated={() => void list.refetch()}
              />
            </aside>
          )}
          {history && <CvHistoryPanel key={history.id} learner={history} onClose={() => setHistory(null)} />}
        </div>
      </div>
    </div>
  )
}
