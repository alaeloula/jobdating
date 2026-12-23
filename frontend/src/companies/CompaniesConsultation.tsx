import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ApiError } from '../lib/api'
import { onLayerEscape, pushLayer, removeLayer } from '../lib/modalLayers'
import { recruiterContacts, recruiterJob, recruiterName } from '../lib/recruiter'
import { CompanyAvatar, ProfileBadges } from './CompanyBadges'
import { useCompanies, useCompanySheet, type CompanyFilters, type CompanyRead } from './api'
import { AlertGlyph, MailGlyph, XGlyph } from './ui'

const button = 'min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50'
const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * Entreprises en CONSULTATION (Direction, CDC 3.1, plan T-62 v1.3, § 3.5) : liste et fiche sans aucune
 * donnée du compte et sans aucune commande. Recherche sur le nom seulement (le serveur l'impose aussi).
 */
export default function CompaniesConsultation() {
  const [filters, setFilters] = useState<CompanyFilters>({ search: '', status: '', page: 1 })
  const companies = useCompanies<CompanyRead>(filters, 'read')
  const [opened, setOpened] = useState<number | null>(null)
  const rows = companies.data?.data ?? []
  const meta = companies.data?.meta

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 data-companies-title tabIndex={-1} className="text-2xl font-bold outline-none">
            Entreprises participantes
          </h1>
          <p className="text-slate-600">Consultation des entreprises, de leurs profils recherchés et de leurs contacts.</p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">Lecture seule</span>
      </div>

      <input
        type="search"
        aria-label="Rechercher une entreprise par nom"
        placeholder="Rechercher par nom"
        value={filters.search}
        onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
        className="w-full rounded-lg border border-slate-300 px-3 py-2"
      />

      {companies.isPending && <p className="text-slate-500">Chargement…</p>}
      {companies.isError && !companies.data && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-4">
          <p role="alert" className="text-red-800">
            La liste des entreprises n’a pas pu être chargée.
          </p>
          <button type="button" className={`${button} mt-2`} onClick={() => void companies.refetch()}>
            Réessayer
          </button>
        </div>
      )}
      {companies.isSuccess && rows.length === 0 && <p className="text-slate-500">Aucune entreprise.</p>}

      {rows.length > 0 && (
        <ul aria-label="Entreprises" className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {rows.map((c) => (
            <li key={c.id} className="grid gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-start">
              <div className="flex min-w-0 items-start gap-3">
                <CompanyAvatar company={c} />
                <div className="min-w-0">
                  <button type="button" onClick={() => setOpened(c.id)} className="cursor-pointer break-words text-left font-semibold text-indigo-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200">
                    {c.name}
                    <span className="sr-only"> : voir la fiche</span>
                  </button>
                  <p className="text-sm text-slate-500">{c.sector?.label ?? 'Secteur non renseigné'}</p>
                  <ProfileBadges company={c} />
                </div>
              </div>
              <p className="min-w-0 break-words text-sm text-slate-600 sm:pt-0.5">{c.contact_name ?? <span className="text-slate-400">Contact non renseigné</span>}</p>
            </li>
          ))}
        </ul>
      )}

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

      {opened !== null && <CompanySheet id={opened} onClose={() => setOpened(null)} />}
    </div>
  )
}

/** Fiche d'une entreprise en lecture (volet) : seule commande, « Fermer ». Échap ferme ; le focus revient au nom. */
function CompanySheet({ id, onClose }: { id: number; onClose: () => void }) {
  const sheet = useCompanySheet(id)
  const box = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  const [returnTo] = useState(() => {
    const active = document.activeElement
    return active instanceof HTMLElement && active !== document.body ? active : null
  })
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    const host = box.current
    const others = [...document.body.children].filter((el): el is HTMLElement => el !== host && el instanceof HTMLElement && !el.inert)
    others.forEach((el) => {
      el.inert = true
    })
    const layer = pushLayer('fiche-entreprise')
    const escape = onLayerEscape(layer, () => closeRef.current())
    document.addEventListener('keydown', escape)
    host?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => {
      document.removeEventListener('keydown', escape)
      removeLayer(layer)
      others.forEach((el) => {
        el.inert = false
      })
      if (returnTo?.isConnected) returnTo.focus()
      else document.querySelector<HTMLElement>('[data-companies-title]')?.focus()
    }
  }, [returnTo])

  const trapTab = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab' || !box.current) return
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
    if (items.length === 0) return
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  const c = sheet.data
  const missing = sheet.error instanceof ApiError && sheet.error.status === 404
  return createPortal(
    <div ref={box} className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 motion-safe:animate-fade-in" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label={c ? `Fiche de ${c.name}` : 'Fiche de l’entreprise'} onKeyDown={trapTab} className="flex h-full w-full flex-col bg-slate-50 shadow-2xl sm:max-w-md motion-safe:animate-pop-in">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            {c && <CompanyAvatar company={c} />}
            <div className="min-w-0">
              <p className="break-words text-lg font-bold text-slate-900">{c?.name ?? 'Fiche de l’entreprise'}</p>
              {c && <p className="text-sm text-slate-500">{c.sector?.label ?? 'Secteur non renseigné'}</p>}
            </div>
          </div>
          <button type="button" data-autofocus aria-label="Fermer" onClick={onClose} className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200">
            <XGlyph className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {sheet.isPending && <p className="text-slate-500">Chargement…</p>}
          {sheet.isError && !c && (
            <div className="rounded-xl bg-red-50 px-4 py-3 ring-1 ring-red-200">
              <p role="alert" className="flex items-center gap-2 text-sm text-red-800">
                <AlertGlyph className="h-4 w-4 shrink-0" />
                {missing ? 'Cette entreprise n’est plus disponible.' : 'La fiche n’a pas pu être chargée.'}
              </p>
              {!missing && (
                <button type="button" className={`${button} mt-2`} onClick={() => void sheet.refetch()}>
                  Réessayer
                </button>
              )}
            </div>
          )}
          {c && (
            <>
              {(c.description || c.website) && (
                <section className="space-y-1 text-sm text-slate-700">
                  {c.description && <p className="whitespace-pre-line break-words">{c.description}</p>}
                  {c.website && <p className="break-all text-slate-500">{c.website}</p>}
                </section>
              )}
              <section>
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Profils recherchés</h3>
                <ProfileBadges company={c} />
              </section>
              <section>
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Contact</h3>
                {c.contact_name || c.contact_email ? (
                  <p className="break-words text-sm text-slate-700">
                    {c.contact_name}
                    {c.contact_name && c.contact_email ? ' · ' : ''}
                    {c.contact_email}
                  </p>
                ) : (
                  <p className="text-sm text-slate-500">Contact non renseigné</p>
                )}
              </section>
              <section>
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Recruteurs</h3>
                {c.recruiters.length === 0 ? (
                  <p className="text-sm text-slate-500">Aucun recruteur enregistré.</p>
                ) : (
                  <ul className="divide-y divide-slate-200 rounded-xl bg-white ring-1 ring-slate-200">
                    {c.recruiters.map((r) => (
                      <li key={r.id} className="px-3 py-2 text-sm">
                        <p className="break-words font-semibold text-slate-900">
                          {recruiterName(r)}
                          {recruiterJob(r) && <span className="font-normal text-slate-500"> · {recruiterJob(r)}</span>}
                        </p>
                        {recruiterContacts(r).length > 0 && (
                          <p className="flex flex-wrap items-center gap-x-2 break-all text-slate-600">
                            <MailGlyph className="h-3.5 w-3.5 shrink-0" />
                            {recruiterContacts(r).join(' · ')}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  )
}
