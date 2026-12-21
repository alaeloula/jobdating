import { useEffect, useRef } from 'react'
import { CompanyAvatar } from '../companies/CompanyBadges'
import { CalendarGlyph, PencilGlyph, Spinner, TrashGlyph } from '../companies/ui'
import { formatDate, formatMoment, type Agreement } from './api'
import { iconButton } from './styles'

interface Props {
  agreement: Agreement
  today: string
  editable: boolean
  /** Convention ouverte dans le formulaire. */
  active: boolean
  busy: boolean
  confirming: boolean
  onCorrect: () => void
  onAskRemove: () => void
  onKeep: () => void
  onRemove: () => void
}

export default function AgreementRow({ agreement: a, today, editable, active, busy, confirming, onCorrect, onAskRemove, onKeep, onRemove }: Props) {
  const trash = useRef<HTMLButtonElement>(null)
  const keep = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (confirming) keep.current?.focus()
  }, [confirming])

  return (
    <li className={`-mx-2 rounded-xl px-2 py-4 transition-colors ${active ? 'bg-indigo-50/70' : ''}`}>
      <div className="flex items-start gap-3 sm:items-center sm:gap-4">
        <CompanyAvatar company={a.company} />
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p className="font-bold text-slate-900">{a.company.name}</p>
          <p className="mt-0.5 flex items-start gap-1.5 text-sm text-slate-700">
            <CalendarGlyph className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
            Signée le {formatDate(a.signed_on)}
          </p>
          {a.remark && <p className="mt-0.5 whitespace-pre-line text-sm text-slate-700">{a.remark}</p>}
          <p className="mt-0.5 text-xs text-slate-500">
            Saisie par {a.created_by} {formatMoment(a.created_at, today)}
            {a.corrected_at && `, corrigée par ${a.corrected_by} ${formatMoment(a.corrected_at, today)}`}
          </p>
        </div>
        {editable && (
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
            <button type="button" aria-label={`Corriger la convention de ${a.company.name}`} title="Corriger" disabled={busy} onClick={onCorrect} className={`${iconButton} hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700`}>
              <PencilGlyph className="h-5 w-5" />
            </button>
            <button ref={trash} type="button" aria-label={`Supprimer la convention de ${a.company.name}`} title="Supprimer" disabled={busy} onClick={onAskRemove} className={`${iconButton} hover:border-red-300 hover:bg-red-50 hover:text-red-700`}>
              <TrashGlyph className="h-5 w-5" />
            </button>
          </div>
        )}
      </div>
      {confirming && editable && (
        <div role="alertdialog" aria-label="Confirmer la suppression" className="mt-3 rounded-xl bg-red-50 p-4 text-sm text-red-900 ring-1 ring-red-200 motion-safe:animate-pop-in">
          <p className="[overflow-wrap:anywhere]">
            Supprimer la convention de <strong>{a.company.name}</strong> ? Cette action est définitive.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={onRemove} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-red-700 px-4 font-semibold text-white hover:bg-red-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-200 disabled:opacity-60">
              {busy && <Spinner className="h-4 w-4" />}
              Supprimer
            </button>
            <button
              ref={keep}
              type="button"
              disabled={busy}
              onClick={() => {
                onKeep()
                trash.current?.focus()
              }}
              className="min-h-11 cursor-pointer rounded-xl border border-slate-300 bg-white px-4 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200"
            >
              Garder
            </button>
          </div>
        </div>
      )}
    </li>
  )
}
