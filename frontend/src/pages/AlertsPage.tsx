import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { primary, secondary } from '../agreements/styles'
import {
  aboutCompanies, addressFrom, ALERT_LABEL, ALERT_LISTS, ALERTS_NOTIFY, ALERTS_SETTINGS, eventFrom, forgetAttempt, isWritable, keepAttempt, labelOf, readAttempt, ruleOf, stateFrom, useAlerts,
  type AlertBoard, type AlertPage, type AlertState, type Attempt, type CompanyAlert, type LearnerAlert, type ShownList,
} from '../alerts/api'
import { AlertListIcon, SettingsIcon } from '../alerts/icons'
import NotifyDialog, { UNCONFIRMED } from '../alerts/NotifyDialog'
import SettingsDialog from '../alerts/SettingsDialog'
import { useMe } from '../auth/queries'
import type { RoleName } from '../auth/types'
import { AlertGlyph, CalendarGlyph, CheckGlyph, EmptyState } from '../companies/ui'
import { formatDate, placementLabel } from '../events/api'
import { BellIcon } from '../layout/icons'
import { ApiError } from '../lib/api'
import { outcomeOf, useAutoRefresh } from '../lib/autoRefresh'
import UpdatedAt from '../lib/UpdatedAt'
import { newDraft, people, sentAt } from '../notifications/api'
import Compose, { type Audience } from '../notifications/Compose'
import MultiSelect, { type Choice } from '../stats/MultiSelect'
import { ACCOUNT_LABELS, average, plural } from '../stats/statsApi'

const DASHBOARD_GLOBAL = 'dashboard.global'
/** Lignes affichées d'abord ; la suite est déjà chargée. */
const FIRST = 50

/** Alertes de l'événement courant (STAT-06 et NOTIF-02, T-42) : une liste à la fois, relue toutes les 60 s. */
export default function AlertsPage() {
  const { data: me } = useMe()
  if (!me) return null
  if (!me.permissions.includes(DASHBOARD_GLOBAL)) {
    return (
      <section className="space-y-3">
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Alertes</h1>
        <p className="text-sm text-slate-600">Les alertes ne sont pas disponibles pour votre compte.</p>
      </section>
    )
  }
  const staff = (me.role === 'administrateur' || me.role === 'cme') && me.permissions.includes(ALERTS_NOTIFY)
  return <Alerts key={me.id} userId={me.id} role={me.role} canSend={staff} canSet={me.role === 'administrateur' && me.permissions.includes(ALERTS_SETTINGS)} />
}

type Dialog = 'notify' | 'settings' | { audience: Audience } | null

function Alerts({ userId, role, canSend, canSet }: { userId: number; role: RoleName; canSend: boolean; canSet: boolean }) {
  const [params, setParams] = useSearchParams()
  const state = stateFrom(params)
  const query = useAlerts<AlertPage>(state)
  useAutoRefresh({ refresh: async () => outcomeOf([await query.refetch()]), enabled: true })
  const [dialog, setDialog] = useState<Dialog>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [draft, setDraft] = useState(newDraft)
  const [pending, setPending] = useState(() => readAttempt(userId))
  const start = (attempt: Attempt) => {
    const kept = keepAttempt(userId, attempt)
    if (kept) setPending(attempt)
    return kept
  }
  const settle = () => {
    forgetAttempt(userId)
    setPending(null)
  }
  const d = query.data
  // Réponse de la liste DEMANDÉE ; sinon seuls les nombres, communs à toutes les listes, restent affichés.
  const current = query.isPlaceholderData ? undefined : d
  // Liste ouverte par une notification : le serveur dit laquelle des alertes a le même seuil.
  const list: ShownList = current?.list ?? state.list
  // Alerte reçue pour un autre événement : jamais présentée avec les apprenants de l'événement courant.
  const wanted = eventFrom(params)
  const other = d !== undefined && wanted !== null && d.event?.id !== wanted
  const canStart = canSend && !other && d?.phase === 'day'
  const open = !other && (d?.phase === 'day' || d?.phase === 'after')

  const go = (part: Partial<AlertState>) => {
    setNotice(null)
    setParams(addressFrom({ ...state, list, ...part }), { replace: true })
  }
  const show = (what: Dialog) => {
    setNotice(null)
    setDialog(what)
  }
  const done = (text: string) => {
    setDialog(null)
    setNotice(text)
    void query.refetch()
  }
  const write = () => {
    if (!current?.event || !isWritable(current.list)) return
    const names = (options: Choice[], chosen: string[]) => options.filter((o) => chosen.includes(o.value)).map((o) => o.label)
    const kept = [...names(toChoices(current.campuses), state.campuses), ...names(toChoices(current.filieres), state.filieres)]
    show({
      audience: {
        label: [ALERT_LABEL[current.list], ...kept].join(' · '),
        target: {
          target: 'alert_learners', event_id: current.event.id, list: current.list,
          ...(state.campuses.length ? { campus_ids: state.campuses.map(Number) } : {}),
          ...(state.filieres.length ? { filiere_ids: state.filieres.map(Number) } : {}),
        },
      },
    })
  }

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 data-agreements-title tabIndex={-1} className="text-2xl font-bold text-slate-900 outline-none sm:text-3xl">Alertes</h1>
          {d?.event && <p className="mt-1 text-sm text-slate-600">{d.event.name}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {role === 'direction' && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">Lecture seule</span>}
          {canSet && d && (
            <button type="button" onClick={() => show('settings')} className={secondary}>
              <SettingsIcon />
              Réglages
            </button>
          )}
          {canStart && !pending && (
            <button type="button" onClick={() => show('notify')} className={primary}>
              <BellIcon className="h-4 w-4" />
              Vérifier et prévenir l’équipe
            </button>
          )}
        </div>
      </header>

      {notice && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-emerald-200 motion-safe:animate-pop-in">
          <CheckGlyph className="h-4 w-4 shrink-0" />
          {notice}
        </p>
      )}
      {canSend && pending && dialog !== 'notify' && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <span className="flex items-start gap-2">
            <AlertGlyph className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{UNCONFIRMED}</span>
          </span>
          <button type="button" onClick={() => show('notify')} className="min-h-11 cursor-pointer font-semibold underline underline-offset-2">Reprendre cet envoi</button>
        </div>
      )}
      {query.isError && d && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <span className="flex items-start gap-2">
            <AlertGlyph className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Actualisation impossible : vous voyez les dernières alertes chargées.</span>
          </span>
          <button type="button" onClick={() => void query.refetch()} className="min-h-11 cursor-pointer font-semibold underline underline-offset-2">Réessayer</button>
        </div>
      )}

      {other && (
        <EmptyState icon={<CalendarGlyph className="h-6 w-6" />} title="Cette alerte concerne un autre événement.">
          <p className="text-sm text-slate-600">Cet événement n’est plus l’événement courant : sa liste n’est plus affichée ici.</p>
          <button type="button" onClick={() => go({})} className={primary}>Voir l’événement courant</button>
        </EmptyState>
      )}
      {!other && d?.phase === 'none' && (
        <EmptyState icon={<CalendarGlyph className="h-6 w-6" />} title="Aucun événement courant.">
          <p className="text-sm text-slate-600">Les alertes portent sur l’événement courant, le jour où il a lieu.</p>
        </EmptyState>
      )}
      {!other && d?.phase === 'before' && d.event && (
        <EmptyState icon={<CalendarGlyph className="h-6 w-6" />} title="Les alertes commencent le jour de l’événement.">
          <p className="text-sm text-slate-600">{d.event.name} : {formatDate(d.event.date)}</p>
        </EmptyState>
      )}
      {d && open && <Checks d={d} at={query.dataUpdatedAt} />}
      {(open || !d) && <Lists list={list} d={d} onPick={(next) => go({ list: next })} />}
      {!d && query.isError && (
        <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="Les alertes n’ont pas pu être chargées." tone="error">
          <p role="alert" className="text-sm text-red-800">{query.error instanceof ApiError ? query.error.message : 'Une erreur est survenue.'}</p>
          <button type="button" onClick={() => void query.refetch()} className={primary}>Réessayer</button>
        </EmptyState>
      )}
      {(open || (!d && !query.isError)) && (
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
          {d && <p className="text-sm text-slate-600">{ruleOf(list, d.settings)}</p>}
          {d && !aboutCompanies(list) && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <MultiSelect label="Campus" choices={toChoices(d.campuses)} selected={state.campuses} onChange={(campuses) => go({ campuses })} none="tous" />
              <MultiSelect label="Filière" choices={toChoices(d.filieres)} selected={state.filieres} onChange={(filieres) => go({ filieres })} none="toutes" />
              {canSend && current && isWritable(current.list) && current.rows.length > 0 && (
                <button type="button" onClick={write} className={`${secondary} sm:ml-auto`}>Écrire à ces apprenants</button>
              )}
            </div>
          )}
          {current ? (
            <Rows key={`${current.list}${addressFrom(state)}`} d={current} filtered={!aboutCompanies(list) && state.campuses.length + state.filieres.length > 0} />
          ) : (
            <div role="status" aria-label="Chargement de la liste…" className="mt-4 space-y-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 rounded-xl bg-slate-200/70 motion-safe:animate-pulse" />
              ))}
            </div>
          )}
        </div>
      )}

      {dialog === 'notify' && (
        <NotifyDialog
          pending={pending}
          onStart={start}
          onSettled={settle}
          canStart={canStart}
          eventId={d?.event?.id}
          onClose={() => setDialog(null)}
          onRefresh={() => query.refetch()}
          onSent={(count) => done(`Message envoyé à ${people(count)}.`)}
        />
      )}
      {dialog === 'settings' && d && <SettingsDialog settings={d.settings} onClose={() => setDialog(null)} onSaved={() => done('Réglages enregistrés.')} />}
      {dialog !== null && typeof dialog === 'object' && (
        <Compose
          role={role}
          audience={dialog.audience}
          draft={draft}
          setDraft={setDraft}
          onClose={() => setDialog(null)}
          onSent={(count, kept) => {
            setDraft(kept ?? newDraft())
            done(`Message envoyé à ${people(count)}.`)
          }}
        />
      )}
    </section>
  )
}

const toChoices = (list: { id: number; label: string }[]): Choice[] => list.map((o) => ({ value: String(o.id), label: o.label }))

/** Dernière et prochaine vérification. */
function Checks({ d, at }: { d: AlertBoard; at: number }) {
  const c = d.last_check
  const result = c && {
    sent: `${plural(c.learners, 'apprenant')}, équipe prévenue`,
    nobody: 'aucun apprenant sous le seuil',
    not_started: 'aucun passage commencé, aucun message',
    no_recipient: 'aucun compte à prévenir',
  }[c.outcome]
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-slate-600">
      <p>
        {c && result ? `Dernière vérification ${sentAt(c.at)} : ${result}.` : 'Aucune vérification pour le moment.'}
        {d.phase === 'day' && (d.next_check_at ? ` Prochaine ${sentAt(d.next_check_at)}.` : d.settings.enabled ? ' Plus de vérification automatique aujourd’hui.' : ' Envois automatiques suspendus.')}
      </p>
      <UpdatedAt at={at} />
    </div>
  )
}

function Lists({ list, d, onPick }: { list: ShownList; d: AlertBoard | undefined; onPick: (list: ShownList) => void }) {
  const lists: ShownList[] = list === 'sous_seuil' && d ? ['sous_seuil', ...ALERT_LISTS] : [...ALERT_LISTS]
  return (
    <div role="group" aria-label="Liste affichée" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      {lists.map((name) => {
        const active = name === list
        const count = d?.counts?.lists[name]
        return (
          <button
            key={name}
            type="button"
            aria-pressed={active}
            onClick={() => onPick(name)}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-3 py-1.5 text-left text-xs font-semibold sm:px-3.5 sm:text-sm ring-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${active ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'}`}
          >
            <span className="hidden sm:inline"><AlertListIcon list={name} /></span>
            {d ? labelOf(name, d.settings) : name === 'sous_seuil' ? '' : ALERT_LABEL[name]}
            {count !== undefined && <span className={`ml-auto rounded-full px-2 py-0.5 text-xs tabular-nums sm:ml-0 ${active ? 'bg-white/20' : count === 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-800'}`}>{count}</span>}
          </button>
        )
      })}
    </div>
  )
}

interface Line {
  id: number
  name: string
  account?: string
  cells: string[]
}

const learnerLine = (list: ShownList) => (r: LearnerAlert): Line => ({
  id: r.id,
  name: `${r.last_name} ${r.first_name}`,
  account: r.account === 'actif' ? undefined : ACCOUNT_LABELS[r.account],
  cells: [r.campus, r.filiere, String(r.passages), ...(list === 'faiblement_evalues' ? [`${average(r.average)} / 4`] : list === 'souvent_non_adequats' ? [`${r.rejected} sur ${r.decisions}`] : [])],
})
const companyLine = (r: CompanyAlert): Line => ({ id: r.id, name: r.name, cells: [placementLabel(r.floor, r.table) ?? 'Non renseigné', String(r.passages), String(r.to_evaluate)] })

function Rows({ d, filtered }: { d: AlertPage; filtered: boolean }) {
  const [all, setAll] = useState(false)
  const list = useRef<HTMLTableSectionElement>(null)
  // Suite affichée : le focus va à la première ligne ajoutée, le bouton utilisé ayant disparu.
  useEffect(() => {
    if (all) list.current?.querySelectorAll<HTMLElement>('th')[FIRST]?.focus()
  }, [all])
  const companies = aboutCompanies(d.list)
  const headers = companies
    ? ['Entreprise', 'Emplacement', 'Passages', 'À évaluer']
    : ['Apprenant', 'Campus', 'Filière', 'Passages', ...(d.list === 'faiblement_evalues' ? ['Niveau moyen'] : d.list === 'souvent_non_adequats' ? ['« Non adéquat »'] : [])]
  const lines = aboutCompanies(d.list) ? (d.rows as CompanyAlert[]).map(companyLine) : (d.rows as LearnerAlert[]).map(learnerLine(d.list))
  if (lines.length === 0) {
    return (
      <div className="mt-4">
        <EmptyState icon={<CheckGlyph className="h-6 w-6" />} title={companies ? 'Aucune entreprise concernée' : 'Aucun apprenant concerné'}>
          {filtered && <p className="text-sm text-slate-600">Avec les filtres choisis. D’autres apprenants peuvent être concernés.</p>}
        </EmptyState>
      </div>
    )
  }
  return (
    <div className="mt-4 motion-safe:animate-fade-in">
      <p className="mb-2 text-sm font-semibold text-slate-900">{plural(lines.length, companies ? 'entreprise' : 'apprenant')}</p>
      {/* Téléphone : chaque ligne devient une carte, avec le nom de chaque colonne. */}
      <table className="block w-full text-sm md:table">
        <thead className="sr-only md:not-sr-only md:table-header-group">
          <tr className="border-b border-slate-200 text-left text-slate-600 md:table-row">
            {headers.map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody ref={list} className="block space-y-2 md:table-row-group md:space-y-0">
          {(all ? lines : lines.slice(0, FIRST)).map((line) => (
            <tr key={line.id} className="block rounded-xl p-3 ring-1 ring-slate-200 md:table-row md:rounded-none md:border-b md:border-slate-100 md:p-0 md:ring-0 md:hover:bg-slate-50">
              <th scope="row" tabIndex={-1} className="block pb-1 text-left font-semibold text-slate-900 outline-none [overflow-wrap:anywhere] focus-visible:ring-4 focus-visible:ring-indigo-200 md:table-cell md:px-3 md:py-2.5">
                {line.name}
                {line.account && <span className="ml-2 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{line.account}</span>}
              </th>
              {line.cells.map((cell, i) => (
                <td key={headers[i + 1]} className="flex justify-between gap-3 py-0.5 text-slate-700 tabular-nums md:table-cell md:px-3 md:py-2.5">
                  <span aria-hidden="true" className="text-slate-500 md:hidden">{headers[i + 1]}</span>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!all && lines.length > FIRST && (
        <button type="button" onClick={() => setAll(true)} className={`${secondary} mt-3 w-full`}>Afficher les {lines.length - FIRST} suivants</button>
      )}
    </div>
  )
}
