import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ApiError } from '../lib/api'
import { recruiterJob, recruiterName } from '../lib/recruiter'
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
import type { AutosaveStatus, Refusal, Resync } from './useEvaluationAutosave'
import { placeUnder, useKeyboardArea } from './useKeyboardArea'
import { AlertGlyph, CheckGlyph, ChevronGlyph, PlusGlyph, Spinner } from './ui'

/** Couleurs de la décision. */
const OUTCOME_TONE: Record<Outcome, string> = {
  retenu: 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-200',
  a_l_etude: 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-200',
  non_retenu: 'border-slate-500 bg-slate-100 text-slate-900 ring-2 ring-slate-300',
}

/** Rubriques repliées dans « Plus de détails » (T-67). */
const DETAIL_FIELDS: readonly GridField[] = [...CRITERIA.map((c) => c.field), 'strength_ids', 'improvement_ids']

/** Rubriques dont un refus est rappelé dans la zone toujours visible, dans l'ordre de l'écran. */
const REFUSABLE: { field: GridField; label: string }[] = [
  { field: 'comment', label: 'Commentaire' },
  { field: 'followup_requested', label: 'Je souhaite revoir cet apprenant' },
  { field: 'recruiter_id', label: 'Recruteur à recontacter' },
  ...CRITERIA.map((c) => ({ field: c.field, label: c.label })),
  { field: 'strength_ids', label: 'Points forts' },
  { field: 'improvement_ids', label: 'Points à améliorer' },
]

/**
 * Valeurs proposées : en cours de lecture, lues, lues mais relecture en échec (peut-être plus à jour), ou jamais
 * lues (échec, jamais confondu avec une liste vide).
 */
export type OptionsState = 'loading' | 'ready' | 'stale' | 'error'
const EMPTY_LIST: Record<OptionsState, string> = { loading: 'Chargement des choix…', ready: 'Aucune valeur proposée.', stale: 'Aucune valeur proposée.', error: 'Choix non chargés.' }

export interface GridProps {
  values: GridValues
  errors: Partial<Record<GridField, string>>
  options: EvaluationOptions | undefined
  optionsState: OptionsState
  onRetryOptions: () => void
  /** Dernier refus du serveur : ouvre « Plus de détails » s'il s'y trouve. */
  refusal?: Refusal | null
  /** Libellés des valeurs déjà choisies, même désactivées depuis (carnet tenu par l'écran). */
  saved: SavedLabels | null
  status: AutosaveStatus
  /** Grille figée (finalisation, fermeture) : aucun choix possible. */
  disabled: boolean
  /** Consultation (après le jour J) : aucun état de sauvegarde à afficher. */
  readOnly?: boolean
  set: <K extends GridField>(field: K, value: GridValues[K]) => void
  setComment: (text: string) => void
  /** Recruteur proposé quand « Je souhaite revoir cet apprenant » est activé ; sans elle, le dernier recruteur des options. */
  suggestRecruiter?: () => number | null
  /** Faux pour l'administrateur (T-43) : il choisit un recruteur existant, sans en ajouter. */
  canAddRecruiter?: boolean
  /** Texte de l'opportunité « Autre » (T-65). */
  setOther?: (text: string) => void
  flushComment: () => void
  /** Resynchronisation du groupe suite / opportunité après un refus (règle simple, T-65). */
  resync?: Resync
  onRetryResync?: () => void
  /** Recruteur enregistré dans l'évaluation (gardé dans la liste même si les options ne le contiennent pas). */
  savedRecruiter?: Recruiter | null
}

/** Nombre de choix faits dans « Plus de détails » : niveaux, points forts et points à améliorer. */
function detailCount(v: GridValues): number {
  return CRITERIA.filter((c) => v[c.field] !== null).length + v.strength_ids.length + v.improvement_ids.length
}

/** Liste proposée : valeurs actives + valeurs déjà choisies devenues inactives (« désactivée », jamais dit avant d'avoir lu la liste). */
function choices(active: RefItem[] | undefined, saved: RefItem[] | undefined, selected: number[]): RefItem[] {
  const list = (active ?? []).map((i) => ({ ...i, active: true }))
  for (const item of saved ?? []) {
    if (selected.includes(item.id) && !list.some((i) => i.id === item.id)) list.push({ ...item, active: active === undefined })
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

// ------------------------------------------------------------------ État de la sauvegarde

/** `refused` : un choix refusé reste à corriger ; tout n'est donc pas enregistré. */
function SaveIndicator({ status, refused }: { status: AutosaveStatus; refused: boolean }) {
  const content = {
    refused: { cls: 'text-red-700', text: 'Choix refusé', icon: <AlertGlyph className="h-3.5 w-3.5" /> },
    saved: { cls: 'text-emerald-800', text: 'Enregistré automatiquement', icon: <CheckGlyph className="h-3.5 w-3.5" /> },
    saving: { cls: 'text-slate-600', text: 'Sauvegarde…', icon: <Spinner className="h-3.5 w-3.5" /> },
    retrying: { cls: 'text-amber-800', text: 'Non sauvegardé, nouvelle tentative…', icon: <AlertGlyph className="h-3.5 w-3.5" /> },
    closed: { cls: 'text-slate-600', text: 'Sauvegarde arrêtée', icon: <AlertGlyph className="h-3.5 w-3.5" /> },
  }[refused && status === 'saved' ? 'refused' : status]
  return (
    <span role="status" className={`ml-auto inline-flex items-center gap-1 text-xs font-medium ${content.cls}`}>
      {content.icon}
      {content.text}
    </span>
  )
}

/** Rappel des refus dans la zone toujours visible, avec l'accès au champ (revue du code T-67, constat 2). */
function RefusalNotice({ fields, onShow }: { fields: typeof REFUSABLE; onShow: (field: GridField) => void }) {
  if (fields.length === 0) return null
  return (
    <div role="status" className="mt-2 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-1.5 text-sm text-red-800 ring-1 ring-red-200">
      <AlertGlyph className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">Non enregistré : {fields.map((f) => f.label).join(', ')}.</span>
      <button
        type="button"
        aria-label={`Voir : ${fields[0].label}`}
        onClick={() => onShow(fields[0].field)}
        className="min-h-8 shrink-0 cursor-pointer rounded-lg bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-200"
      >
        Voir
      </button>
    </div>
  )
}

// ------------------------------------------------------------------ Grille

/**
 * Grille allégée (T-67, maquette `docs/maquettes/T-67-evaluation.png`) : la décision reste visible pendant le
 * défilement ; opportunité, commentaire et « Je souhaite revoir cet apprenant » dessous ; appréciation et
 * points cités repliés dans « Plus de détails ».
 */
export default function EvaluationGrid(props: GridProps) {
  const { values, errors, options, optionsState, onRetryOptions, saved, status, disabled, readOnly, set, setComment, flushComment, setOther, resync, onRetryResync, refusal } = props
  const showOpportunities = values.outcome !== null && OUTCOMES_WITH_OPPORTUNITIES.includes(values.outcome)
  // Groupe décision / opportunité désactivé pendant sa resynchronisation (règle simple, T-65).
  const resyncing = resync === 'reading' || resync === 'failed'

  const root = useRef<HTMLDivElement>(null)
  const decision = useRef<HTMLDivElement>(null)
  const refused = REFUSABLE.filter((f) => errors[f.field] !== undefined)
  // « Plus de détails » : replié à l'ouverture, ouvert par CHAQUE nouveau refus d'une de ses rubriques.
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [refusalSeen, setRefusalSeen] = useState(refusal?.id)
  if (refusal?.id !== refusalSeen) {
    setRefusalSeen(refusal?.id)
    if (refusal?.fields.some((f) => DETAIL_FIELDS.includes(f))) setDetailsOpen(true)
  }
  /** « Voir » : ouvre les détails au besoin, puis place le champ refusé sous la décision, avec le focus. */
  const show = (field: GridField) => {
    if (DETAIL_FIELDS.includes(field)) flushSync(() => setDetailsOpen(true))
    const boxOf = (name: GridField) => root.current?.querySelector(`[data-rubrique="${name}"]`)
    // Recruteur refusé et demande coupée ailleurs : la liste n'est plus là, l'interrupteur la remplace.
    const box = boxOf(field) ?? (field === 'recruiter_id' ? boxOf('followup_requested') : null)
    if (!box) return
    const target = box.querySelector<HTMLElement>('[aria-pressed="true"], :checked') ?? box.querySelector<HTMLElement>('button, input, textarea')
    target?.focus({ preventScroll: true })
    placeUnder(decision.current, box)
  }

  useKeyboardArea(root, decision)

  return (
    <div ref={root} role="group" aria-label="Grille d’évaluation (tous les champs sont facultatifs)" className="space-y-3">
      {/* Fixe sous les onglets « CV | Évaluation » du téléphone, en haut de la colonne sur ordinateur. */}
      <div ref={decision} className="sticky top-[calc(var(--haut-visible,0px)+3.25rem)] z-10 bg-slate-100 pb-1 in-data-clavier:top-(--haut-visible) lg:top-[var(--haut-colonne,var(--haut-visible,0px))] lg:in-data-clavier:top-[var(--haut-colonne,var(--haut-visible,0px))]">
        <section aria-labelledby="titre-suite" className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200 sm:p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 id="titre-suite" className="font-bold text-slate-900">
              Décision
            </h3>
            {!readOnly && <SaveIndicator status={status} refused={refused.length > 0} />}
          </div>
          <ResyncNotice resync={resync} onRetry={onRetryResync} />
          <fieldset disabled={disabled || resyncing} className="min-w-0">
            <div role="group" aria-labelledby="titre-suite" className="grid grid-cols-3 gap-1.5 sm:gap-2">
              {OUTCOMES.map((o) => {
                const on = values.outcome === o.value
                return (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={on}
                    title={o.help}
                    onClick={() => set('outcome', on ? null : o.value)}
                    className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border px-1 text-sm font-bold transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-300 disabled:cursor-not-allowed sm:text-base ${
                      on ? OUTCOME_TONE[o.value] : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
                    }`}
                  >
                    <span aria-hidden="true" className={`hidden h-4 w-4 items-center justify-center rounded-full border-2 sm:flex ${on ? 'border-current' : 'border-slate-300'}`}>
                      {on && <span className="h-2 w-2 rounded-full bg-current" />}
                    </span>
                    {o.label}
                    <span className="sr-only"> : {o.help}</span>
                  </button>
                )
              })}
            </div>
          </fieldset>
          <FieldError message={errors.outcome} />
          <RefusalNotice fields={refused} onShow={show} />
        </section>
      </div>

      {/* Marges de défilement : au clavier, un champ n'est jamais caché sous la décision ni sous la barre du bas. */}
      <div
        className="space-y-3 [&_:is(button,input,textarea)]:scroll-mb-48 [&_:is(button,input,textarea)]:scroll-mt-44 md:[&_:is(button,input,textarea)]:scroll-mb-44 lg:[&_:is(button,input,textarea)]:scroll-mt-32"
      >
        {(optionsState === 'error' || optionsState === 'stale') && !readOnly && (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <AlertGlyph className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">
              {optionsState === 'error'
                ? 'Les choix proposés (opportunités, points forts, points à améliorer, recruteurs) n’ont pas pu être chargés.'
                : 'Les choix proposés ne sont peut-être plus à jour.'}
            </span>
            <button type="button" onClick={onRetryOptions} className="min-h-9 cursor-pointer rounded-lg bg-amber-700 px-3 text-xs font-semibold text-white hover:bg-amber-800">
              Recharger les choix
            </button>
          </div>
        )}
        {showOpportunities && (
          <Section id="opportunite" title="Opportunité envisagée" hint="Un seul choix">
            <fieldset disabled={disabled || resyncing} className="min-w-0">
              <OpportunityRadios
                items={choices(options?.opportunities, saved?.opportunities, values.opportunity_id === null ? [] : [values.opportunity_id])}
                empty={EMPTY_LIST[optionsState]}
                selected={values.opportunity_id}
                onChange={(id) => set('opportunity_id', id)}
              />
              <FieldError message={errors.opportunity_id} />
              {chosenOpportunity(options, saved, values.opportunity_id)?.is_other && (
                <OtherText value={values.opportunity_other} onChange={(t) => setOther?.(t)} onBlur={flushComment} error={errors.opportunity_other} />
              )}
            </fieldset>
          </Section>
        )}

        <Section id="commentaire" title="Commentaire" error={errors.comment} region={false} field="comment">
          {/* Écran tactile : 16 px au moins, sinon l'iPhone zoome sur le champ et la décision sort de l'écran. */}
          <textarea
            aria-labelledby="titre-commentaire"
            value={values.comment}
            maxLength={COMMENT_MAX}
            rows={3}
            disabled={disabled}
            onChange={(e) => setComment(e.target.value)}
            onBlur={flushComment}
            placeholder="En une phrase : ce que vous voulez retenir…"
            className="w-full resize-y rounded-xl border border-slate-300 px-3 py-2 text-sm pointer-coarse:text-base focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100 disabled:bg-slate-50"
          />
          <p className="mt-1 text-right text-xs text-slate-500">
            {values.comment.length} / {COMMENT_MAX.toLocaleString('fr-FR')}
          </p>
        </Section>

        <fieldset disabled={disabled} className="min-w-0">
          <Followup {...props} />
        </fieldset>

        <Details {...props} open={detailsOpen} onToggle={() => setDetailsOpen((v) => !v)} />
      </div>
    </div>
  )
}

/**
 * « Plus de détails » (facultatif) : replié à l'ouverture, avec le nombre de choix faits. Le bouton reste utilisable quand la grille est figée ou en lecture seule :
 * les détails se consultent toujours.
 */
function Details({ values, errors, options, optionsState, saved, disabled, set, open, onToggle }: GridProps & { open: boolean; onToggle: () => void }) {
  const contentId = useId()
  const refused = DETAIL_FIELDS.some((f) => errors[f] !== undefined)
  const count = detailCount(values)
  return (
    <section aria-labelledby={`${contentId}-titre`} className={`rounded-2xl ring-1 transition-colors ${open ? 'bg-white shadow-sm ring-slate-200' : 'bg-slate-50 ring-slate-300'}`}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? contentId : undefined}
          onClick={onToggle}
          className="flex min-h-14 w-full cursor-pointer items-center gap-2 rounded-2xl px-4 py-2 text-left transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200"
        >
          <span id={`${contentId}-titre`} className="font-bold text-slate-900">
            Plus de détails
          </span>
          {refused ? (
            <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 ring-1 ring-red-200">À corriger</span>
          ) : count > 0 ? (
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-800 ring-1 ring-indigo-200">
              {count} renseigné{count > 1 ? 's' : ''}
            </span>
          ) : (
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-600">facultatif</span>
          )}
          <span className="hidden min-w-0 truncate text-xs text-slate-500 sm:inline">Appréciation, points forts, points à améliorer</span>
          <ChevronGlyph className={`ml-auto h-5 w-5 shrink-0 text-slate-500 motion-safe:transition-transform ${open ? '-rotate-90' : 'rotate-90'}`} />
        </button>
      </h3>
      {open && (
        <div id={contentId} className="px-4 pb-4 pt-1 motion-safe:animate-fade-in">
          <fieldset disabled={disabled} className="min-w-0 space-y-5">
            <div className="space-y-3">
              <h4 className="font-semibold text-slate-900">
                Appréciation <span className="text-xs font-normal text-slate-500">· 4 niveaux, du plus faible au plus fort</span>
              </h4>
              {CRITERIA.map((c) => (
                <LevelBar key={c.field} criterion={c} value={values[c.field]} error={errors[c.field]} onChange={(v) => set(c.field, v)} />
              ))}
            </div>
            <div data-rubrique="strength_ids">
              <h4 className="mb-1.5 font-semibold text-slate-900">Points forts</h4>
              <Chips label="Points forts" empty={EMPTY_LIST[optionsState]} items={choices(options?.strengths, saved?.strengths, values.strength_ids)} selected={values.strength_ids} tone="emerald" onToggle={(id) => set('strength_ids', toggle(values.strength_ids, id))} />
              <FieldError message={errors.strength_ids} />
            </div>
            <div data-rubrique="improvement_ids">
              <h4 className="mb-1.5 font-semibold text-slate-900">Points à améliorer</h4>
              <Chips label="Points à améliorer" empty={EMPTY_LIST[optionsState]} items={choices(options?.improvements, saved?.improvements, values.improvement_ids)} selected={values.improvement_ids} tone="amber" onToggle={(id) => set('improvement_ids', toggle(values.improvement_ids, id))} />
              <FieldError message={errors.improvement_ids} />
            </div>
          </fieldset>
        </div>
      )}
    </section>
  )
}

/** `region` : faux quand le titre nomme déjà le seul champ de la rubrique (pas deux éléments du même nom). */
function Section({ id, title, hint, error, region = true, field, children }: { id: string; title: string; hint?: string; error?: string; region?: boolean; field?: GridField; children: ReactNode }) {
  return (
    <section aria-labelledby={region ? `titre-${id}` : undefined} data-rubrique={field} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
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
function OpportunityRadios({ items, empty, selected, onChange }: { items: RefItem[]; empty: string; selected: number | null; onChange: (id: number | null) => void }) {
  if (items.length === 0) return <p className="text-sm text-slate-500">{empty}</p>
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
        className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm pointer-coarse:text-base focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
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
        Les valeurs enregistrées de la décision et de l’opportunité ont été rétablies : vérifiez-les.
      </p>
    )
  return (
    <div role="alert" className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
      <AlertGlyph className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">Les modifications de la décision, de l’opportunité et de son texte n’ont pas été enregistrées.</span>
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

function Chips({ label, items, empty, selected, tone, onToggle }: { label: string; items: RefItem[]; empty: string; selected: number[]; tone: keyof typeof CHIP_TONES; onToggle: (id: number) => void }) {
  if (items.length === 0) return <p className="text-sm text-slate-500">{empty}</p>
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
    <div data-rubrique={criterion.field}>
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

function Followup({ values, errors, options, set, disabled, savedRecruiter, readOnly, suggestRecruiter, canAddRecruiter = true }: GridProps) {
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
    const suggested = suggestRecruiter ? suggestRecruiter() : (options?.last_recruiter_id ?? null)
    if (next && values.recruiter_id === null && suggested !== null && recruiters.some((r) => r.id === suggested)) set('recruiter_id', suggested)
  }

  return (
    <section aria-labelledby="titre-complementaire" data-rubrique="followup_requested" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-center justify-between gap-3">
        <h3 id="titre-complementaire" className="font-bold text-slate-900">
          Je souhaite revoir cet apprenant
        </h3>
        <button
          id={switchId}
          type="button"
          role="switch"
          aria-checked={values.followup_requested}
          aria-labelledby="titre-complementaire"
          onClick={toggleFollowup}
          className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition disabled:cursor-not-allowed ${values.followup_requested ? 'bg-indigo-600' : 'bg-slate-300'}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${values.followup_requested ? 'left-6' : 'left-1'}`} />
        </button>
      </div>
      {!values.followup_requested && <FieldError message={errors.recruiter_id} />}
      {values.followup_requested && (
        <div className="mt-3 space-y-2">
          {/* Vrais boutons radio (revue du code T-31, constat 7) : flèches et Espace natifs, un seul arrêt de tabulation. */}
          <fieldset data-rubrique="recruiter_id" className="min-w-0">
            <legend className="mb-1.5 text-sm font-semibold text-slate-800">Recruteur à recontacter</legend>
            <div className="flex flex-wrap gap-1.5">
              {recruiters.map((r) => (
                <RecruiterOption key={r.id} name={`recruteur-${switchId}`} on={values.recruiter_id === r.id} onSelect={() => choose(r.id)}>
                  {recruiterName(r)}
                  {recruiterJob(r) && <span className="font-normal text-slate-500"> · {recruiterJob(r)}</span>}
                </RecruiterOption>
              ))}
              <RecruiterOption name={`recruteur-${switchId}`} on={values.recruiter_id === null} onSelect={() => choose(null)}>
                Recruteur non précisé
              </RecruiterOption>
            </div>
          </fieldset>
          <div>
            {!adding && !readOnly && canAddRecruiter && (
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
      className={`inline-flex min-h-9 max-w-full cursor-pointer items-center gap-2 rounded-lg border px-3 py-1 text-sm transition has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-indigo-200 has-[:disabled]:cursor-not-allowed ${
        on ? 'border-2 border-indigo-600 bg-indigo-50 font-semibold text-indigo-900' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'
      }`}
    >
      <input type="radio" name={name} checked={on} onChange={onSelect} className="h-4 w-4 shrink-0 accent-indigo-600" />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </label>
  )
}

const EMPTY_RECRUITER = 'Remplissez au moins une information.'

/** Ajout d'un recruteur (T-67) : tout est facultatif, mais il faut au moins une information. */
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
    if (Object.values(form).every((v) => v.trim() === '')) {
      setFieldErrors({})
      setMessage(EMPTY_RECRUITER)
      return
    }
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
      if (err?.status === 422) {
        const { recruiter: whole, ...fields } = err.errors
        setFieldErrors(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v[0]])))
        setMessage(whole?.[0] ?? null)
      }
      else setMessage(err?.message ?? 'Le recruteur n’a pas pu être ajouté. Réessayez.')
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  const field = (key: keyof typeof form, label: string, type = 'text') => (
    <label className="block text-sm">
      <span className="font-medium text-slate-700">{label}</span>
      <input
        type={type}
        value={form[key]}
        aria-invalid={fieldErrors[key] ? true : undefined}
        onChange={(e) => {
          setForm((f) => ({ ...f, [key]: e.target.value }))
          setMessage((m) => (m === EMPTY_RECRUITER ? null : m))
        }}
        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 pointer-coarse:text-base focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100"
      />
      {fieldErrors[key] && <span className="mt-0.5 block text-xs text-red-700">{fieldErrors[key]}</span>}
    </label>
  )

  return (
    <form onSubmit={(e) => void submit(e)} aria-label="Ajouter un recruteur" className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs text-slate-600">Tout est facultatif : une seule information suffit.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {field('name', 'Nom')}
        {field('job_title', 'Fonction')}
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
