/** Intervention de l'administration sur un passage (RG-ADP-03, T-43) ; jamais envoyée à l'apprenant. */
export type AdminMentionValue = 'created' | 'updated' | null

const LABELS = { created: 'Créé par l’administration', updated: 'Modifié par l’administration' } as const

export default function AdminMention({ value, className = '' }: { value: AdminMentionValue | undefined; className?: string }) {
  if (!value) return null
  return <span className={`inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800 ring-1 ring-sky-200 ${className}`}>{LABELS[value]}</span>
}
