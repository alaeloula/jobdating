import type { ReferentialType } from '../referentials/config'
import { useReferentialOptions } from '../referentials/api'
import { ChevronGlyph } from './ui'

const FIELD = 'min-h-9 cursor-pointer appearance-none rounded-full border py-1.5 pl-3.5 pr-9 text-sm font-medium transition'
const tone = (value: string) => (value ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400')

/** Filtre sur un référentiel (filière, campus…), valeurs désactivées comprises (T-23, mis en commun par T-33). */
export default function FilterSelect({ type, label, all, value, onChange }: { type: ReferentialType; label: string; all: string; value: string; onChange: (value: string) => void }) {
  const options = useReferentialOptions(type, true)
  return (
    <ChoiceSelect label={label} all={all} value={value} onChange={onChange} options={(options.data ?? []).map((o) => ({ value: String(o.id), label: `${o.label}${o.active ? '' : ' (inactive)'}` }))} />
  )
}

/** Même présentation pour une liste de choix fixes (suite envisagée). */
export function ChoiceSelect({ label, all, value, onChange, options }: { label: string; all: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="relative">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${FIELD} ${tone(value)}`}>
        <option value="">
          {label} : {all}
        </option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronGlyph className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 rotate-90 text-slate-500" />
    </div>
  )
}
