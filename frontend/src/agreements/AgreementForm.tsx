import type { FormEvent } from 'react'
import { AlertGlyph, Spinner, XGlyph } from '../companies/ui'
import { DATE_MIN, REMARK_MAX, formatDate, type Agreement, type Agreements } from './api'
import type { Draft, Problem } from './drafts'
import { field, primary, secondary } from './styles'

interface Props {
  data: Agreements
  draft: Draft
  problem: Problem | null
  busy: boolean
  change: (patch: Partial<Draft>) => void
  onSubmit: () => void
  onCancel: () => void
  onClose: () => void
  onCorrect: (agreement: Agreement) => void
  onTakeCurrent: (agreement: Agreement) => void
}

export default function AgreementForm({ data, draft, problem, busy, change, onSubmit, onCancel, onClose, onCorrect, onTakeCurrent }: Props) {
  const correction = draft.id !== null
  const signed = new Map(data.data.map((a) => [a.company.id, a]))
  const listed = data.companies.some((c) => c.id === draft.company_id)
  const existing = !correction && draft.company_id !== null ? signed.get(draft.company_id) : undefined
  const date = draft.signed_on ?? data.default_date
  const invalidDate =
    date === '' ? 'Indiquez une date de signature valide.' : date > data.today ? 'La date de signature ne peut pas être dans le futur.' : date < DATE_MIN ? 'La date de signature n’est pas valide.' : undefined
  const dateError = invalidDate ?? problem?.fields.signed_on?.[0]
  const length = draft.remark.trim().length
  const tooLong = length > REMARK_MAX
  const ready = (correction || (listed && !existing)) && invalidDate === undefined && !tooLong && !draft.typed

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (ready && !busy) onSubmit()
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900">{correction ? 'Corriger la convention' : 'Ajouter une convention'}</h2>
        <button type="button" aria-label="Fermer le formulaire" disabled={busy} onClick={onClose} className="-mr-2 -mt-1 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200">
          <XGlyph className="h-5 w-5" />
        </button>
      </div>

      {problem && !existing && (
        <div role="alert" className="space-y-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
          <p>{problem.message}</p>
          {problem.reload && (
            <button type="button" disabled={busy} onClick={problem.reload} className="cursor-pointer font-semibold underline underline-offset-2">
              Actualiser la liste
            </button>
          )}
          {problem.current && (
            <>
              <p className="[overflow-wrap:anywhere]">
                Version actuelle{problem.current.corrected_by && `, corrigée par ${problem.current.corrected_by}`} : signée le {formatDate(problem.current.signed_on)}, {problem.current.remark ? `«\u00a0${problem.current.remark}\u00a0»` : 'sans remarque'}.
              </p>
              <button type="button" disabled={busy} onClick={() => problem.current && onTakeCurrent(problem.current)} className="cursor-pointer font-semibold underline underline-offset-2">
                Reprendre la version actuelle
              </button>
            </>
          )}
        </div>
      )}

      <div>
        {correction ? (
          <>
            <p className="text-sm font-medium text-slate-700">Entreprise</p>
            <p className="mt-1.5 rounded-xl bg-slate-100 px-3 py-2.5 font-semibold text-slate-900 [overflow-wrap:anywhere]">{draft.company_name}</p>
          </>
        ) : (
          <>
            <label htmlFor="convention-entreprise" className="block text-sm font-medium text-slate-700">
              Entreprise
            </label>
            <select
              id="convention-entreprise"
              data-autofocus
              value={listed ? String(draft.company_id) : ''}
              disabled={busy}
              onChange={(e) => {
                const company = data.companies.find((c) => String(c.id) === e.target.value)
                change({ company_id: company?.id ?? null, company_name: company?.name ?? '' })
              }}
              className={`${field} mt-1.5 text-base`}
            >
              <option value="">Choisir une entreprise</option>
              {data.companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {`${c.name}${signed.has(c.id) ? ' (déjà signée)' : ''}`}
                </option>
              ))}
            </select>
          </>
        )}
        {existing && (
          <div role="status" className="mt-3 flex items-start gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 motion-safe:animate-pop-in">
            <AlertGlyph className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p>Une convention existe déjà pour cette entreprise.</p>
              <button type="button" disabled={busy} onClick={() => onCorrect(existing)} className="mt-1 cursor-pointer font-semibold text-indigo-700 underline underline-offset-2 hover:text-indigo-900">
                Modifier la convention
              </button>
            </div>
          </div>
        )}
      </div>

      {draft.typed && (
        <div role="status" className="space-y-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 motion-safe:animate-pop-in">
          <p>La convention déjà enregistrée est affichée ci-dessous.</p>
          <p className="[overflow-wrap:anywhere]">
            {`Votre saisie : ${[draft.typed.signed_on && `signée le ${formatDate(draft.typed.signed_on)}`, draft.typed.remark && `«\u00a0${draft.typed.remark}\u00a0»`].filter(Boolean).join(', ')}.`}
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => change({ signed_on: draft.typed?.signed_on ?? draft.signed_on, remark: draft.typed?.remark ?? draft.remark, typed: undefined })}
              className="min-h-10 cursor-pointer font-semibold text-indigo-700 underline underline-offset-2 hover:text-indigo-900"
            >
              Utiliser ma saisie
            </button>
            <button type="button" disabled={busy} onClick={() => change({ typed: undefined })} className="min-h-10 cursor-pointer font-semibold text-indigo-700 underline underline-offset-2 hover:text-indigo-900">
              Garder la convention enregistrée
            </button>
          </div>
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-slate-700">
          Date de signature
          <input
            type="date"
            data-autofocus={correction ? true : undefined}
            value={date}
            min={DATE_MIN}
            max={data.today}
            disabled={busy}
            aria-invalid={dateError !== undefined}
            aria-describedby={dateError ? 'convention-date-erreur' : undefined}
            onChange={(e) => change({ signed_on: e.target.value })}
            className={`${field} mt-1.5 text-base font-normal`}
          />
        </label>
        {dateError && (
          <p id="convention-date-erreur" className="mt-1 text-sm text-red-700">
            {dateError}
          </p>
        )}
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700">
          Remarque (facultative)
          <textarea rows={4} value={draft.remark} disabled={busy} aria-invalid={tooLong} onChange={(e) => change({ remark: e.target.value })} className={`${field} mt-1.5 text-base font-normal`} />
        </label>
        <p className={`mt-1 text-right text-sm tabular-nums ${tooLong ? 'font-semibold text-red-700' : 'text-slate-500'}`}>
          {tooLong && 'Remarque trop longue : '}
          {length} / {REMARK_MAX}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button type="button" disabled={busy} onClick={onCancel} className={secondary}>
          Annuler
        </button>
        <button type="submit" disabled={busy || !ready} className={primary}>
          {busy && <Spinner className="h-4 w-4" />}
          Enregistrer
        </button>
      </div>
    </form>
  )
}
