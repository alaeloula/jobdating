import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import FormOverlay from '../agreements/FormOverlay'
import { field, iconButton, primary, secondary } from '../agreements/styles'
import { AlertGlyph } from '../companies/ui'
import { CloseIcon } from '../layout/icons'
import { ApiError } from '../lib/api'
import { useEditingFlag } from '../lib/editing'
import { saveSettings, type AlertSettings, type SettingsPayload } from './api'

type Name = Exclude<keyof SettingsPayload, 'enabled'>
type Values = Record<Name, string>
const NAMES: Name[] = ['every_hours', 'start_hour', 'end_hour', 'notify_below', 'few_passages_below', 'low_level', 'rejected_rate', 'to_evaluate_from', 'company_passages_below']
const HOURS = Array.from({ length: 24 }, (_, h) => [String(h), `${h} h`] as const)

/** Heures des vérifications avec les valeurs en cours de saisie. */
function hours(v: Values): string {
  const [every, start, end] = [Number(v.every_hours), Number(v.start_hour), Number(v.end_hour)]
  const list: string[] = []
  for (let h = start; h <= end; h += every) list.push(`${h} h`)
  if (list.length === 0) return 'L’heure de fin doit être après l’heure de début.'
  return list.length === 1 ? `Une vérification à ${list[0]}.` : `Vérifications à ${list.slice(0, -1).join(', ')} et ${list[list.length - 1]}.`
}

/** Réglages des alertes (NOTIF-02, T-42) : administrateur seulement ; toutes les règles sont vérifiées par le serveur. */
export default function SettingsDialog({ settings, onClose, onSaved }: { settings: AlertSettings; onClose: () => void; onSaved: () => void }) {
  const [enabled, setEnabled] = useState(settings.enabled)
  const [values, setValues] = useState(() => Object.fromEntries(NAMES.map((name) => [name, String(settings[name])])) as Values)
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const prefix = useId()
  useEditingFlag(true)

  const set = (name: Name) => (value: string) => {
    setValues((current) => ({ ...current, [name]: value }))
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== name)))
    setError(null)
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (running.current) return
    running.current = true
    setBusy(true)
    setError(null)
    setErrors({})
    try {
      await saveSettings({ ...values, enabled })
      onSaved()
    } catch (failure) {
      const refused = failure instanceof ApiError ? failure.errors : {}
      setErrors(refused)
      setError(Object.keys(refused).length > 0 ? 'Corrigez les réglages signalés.' : failure instanceof ApiError ? failure.message : 'Une erreur est survenue. Réessayez.')
      setBusy(false)
      running.current = false
      const first = NAMES.find((name) => refused[name])
      if (first) setTimeout(() => form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus())
    }
  }
  const props = (name: Name) => ({ id: `${prefix}-${name}`, name, value: values[name], onChange: set(name), error: errors[name]?.[0] })

  return (
    <FormOverlay label="Réglages des alertes" onClose={() => { if (!busy) onClose() }}>
      <div className="flex items-center justify-between gap-3">
        <h2 tabIndex={-1} data-autofocus className="text-lg font-bold text-slate-900 outline-none">Réglages des alertes</h2>
        <button type="button" aria-label="Fermer" onClick={onClose} disabled={busy} className={iconButton}>
          <CloseIcon />
        </button>
      </div>
      <form ref={form} onSubmit={(e) => void submit(e)} noValidate className="mt-4">
        <fieldset disabled={busy} className="min-w-0 space-y-6">
          <fieldset className="space-y-3">
            <legend className="mb-3 font-semibold text-slate-900">Le jour de l’événement</legend>
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-2 text-sm font-medium text-slate-800 ring-1 ring-slate-200">
              Envois automatiques
              <input type="checkbox" role="switch" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="peer sr-only" />
              <span aria-hidden="true" className="relative h-6 w-11 shrink-0 rounded-full bg-slate-300 transition peer-checked:bg-indigo-600 peer-focus-visible:ring-4 peer-focus-visible:ring-indigo-200 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5" />
            </label>
            <div className="grid grid-cols-3 gap-3">
              <Choice label="Toutes les" {...props('every_hours')} options={[1, 2, 3, 4].map((n) => [String(n), `${n} h`] as const)} />
              <Choice label="De" {...props('start_hour')} options={HOURS} />
              <Choice label="À" {...props('end_hour')} options={HOURS} />
            </div>
            {!errors.end_hour && <p className="text-sm text-slate-600">{enabled ? hours(values) : 'Envois suspendus : le bouton « Vérifier et prévenir l’équipe » reste disponible.'}</p>}
            <Amount label="Prévenir si un apprenant a moins de" unit="passage(s)" {...props('notify_below')} />
          </fieldset>
          <fieldset className="space-y-3">
            <legend className="mb-3 font-semibold text-slate-900">Seuils des listes</legend>
            <Amount label="Peu de passages : moins de" unit="passages" {...props('few_passages_below')} />
            <Choice inline label="Faiblement évalués : niveau moyen sous" hint={`avec au moins ${settings.min_leveled} évaluations remplies`} {...props('low_level')} options={['1.5', '2', '2.5', '3', '3.5', '4'].map((n) => [n, `${n.replace('.', ',')} / 4`] as const)} />
            <Amount label="Souvent « Non adéquat » : à partir de" hint={`avec au moins ${settings.min_decisions} décisions`} unit="%" {...props('rejected_rate')} />
            <Amount label="Entreprises à relancer : à partir de" unit="à évaluer" {...props('to_evaluate_from')} />
            <Amount label="Entreprises peu actives : moins de" unit="passages" {...props('company_passages_below')} />
          </fieldset>
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
              <AlertGlyph className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={onClose} className={secondary}>Annuler</button>
            <button type="submit" className={primary}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
          </div>
        </fieldset>
      </form>
    </FormOverlay>
  )
}

interface FieldProps {
  id: string
  name: string
  label: string
  hint?: string
  value: string
  onChange: (value: string) => void
  error?: string
}

const invalid = (error: string | undefined) => (error ? 'border-red-500' : '')
const describe = (p: FieldProps) => [p.hint && `${p.id}-aide`, p.error && `${p.id}-erreur`].filter(Boolean).join(' ') || undefined

/** Libellé à gauche, saisie à droite, erreur dessous. */
function Row({ p, children }: { p: FieldProps; children: ReactNode }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 text-sm text-slate-700">
          <label htmlFor={p.id}>{p.label}</label>
          {p.hint && <span id={`${p.id}-aide`} className="block text-xs text-slate-500">{p.hint}</span>}
        </div>
        {children}
      </div>
      <Refusal p={p} />
    </div>
  )
}

function Refusal({ p }: { p: FieldProps }) {
  return p.error ? <p id={`${p.id}-erreur`} className="mt-1 text-sm text-red-800">{p.error}</p> : null
}

function Amount({ unit, ...p }: FieldProps & { unit: string }) {
  return (
    <Row p={p}>
      <span className="flex shrink-0 items-center gap-2">
        <input id={p.id} name={p.name} type="text" inputMode="numeric" maxLength={3} value={p.value} onChange={(e) => p.onChange(e.target.value.trim())} aria-invalid={p.error ? true : undefined} aria-describedby={describe(p)} className={`${field} min-h-11 max-w-16 text-center tabular-nums ${invalid(p.error)}`} />
        <span className="w-20 text-sm text-slate-600">{unit}</span>
      </span>
    </Row>
  )
}

function Choice({ options, inline = false, ...p }: FieldProps & { options: readonly (readonly [string, string])[]; inline?: boolean }) {
  const select = (
    <select id={p.id} name={p.name} value={p.value} onChange={(e) => p.onChange(e.target.value)} aria-invalid={p.error ? true : undefined} aria-describedby={describe(p)} className={`${field} min-h-11 ${inline ? 'max-w-38' : ''} ${invalid(p.error)}`}>
      {options.map(([value, label]) => (
        <option key={value} value={value}>{label}</option>
      ))}
    </select>
  )
  if (inline) return <Row p={p}>{select}</Row>
  return (
    <div className="min-w-0">
      <label htmlFor={p.id} className="mb-1.5 block text-sm font-medium text-slate-700">{p.label}</label>
      {select}
      <Refusal p={p} />
    </div>
  )
}
