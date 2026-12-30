import { useState } from 'react'
import { Link } from 'react-router'
import { useMe } from '../auth/queries'
import ParticipantsPanel from '../events/ParticipantsPanel'
import { useRefreshEvents } from '../events/api'
import { ApiError } from '../lib/api'
import { CARD_TABLE } from '../lib/cardTable'
import InlineConfirm from '../lib/InlineConfirm'
import { revealMessage, revealPanel } from '../lib/reveal'
import CompanyForm from '../companies/CompanyForm'
import CredentialsSheet from '../companies/CredentialsSheet'
import { useOneAtATime } from '../companies/useOneAtATime'
import ProfilesPanel from '../companies/ProfilesPanel'
import { resetCompanyPassword, useCompanies, useCompanyMutations, type Company, type CompanyFilters, type Credentials } from '../companies/api'
import { CompanyAvatar, ProfileBadges } from '../companies/CompanyBadges'
import CompaniesConsultation from '../companies/CompaniesConsultation'

const COMPANIES_MANAGE = 'companies.manage'
const PARTICIPANTS_MANAGE = 'participants.manage'
const button = 'min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50'

type Panel = { kind: 'new' } | { kind: 'edit'; company: Company } | { kind: 'profiles'; company: Company } | null
/** Un formulaire par clé : la même clé garde la saisie. */
const panelKey = (panel: NonNullable<Panel>) => (panel.kind === 'new' ? 'new' : `${panel.kind}-${panel.company.id}`)
type Pending = { kind: 'reset' | 'deactivate'; company: Pick<Company, 'id' | 'name'>; eventId?: number } | null

/**
 * Entreprises (ADM-02, ADM-07, maquette admin-03). Administrateur : participantes de l'événement et
 * gestion complète ; CME : consultation et profils recherchés.
 */
export default function CompaniesPage() {
  const { data: me } = useMe()
  // Direction (T-62) : consultation seule, sans aucune donnée du compte ni commande ; jamais sans `companies.view`.
  if (me?.role === 'direction') {
    return me.permissions.includes('companies.view') ? <CompaniesConsultation /> : <p className="text-slate-600">Vous n’avez pas accès à cette page.</p>
  }
  return <CompaniesManagement />
}

/** Gestion (administrateur) et profils recherchés (CME) : inchangé. */
function CompaniesManagement() {
  const { data: me } = useMe()
  const canManage = me?.permissions.includes(COMPANIES_MANAGE) ?? false
  const canParticipants = me?.permissions.includes(PARTICIPANTS_MANAGE) ?? false
  const [tab, setTab] = useState<'participants' | 'all'>('participants')
  const showParticipants = canParticipants && tab === 'participants'
  const refreshEvents = useRefreshEvents()
  const [filters, setFilters] = useState<CompanyFilters>({ search: '', status: '', page: 1 })
  const companies = useCompanies<Company>(filters, 'manage')
  const { action, refresh } = useCompanyMutations()
  const [panel, setPanel] = useState<Panel>(null)
  const [pending, setPending] = useState<Pending>(null)
  const { busy, label: busyLabel, run } = useOneAtATime()
  const [sheet, setSheet] = useState<{ company: Company; credentials: Credentials } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const say = (text: string) => {
    setError(null)
    setNotice(text)
  }
  const fail = (e: unknown) => {
    setNotice(null)
    setError(e instanceof ApiError ? e.message : 'Une erreur est survenue. Réessayez dans quelques instants.')
  }

  const confirm = async ({ kind, company, eventId }: NonNullable<Pending>) => {
    setPending(null)
    try {
      if (kind === 'reset') {
        const reset = await resetCompanyPassword(company.id, eventId)
        // Un formulaire ouvert reste, avec sa saisie : la fiche s'affiche dessous, sans attendre la liste.
        setSheet({ company: reset.data, credentials: reset.credentials })
        say(`Mot de passe de ${reset.data.name} réinitialisé. Imprimez sa fiche de connexion.`)
        void refresh()
        if (canParticipants) void refreshEvents()
      } else {
        await action.mutateAsync({ id: company.id, name: 'deactivate' })
        say(`${company.name} désactivée : ses recruteurs sont déconnectés.`)
      }
    } catch (e) {
      fail(e)
    }
  }

  const reactivate = async (company: Company) => {
    try {
      await action.mutateAsync({ id: company.id, name: 'reactivate' })
      say(`${company.name} réactivée.`)
    } catch (e) {
      fail(e)
    }
  }

  const rows = companies.data?.data ?? []
  const meta = companies.data?.meta

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Entreprises</h1>
          <p className="text-slate-600">Connexion par nom d’utilisateur ; aucun e-mail envoyé.</p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Link to="/entreprises/import" className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-800 hover:bg-slate-50">
              Importer (fichier)
            </Link>
            <button
              type="button"
              disabled={busy}
              // Une fiche affichée reste : son mot de passe ne serait plus jamais montré (contre-revue 2 T-49, constat 1).
              onClick={() => setPanel({ kind: 'new' })}
              className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              Nouvelle entreprise
            </button>
          </div>
        )}
      </div>

      {notice && (
        <p key={notice} ref={revealMessage} tabIndex={-1} role="status" className="rounded-lg border border-green-300 bg-green-50 px-4 py-2 text-green-800">
          {notice}
        </p>
      )}
      {error && (
        <p key={error} ref={revealMessage} tabIndex={-1} role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-red-800">
          {error}
        </p>
      )}
      {busyLabel && (
        <p role="status" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-slate-700">
          {busyLabel}
        </p>
      )}
      {pending && (
        <InlineConfirm
          key={`${pending.kind}-${pending.company.id}`}
          label="Confirmation"
          confirmLabel="Confirmer"
          disabled={busy}
          onConfirm={() => void run(() => confirm(pending), pending.kind === 'reset' ? `Réinitialisation du mot de passe de ${pending.company.name}…` : `Désactivation de ${pending.company.name}…`)}
          onCancel={() => setPending(null)}
        >
          {pending.kind === 'reset'
            ? `Réinitialiser le mot de passe de ${pending.company.name} ? Une nouvelle fiche sera à imprimer ; l’ancien mot de passe ne fonctionnera plus et ses recruteurs seront déconnectés.`
            : `Désactiver ${pending.company.name} ? Ses recruteurs ne pourront plus se connecter.`}
        </InlineConfirm>
      )}

      {canParticipants && (
        <div role="group" aria-label="Vue des entreprises" className="flex gap-1 rounded-xl bg-slate-200 p-1 sm:w-fit">
          {(
            [
              ['participants', 'Participantes à l’événement'],
              ['all', 'Toutes les entreprises'],
            ] as const
          ).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)} className={`rounded-lg px-3 py-2 text-sm font-semibold ${tab === value ? 'bg-white' : 'text-slate-700'}`}>
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Colonne de droite seulement quand un formulaire ou une fiche est ouvert : la liste prend sinon toute la largeur. */}
      <div className={`grid grid-cols-[minmax(0,1fr)] gap-4 ${panel || sheet ? 'lg:grid-cols-[minmax(0,1fr)_24rem]' : ''}`}>
        {showParticipants && <ParticipantsPanel resetDisabled={busy} onReset={(company, eventId) => setPending({ kind: 'reset', company, eventId })} />}
        <section className={`space-y-3 ${showParticipants ? 'hidden' : ''}`}>
          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              aria-label="Rechercher une entreprise"
              placeholder="Rechercher (nom, nom d’utilisateur)"
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
              className="min-w-48 flex-1 rounded-lg border border-slate-300 px-3 py-2"
            />
            {(
              [
                ['', 'Toutes'],
                ['non_imprimee', 'Fiche non imprimée'],
                ['desactive', 'Désactivées'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filters.status === value}
                onClick={() => setFilters({ ...filters, status: value, page: 1 })}
                className={`rounded-full border px-3 py-1 text-sm ${filters.status === value ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-800' : 'border-slate-300'}`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={CARD_TABLE.box}>
            <table className={CARD_TABLE.table}>
              <thead className={CARD_TABLE.head}>
                <tr>
                  <th className="px-4 py-3">Entreprise</th>
                  <th className="px-4 py-3">Nom d’utilisateur</th>
                  <th className="px-4 py-3">Fiche</th>
                  <th className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className={CARD_TABLE.body}>
                {companies.isPending && (
                  <tr className={CARD_TABLE.row}>
                    <td colSpan={4} className="px-4 py-6 text-slate-500 max-md:block max-md:p-0">
                      Chargement…
                    </td>
                  </tr>
                )}
                {companies.isError && !companies.data && (
                  <tr className={CARD_TABLE.row}>
                    <td colSpan={4} className="px-4 py-6 max-md:block max-md:p-0">
                      <p role="alert" className="text-red-800">
                        La liste des entreprises n’a pas pu être chargée.
                      </p>
                      <button type="button" className={`${button} mt-2`} onClick={() => void companies.refetch()}>
                        Réessayer
                      </button>
                    </td>
                  </tr>
                )}
                {companies.isSuccess && rows.length === 0 && (
                  <tr className={CARD_TABLE.row}>
                    <td colSpan={4} className="px-4 py-6 text-slate-500 max-md:block max-md:p-0">
                      Aucune entreprise.
                    </td>
                  </tr>
                )}
                {rows.map((c) => (
                  <tr key={c.id} className={CARD_TABLE.row}>
                    <td className={CARD_TABLE.cell}>
                      <div className="flex items-start gap-3">
                        <CompanyAvatar company={c} />
                        <div className="min-w-0">
                          <p className="font-semibold">{c.name}</p>
                          <p className="text-slate-500">{c.sector?.label ?? 'Secteur non renseigné'}</p>
                          {c.status === 'desactive' && <p className="text-xs font-semibold text-slate-500">Désactivée</p>}
                          <ProfileBadges company={c} />
                        </div>
                      </div>
                    </td>
                    <td data-label="Nom d’utilisateur :" className={`${CARD_TABLE.cell} ${CARD_TABLE.labelled} font-mono`}>{c.username}</td>
                    <td data-label="Fiche :" className={`${CARD_TABLE.cell} ${CARD_TABLE.labelled}`}>{c.credentials_printed ? 'Imprimée' : <span className="text-orange-700">Non imprimée</span>}</td>
                    <td className={CARD_TABLE.actions}>
                      <div className="flex flex-wrap gap-2 md:justify-end">
                        {canManage && (
                          <button type="button" className={button} disabled={busy} onClick={() => setPanel({ kind: 'edit', company: c })}>
                            Modifier
                          </button>
                        )}
                        <button type="button" className={button} disabled={busy} onClick={() => setPanel({ kind: 'profiles', company: c })}>
                          Profils recherchés
                        </button>
                        {canManage && c.status === 'actif' && (
                          <>
                            <button type="button" className={button} disabled={busy} onClick={() => setPending({ kind: 'reset', company: c })}>
                              Réinitialiser le mot de passe
                            </button>
                            <button type="button" className={button} disabled={busy} onClick={() => setPending({ kind: 'deactivate', company: c })}>
                              Désactiver
                            </button>
                          </>
                        )}
                        {canManage && c.status === 'desactive' && (
                          <button
                            type="button"
                            className={button}
                            disabled={busy}
                            onClick={() => void run(() => reactivate(c), `Réactivation de ${c.name}…`)}
                          >
                            Réactiver
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && meta.last_page > 1 && (
            <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
              <button type="button" className={button} disabled={meta.current_page <= 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>
                Précédent
              </button>
              <span>
                Page {meta.current_page} sur {meta.last_page} · {meta.total} entreprises
              </span>
              <button type="button" className={button} disabled={meta.current_page >= meta.last_page} onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>
                Suivant
              </button>
            </nav>
          )}
        </section>

        {/*
          Sous la liste sur téléphone : amené à l'écran à chaque ouverture, sinon « Modifier » semble sans effet.
          Deux blocs séparés, formulaire en premier : une fiche qui arrive ne le recrée pas et ne le décale pas.
        */}
        <div className="space-y-4">
          {panel && (
            <div key={panelKey(panel)} ref={revealPanel} tabIndex={-1} className="scroll-mt-20 outline-none">
              {panel.kind === 'new' && (
                <CompanyForm
                  company={null}
                  busy={busy}
                  run={run}
                  onCreated={(company, credentials) => {
                    setPanel(null)
                    setSheet({ company, credentials })
                    if (canParticipants) void refreshEvents()
                    say(`Entreprise ${company.name} créée. Imprimez sa fiche de connexion.`)
                  }}
                  onDone={say}
                />
              )}
              {panel.kind === 'edit' && (
                <CompanyForm
                  key={panel.company.id}
                  company={panel.company}
                  busy={busy}
                  run={run}
                  onCreated={() => undefined}
                  onDone={(text) => {
                    setPanel(null)
                    say(text)
                  }}
                />
              )}
              {panel.kind === 'profiles' && <ProfilesPanel key={panel.company.id} company={panel.company} busy={busy} run={run} onClose={() => setPanel(null)} />}
            </div>
          )}
          {sheet && (
            <div key={`fiche-${sheet.company.id}-${sheet.credentials.version}`} ref={revealPanel} tabIndex={-1} className="scroll-mt-20 outline-none">
              <CredentialsSheet
                // Une nouvelle version des identifiants repart d'un état vierge (revue Codex T-11, constat 2).
                key={`${sheet.company.id}-${sheet.credentials.version}`}
                companyId={sheet.company.id}
                companyName={sheet.company.name}
                credentials={sheet.credentials}
                onPrinted={() => void (canParticipants ? refreshEvents() : refresh())}
                onClose={() => setSheet(null)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
