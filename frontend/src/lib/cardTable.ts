/** Tableau sur ordinateur ; sous 768 px, chaque ligne devient une carte avec ses boutons visibles (T-49, E-04). */
export const CARD_TABLE = {
  box: 'relative md:overflow-x-auto md:rounded-2xl md:border md:border-slate-200 md:bg-white',
  table: 'w-full text-left text-sm max-md:block',
  head: 'bg-slate-50 text-slate-600 max-md:sr-only',
  body: 'max-md:block max-md:space-y-3',
  row: 'border-slate-100 align-top max-md:block max-md:rounded-2xl max-md:border max-md:border-slate-200 max-md:bg-white max-md:p-4 max-md:shadow-sm md:border-t',
  cell: 'px-4 py-3 max-md:block max-md:px-0 max-md:py-1 max-md:wrap-anywhere',
  /** Avec `data-label` : le nom de la colonne devant sa valeur, sur la carte seulement. */
  labelled: 'max-md:before:mr-1.5 max-md:before:font-sans max-md:before:text-slate-500 max-md:before:content-[attr(data-label)]',
  actions: 'px-4 py-3 max-md:block max-md:px-0 max-md:pt-3 max-md:pb-0',
} as const
