import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { ApiError } from '../lib/api'
import {
  addRecruiter,
  COMMENT_MAX,
  CRITERIA,
  OPPORTUNITY_OTHER_MAX,
  evaluationOptionsKey,
  OUTCOMES,
  OUTCOMES_WITH_OPPORTUNITIES,
  type EvaluationOptions,
  type GridField,
  type GridValues,
  type Outcome,
  type Recruiter,
  type RefItem,
  type SavedLabels,
} from './evaluationApi'
import type { AutosaveStatus, Resync } from './useEvaluationAutosave'
import { AlertGlyph, CheckGlyph, PlusGlyph, Spinner } from './ui'

/** Couleurs du verdict (récapitulatif et cartes). */
const OUTCOME_TONE: Record<Outcome, { badge: string; card: string; text: string }> = {
  retenu: { badge: 'bg-emerald-600 text-white', card: 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-200', text: 'text-emerald-900' },
  a_l_etude: { badge: 'bg-amber-500 text-white', card: 'border-amber-500 bg-amber-50 ring-2 ring-amber-200', text: 'text-amber-900' },
  non_retenu: { badge: 'bg-slate-600 text-white', card: 'border-slate-500 bg-slate-100 ring-2 ring-slate-200', text: 'text-slate-900' },
}

const SECTIONS = [
  { id: 'suite', label: 'Suite' },
  { id: 'opportunite', label: 'Opportunité' },
  { id: 'appreciation', label: 'Appréciation' },
  { id: 'points', label: 'Points' },
  { id: 'commentaire', label: 'Commentaire' },
  { id: 'complementaire', label: 'Entretien compl.' },
] as const

type SectionId = (typeof SECTIONS)[number]['id']

export interface GridProps {
  values: GridValues
  errors: Partial<Record<GridField, string>>
  options: EvaluationOptions | undefined
  /** Libellés des valeurs déjà choisies, même désactivées depuis (carnet tenu par l'écran). */
  saved: SavedLabels | null
  status: AutosaveStatus
  /** Grille figée (finalisation, fermeture) : aucun choix possible. */
  disabled: boolean
  set: <K extends GridField>(field: K, value: GridValues[K]) => void
  setComment: (text: string) => void
  /** Texte de l'opportunité « Autre » (T-65). */
  setOther?: (text: string) => void
  flushComment: () => void
  /** Resynchronisation du groupe suite / opportunité après un refus (règle simple, T-65). */
  resync?: Resync
  onRetryResync?: () => void
  startedAt: string
  /** Recruteur enregistré dans l'évaluation (gardé dans la liste même si les options ne le contiennent pas). */
  savedRecruiter?: Recruiter | null
}

/** Rubrique remplie (pastilles du sommaire). */
function filled(id: SectionId, v: GridValues): 'done' | 'partial' | 'empty' {
  switch (id) {
    case 'suite':
      return v.outcome ? 'done' : 'empty'
    case 'opportunite':
      return v.opportunity_id !== null ? 'done' : 'empty'
    case 'appreciation': {
      const n = CRITERIA.filter((c) => v[c.field] !== null).length
      return n === 4 ? 'done' : n > 0 ? 'partial' : 'empty'
    }
    case 'points':
      return v.strength_ids.length + v.improvement_ids.length > 0 ? 'done' : 'empty'
    case 'commentaire':
      return v.comment.trim() ? 'done' : 'empty'
    case 'complementaire':
      return v.followup_requested ? 'done' : 'empty'
  }
}

/** Liste proposée : valeurs actives + valeurs déjà choisies devenues inactives (affichées « désactivée »). */
function choices(active: RefItem[] | undefined, saved: RefItem[] | undefined, selected: number[]): RefItem[] {
  const list = (active ?? []).map((i) => ({ ...i, active: true }))
  for (const item of saved ?? []) {
    if (selected.includes(item.id) && !list.some((i) => i.id === item.id)) list.push({ ...item, active: false })
  }
  return list
}

/** Opportunité choisie (une au plus), avec son libellé connu même désactivée. */
function chosenOpportunity(options: EvaluationOptions | undefined, saved: SavedLabels | null, id: number | null): RefItem | null {
  return id === null ? null : (choices(options?.opportunities, saved?.opportunities, [id]).find((o) => o.id === id) ?? null)
}

function toggle(ids: number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
}

// ------------------------------------------------------------------ Récapitulatif vivant (modèle B)

export function EvaluationRecap({ values, options, saved, status, startedAt, hhmm }: Pick<GridProps, 'values' | 'options' | 'saved' | 'status' | 'startedAt'> & { hhmm: (iso: string) => string }) {
  const chosen = chosenOpportunity(options, saved, values.opportunity_id)
  const opp = chosen ? [{ ...chosen, label: chosen.is_other && values.opportunity_other.trim() ? `${chosen.label} : ${values.opportunity_other.trim()}` : chosen.label }] : []
  const outcome = OUTCOMES.find((o) => o.value === values.outcome)
  return (
    <div
      className={`flex flex-wrap items-center gap-2 rounded-2xl border bg-white px-3 py-2 shadow-sm transition-colors ${
        values.outcome ? OUTCOME_TONE[values.outcome].card.replace('ring-2', 'ring-0') : 'border-slate-200'
      }`}
      aria-label="Récapitulatif de l’évaluation"
      role="group"
    >
      {outcome ? (
        <span className={`rounded-lg px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${OUTCOME_TONE[outcome.value].badge}`}>{outcome.label}</span>
      ) : (
        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500">Suite non renseignée</span>
      )}
      {opp.map((o) => (
        <span key={o.id} className="max-w-[16rem] truncate rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-800 ring-1 ring-indigo-200" title={o.label}>
          {o.label}
        </span>
      ))}
      <span className="flex h-5 items-end gap-0.5" aria-label={`Niveaux : ${CRITERIA.map((c) => values[c.field] ?? '–').join(', ')}`} role="img">
        {CRITERIA.map((c) => {
          const v = values[c.field]
          return <span key={c.field} className={`w-1.5 rounded-sm ${v ? 'bg-indigo-600' : 'bg-slate-300'}`} style={{ height: `${v ? 25 * v : 20}%` }} />
        })}
      </span>
      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200" title="Points forts">
        {values.strength_ids.length} fort{values.strength_ids.length > 1 ? 's' : ''}
      </span>
      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200" title="Points à améliorer">
        {values.improvement_ids.length} à améliorer
      </span>
      <SaveIndicator status={status} startedAt={hhmm(startedAt)} />
    </div>
  )
}

function SaveIndicator({ status, startedAt }: { status: AutosaveStatus; startedAt: string }) {
  const content = {
    saved: { cls: 'text-emerald-800', text: `Enregistré à ${startedAt} · modifications sauvegardées`, icon: <CheckGlyph className="h-3.5 w-3.5" /> },
    saving: { cls: 'text-slate-600', text: 'Sauvegarde…', icon: <Spinner className="h-3.5 w-3.5" /> },
    retrying: { cls: 'text-amber-800', text: 'Non sauvegardé, nouvelle tentative…', icon: <AlertGlyph className="h-3.5 w-3.5" /> },
    closed: { cls: 'text-slate-600', text: 'Sauvegarde arrêtée', icon: <AlertGlyph className="h-3.5 w-3.5" /> },
  }[status]
  return (
    <span role="status" className={`ml-auto inline-flex items-center gap-1 text-xs font-medium ${content.cls}`}>
      {content.icon}
      {content.text}
    </span>
  )
}

// ------------------------------------------------------------------ Sommaire en pastilles (modèle C)

export function RubricPills({ values }: { values: GridValues }) {
  const go = (id: string) => document.getElementById(`rubrique-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <nav aria-label="Rubriques de l’évaluation" className="flex flex-wrap gap-1.5">
      {SECTIONS.map((s, i) => {
        if (s.id === 'opportunite' && !(values.outcome && OUTCOMES_WITH_OPPORTUNITIES.includes(values.outcome))) return null
        const state = filled(s.id, values)
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => go(s.id)}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 transition ${
              state === 'done' ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : state === 'partial' ? 'bg-indigo-50 text-indigo-800 ring-indigo-200' : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {state === 'done' ? <CheckGlyph className="h-3 w-3" /> : <span aria-hidden="true">{i + 1}.</span>}
            {s.label}
            <span className="sr-only">{state === 'done' ? ' : renseignée' : state === 'partial' ? ' : en partie' : ' : vide'}</span>
          </button>
        )
      })}
    </nav>
  )
}

// ------------------------------------------------------------------ Grille

export default function EvaluationGrid(props: GridProps) {
  const { values, errors, options, saved, disabled, set, setComment, flushComment, setOther, resync, onRetryResync } = props
  const showOpportunities = values.outcome !== null && OUTCOMES_WITH_OPPORTUNITIES.includes(values.outcome)
  const resyncing = resync === 'reading' || resync === 'failed'
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3">
      <legend className="sr-only">Grille d’évaluation (tous les champs sont facultatifs)</legend>

      <Section id="suite" title="1. Suite envisagée" hint="Tous les champs sont facultatifs" error={errors.outcome}>
        <ResyncNotice resync={resync} onRetry={onRetryResync} />
        {/* Groupe suite / opportunité désactivé pendant sa resynchronisation (règle simple, T-65). */}
        <fieldset disabled={resyncing} className="min-w-0">
        <div role="group" aria-label="Suite envisagée" className="grid gap-2 sm:grid-cols-3">
          {OUTCOMES.map((o) => {
            const on = values.outcome === o.value
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                onClick={() => set('outcome', on ? null : o.value)}
                className={`cursor-pointer rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] disabled:cursor-not-allowed ${
                  on ? OUTCOME_TONE[o.value].card : 'border-slate-200 bg-white hover:border-slate-400'
                }`}
              >
                <span className={`flex items-center gap-2 font-bold ${on ? OUTCOME_TONE[o.value].text : 'text-slate-900'}`}>
                  <span aria-hidden="true" className={`flex h-4 w-4 items-center justify-center rounded-full border-2 ${on ? 'border-current' : 'border-slate-300'}`}>
                    {on && <span className="h-2 w-2 rounded-full bg-current" />}
                  </span>
                  {o.label}
                </span>
                <span className="mt-0.5 block text-xs text-slate-600">{o.help}</span>
              </button>
            )
          })}
        </div>
        {showOpportunities && (
          <div id="rubrique-opportunite" className="mt-3 scroll-mt-24">
            <p className="mb-1.5 text-sm font-semibold text-slate-800">
              2. Opportunité envisagée <span className="text-xs font-normal text-slate-500">· un seul choix</span>
            </p>
            <OpportunityRadios
              items={choices(options?.opportunities, saved?.opportunities, values.opportunity_id === null ? [] : [values.opportunity_id])}
              selected={values.opportunity_id}
              onChange={(id) => set('opportunity_id', id)}
            />
            <FieldError message={errors.opportunity_id} />
            {chosenOpportunity(options, saved, values.opportunity_id)?.is_other && (
              <OtherText value={values.opportunity_other} onChange={(t) => setOther?.(t)} onBlur={flushComment} error={errors.opportunity_other} />
            )}
          </div>
        )}
        </fieldset>
      </Section>

      <div className="grid gap-3 2xl:grid-cols-2">
        <Section id="appreciation" title="3. Appréciation" hint="4 niveaux, du plus faible au plus fort">
          <div className="space-y-3">
            {CRITERIA.map((c) => (
              <LevelBar key={c.field} criterion={c} value={values[c.field]} error={errors[c.field]} onChange={(v) => set(c.field, v)} />
            ))}
          </div>
        </Section>

        <Section id="points" title="4. Points forts et points à améliorer">
          <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-emerald-800">Points forts</p>
          <Chips label="Points forts" items={choices(options?.strengths, saved?.strengths, values.strength_ids)} selected={values.strength_ids} tone="emerald" onToggle={(id) => set('strength_ids', toggle(values.strength_ids, id))} />
          <FieldError message={errors.strength_ids} />
          <p className="mb-1.5 mt-3 text-xs font-bold uppercase tracking-wide text-amber-800">À améliorer</p>
          <Chips label="Points à améliorer" items={choices(options?.improvements, saved?.improvements, values.improvement_ids)} selected={values.improvement_ids} tone="amber" onToggle={(id) => set('improvement_ids', toggle(values.improvement_ids, id))} />
          <FieldError message={errors.improvement_ids} />
        </Section>

        <Section id="commentaire" title="5. Commentaire" error={errors.comment}>
          <label className="sr-only" htmlFor="evaluation-commentaire">
            Commentaire
          </label>
          <textarea
            id="evaluation-commentaire"
            value={values.comment}
            maxLength={COMMENT_MAX}
            rows={3}
            onChange={(e) => setComment(e.target.value)}
            onBlur={flushComment}
            placeholder="Ce que vous voulez retenir de cet échange…"
            className="w-full resize-y rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100 disabled:bg-slate-50"
          />
          <p className="mt-1 text-right text-xs text-slate-500">
            {values.comment.length} / {COMMENT_MAX.toLocaleString('fr-FR')}
          </p>
        </Section>

        <Followup {...props} />
      </div>
    </fieldset>
  )
}

function Section({ id, title, hint, error, children }: { id: SectionId; title: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <section id={`rubrique-${id}`} aria-labelledby={`titre-${id}`} className="scroll-mt-24 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={`titre-${id}`} className="font-bold text-slate-900">
          {title}
        </h3>
        {hint && <span className="text-xs text-slate-500">{hint}</span>}
      </div>
      {children}
      <FieldError message={error} />
    </section>
  )
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p role="alert" className="mt-1.5 flex items-center gap-1 text-sm text-red-700">
      <AlertGlyph className="h-4 w-4 shrink-0" />
      {message}
    </p>
  )
}

/**
 * Opportunité à choix unique (T-65) : pastilles radio ; un nouvel appui sur la pastille cochée la retire
 * (champ facultatif, comme les niveaux). Les flèches choisissent la pastille atteinte et y placent le focus,
 * comme un groupe radio natif (revue du code T-65, constat 4) ; de la dernière, on revient à la première.
 */
function OpportunityRadios({ items, selected, onChange }: { items: RefItem[]; selected: number | null; onChange: (id: number | null) => void }) {
  if (items.length === 0) return <p className="text-sm text-slate-500">Aucune valeur proposée.</p>
  const move = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (step === 0) return
    e.preventDefault()
    const target = (index + step + items.length) % items.length
    const buttons = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')
    buttons?.[target]?.focus()
    if (items[target].id !== selected) onChange(items[target].id)
  }
  return (
    <div role="radiogroup" aria-label="Opportunité envisagée" className="flex flex-wrap gap-1.5">
      {items.map((item, index) => {
        const on = selected === item.id
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on || (selected === null && index === 0) ? 0 : -1}
            onClick={() => onChange(on ? null : item.id)}
            onKeyDown={(e) => move(e, index)}
            className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm transition active:scale-[0.97] disabled:cursor-not-allowed ${
              on ? 'border-2 border-indigo-500 bg-indigo-50 font-semibold text-indigo-900' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
            }`}
          >
            <span aria-hidden="true" className={`flex h-4 w-4 items-center justify-center rounded-full border-2 ${on ? 'border-current' : 'border-slate-300'}`}>
              {on && <span className="h-2 w-2 rounded-full bg-current" />}
            </span>
            {item.label}
            {item.active === false && <span className="text-xs font-normal text-slate-500">(désactivée)</span>}
          </button>
        )
      })}
    </div>
  )
}

/** Texte facultatif sous « Autre » (150 caractères), envoyé après une pause de frappe. */
function OtherText({ value, onChange, onBlur, error }: { value: string; onChange: (text: string) => void; onBlur: () => void; error?: string }) {
  const id = useId()
  return (
    <div className="mt-2 motion-safe:animate-pop-in">
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-slate-600">
        Précisez (facultatif)
      </label>
      <input
        id={id}
        type="text"
        value={value}
        maxLength={OPPORTUNITY_OTHER_MAX}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder="Mission de 3 mois"
        className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
      />
      <p className="mt-0.5 text-right text-xs text-slate-500">
        {value.length} / {OPPORTUNITY_OTHER_MAX}
      </p>
      <FieldError message={error} />
    </div>
  )
}

/** Annonce de la règle simple (T-65) : abandon dès le refus, pendant la relecture et après son échec. */
function ResyncNotice({ resync, onRetry }: { resync?: Resync; onRetry?: () => void }) {
  if (!resync) return null
  if (resync === 'restored')
    return (
      <p role="status" className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
        Les valeurs enregistrées de la suite et de l’opportunité ont été rétablies : vérifiez-les.
      </p>
    )
  return (
    <div role="alert" className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
      <AlertGlyph className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">Les modifications de la suite, de l’opportunité et de son texte n’ont pas été enregistrées.</span>
      {resync === 'reading' ? (
        <span className="inline-flex items-center gap-1 text-xs text-amber-800">
          <Spinner className="h-3.5 w-3.5" /> Relecture…
        </span>
      ) : (
        <button type="button" onClick={onRetry} className="cursor-pointer rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700">
          Réessayer
        </button>
      )}
    </div>
  )
}

const CHIP_TONES = {
  indigo: 'border-indigo-500 bg-indigo-50 text-indigo-900',
  emerald: 'border-emerald-500 bg-emerald-50 text-emerald-900',
  amber: 'border-amber-500 bg-amber-50 text-amber-900',
}

function Chips({ label, items, selected, tone, onToggle }: { label: string; items: RefItem[]; selected: number[]; tone: keyof typeof CHIP_TONES; onToggle: (id: number) => void }) {
  if (items.length === 0) return <p className="text-sm text-slate-500">Aucune valeur proposée.</p>
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {items.map((item) => {
        const on = selected.includes(item.id)
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(item.id)}
            className={`inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border px-3 text-sm transition active:scale-[0.97] disabled:cursor-not-allowed ${
              on ? `${CHIP_TONES[tone]} border-2 font-semibold` : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
            }`}
          >
            {on && <CheckGlyph className="h-3.5 w-3.5" />}
            {item.label}
            {item.active === false && <span className="text-xs font-normal text-slate-500">(désactivée)</span>}
          </button>
        )
      })}
    </div>
  )
}

/** Barre de 4 segments (modèle B) : chaque segment est un bouton ; nouvel appui sur le niveau choisi = retrait. */
function LevelBar({ criterion, value, error, onChange }: { criterion: (typeof CRITERIA)[number]; value: number | null; error?: string; onChange: (v: number | null) => void }) {
  const labelId = useId()
  return (
    <div>
      <p id={labelId} className="text-sm font-semibold text-slate-800">
        {criterion.label}
      </p>
      <div role="group" aria-labelledby={labelId} className="mt-1 grid grid-cols-4 gap-1">
        {criterion.levels.map((text, i) => {
          const level = i + 1
          const on = value === level
          const reached = value !== null && level <= value
          return (
            <button
              key={level}
              type="button"
              aria-pressed={on}
              aria-label={`${level} sur 4 : ${text}`}
              title={text}
              onClick={() => onChange(on ? null : level)}
              className={`flex min-h-10 cursor-pointer items-center justify-center px-1 text-center text-xs font-semibold leading-tight transition first:rounded-l-xl last:rounded-r-xl disabled:cursor-not-allowed ${
                on ? 'bg-indigo-700 text-white' : reached ? 'bg-indigo-200 text-indigo-900' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <span className="lg:hidden">{criterion.short[i]}</span>
              <span className="hidden lg:inline">{text}</span>
            </button>
          )
        })}
      </div>
      <p className={`mt-1 text-xs ${value ? 'font-medium text-indigo-800' : 'text-slate-500'}`}>{value ? criterion.levels[value - 1] : 'Non renseigné'}</p>
      <FieldError message={error} />
    </div>
  )
}

// ------------------------------------------------------------------ Rubrique 6

function Followup({ values, errors, options, set, disabled, savedRecruiter }: GridProps) {
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  // Recruteurs connus de l'écran (quatrième vérification T-31, constat 3) : créés, doublons rendus,
  // recruteur enregistré. Un recruteur choisi reste visible même si la relecture de la liste échoue.
  const [known, setKnown] = useState<Recruiter[]>(() => (savedRecruiter ? [savedRecruiter] : []))
  const remember = (r: Recruiter) => setKnown((list) => [...list.filter((x) => x.id !== r.id), r])
  const [savedFrom, setSavedFrom] = useState(savedRecruiter)
  if (savedFrom !== savedRecruiter) {
    setSavedFrom(savedRecruiter)
    if (savedRecruiter) setKnown((list) => [...list.filter((x) => x.id !== savedRecruiter.id), savedRecruiter])
  }
  const recruiters = [...(options?.recruiters ?? [])]
  for (const r of known) if (!recruiters.some((x) => x.id === r.id)) recruiters.push(r)
  const switchId = useId()

  // Intention de choix du recruteur (quatrième vérification T-31, constat 2) : toute action sur la rubrique
  // la fait avancer ; une réponse d'ajout partie avant ne sélectionne plus rien.
  const intent = useRef(0)
  const latest = useRef({ followup: values.followup_requested, disabled })
  useEffect(() => {
    latest.current = { followup: values.followup_requested, disabled }
  })
  const choose = (id: number | null) => {
    intent.current += 1
    set('recruiter_id', id)
  }
  const created = (recruiter: Recruiter, token: number, stillOpen: boolean) => {
    remember(recruiter)
    void queryClient.invalidateQueries({ queryKey: evaluationOptionsKey })
    if (!stillOpen) return
    setAdding(false)
    if (token === intent.current && latest.current.followup && !latest.current.disabled) choose(recruiter.id)
  }

  const toggleFollowup = () => {
    intent.current += 1
    const next = !values.followup_requested
    set('followup_requested', next)
    // Dernier recruteur choisi proposé à l'activation (décision 13).
    if (next && values.recruiter_id === null && options?.last_recruiter_id && recruiters.some((r) => r.id === options.last_recruiter_id)) {
      set('recruiter_id', options.last_recruiter_id)
    }
  }

  return (
    <section id="rubrique-complementaire" aria-labelledby="titre-complementaire" className="scroll-mt-24 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-center justify-between gap-3">
        <h3 id="titre-complementaire" className="font-bold text-slate-900">
          6. Entretien complémentaire
        </h3>
        <button
          id={switchId}
          type="button"
          role="switch"
          aria-checked={values.followup_requested}
          aria-label="Je souhaite un entretien complémentaire"
          onClick={toggleFollowup}
          className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition disabled:cursor-not-allowed ${values.followup_requested ? 'bg-indigo-600' : 'bg-slate-300'}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${values.followup_requested ? 'left-6' : 'left-1'}`} />
        </button>
      </div>
      <p className="mt-1 text-sm text-slate-600">Je souhaite revoir cet apprenant.</p>
      {values.followup_requested && (
        <div className="mt-3 space-y-2">
          {/* Vrais boutons radio (revue du code T-31, constat 7) : flèches et Espace natifs, un seul arrêt de tabulation. */}
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold text-slate-800">Recruteur à recontacter</legend>
            <div className="flex flex-wrap gap-1.5">
              {recruiters.map((r) => (
                <RecruiterOption key={r.id} name={`recruteur-${switchId}`} on={values.recruiter_id === r.id} onSelect={() => choose(r.id)}>
                  {r.name}
                  {r.job_title && <span className="font-normal text-slate-500"> · {r.job_title}</span>}
                </RecruiterOption>
              ))}
              <RecruiterOption name={`recruteur-${switchId}`} on={values.recruiter_id === null} onSelect={() => choose(null)}>
                Recruteur non précisé
              </RecruiterOption>
            </div>
          </fieldset>
          <div>
            {!adding && (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-dashed border-slate-400 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed"
              >
                <PlusGlyph className="h-3.5 w-3.5" />
                Ajouter un recruteur
              </button>
            )}
          </div>
          <FieldError message={errors.recruiter_id} />
          {adding && !disabled && (
            <RecruiterForm onCancel={() => setAdding(false)} token={() => intent.current} onResult={created} />
          )}
        </div>
      )}
    </section>
  )
}

function RecruiterOption({ name, on, onSelect, children }: { name: string; on: boolean; onSelect: () => void; children: ReactNode }) {
  return (
    <label
      className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm transition has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-indigo-200 has-[:disabled]:cursor-not-allowed ${
        on ? 'border-2 border-indigo-600 bg-indigo-50 font-semibold text-indigo-900' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
      }`}
    >
      <input type="radio" name={name} checked={on} onChange={onSelect} className="h-4 w-4 accent-indigo-600" />
      <span>{children}</span>
    </label>
  )
}

/** Ajout d'un recruteur (RG-EVA-15) : nom, e-mail, téléphone obligatoires ; fonction facultative. */
function RecruiterForm({
  onCancel,
  token,
  onResult,
}: {
  onCancel: () => void
  token: () => number
  /** `stillOpen` : le formulaire était encore ouvert à l'arrivée de la réponse. */
  onResult: (recruiter: Recruiter, token: number, stillOpen: boolean) => void
}) {
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const [form, setForm] = useState({ name: '', email: '', phone: '', job_title: '' })
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pending) return
    const startedWith = token()
    setPending(true)
    setMessage(null)
    setFieldErrors({})
    try {
      const recruiter = await addRecruiter(form)
      onResult(recruiter, startedWith, mounted.current)
    } catch (error) {
      const err = error instanceof ApiError ? error : null
      const existing = err?.payload.recruiter as Recruiter | undefined
      if (err?.code === 'recruiter_exists' && typeof existing?.id === 'number') {
        onResult(existing, startedWith, mounted.current)
        return
      }
      if (err?.status === 422) setFieldErrors(Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v[0]])))
      else setMessage(err?.message ?? 'Le recruteur n’a pas pu être ajouté. Réessayez.')
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  const field = (key: keyof typeof form, label: string, type = 'text', required = true) => (
    <label className="block text-sm">
      <span className="font-medium text-slate-700">
        {label}
        {!required && <span className="font-normal text-slate-500"> (facultatif)</span>}
      </span>
      <input
        type={type}
        value={form[key]}
        required={required}
        aria-invalid={fieldErrors[key] ? true : undefined}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
      />
      {fieldErrors[key] && <span className="mt-0.5 block text-xs text-red-700">{fieldErrors[key]}</span>}
    </label>
  )

  return (
    <form onSubmit={(e) => void submit(e)} aria-label="Ajouter un recruteur" className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {field('name', 'Nom')}
        {field('job_title', 'Fonction', 'text', false)}
        {field('email', 'E-mail', 'email')}
        {field('phone', 'Téléphone', 'tel')}
      </div>
      {message && (
        <p role="alert" className="text-sm text-red-700">
          {message}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="min-h-9 cursor-pointer rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          Annuler
        </button>
        <button type="submit" disabled={pending} className="min-h-9 cursor-pointer rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
          {pending ? 'Ajout…' : 'Ajouter'}
        </button>
      </div>
    </form>
  )
}
