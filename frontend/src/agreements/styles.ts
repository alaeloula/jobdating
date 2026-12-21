const focus = 'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200'
const control = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${focus}`

export const primary = `${control} bg-indigo-600 text-white hover:bg-indigo-700`
export const secondary = `${control} border border-indigo-600 bg-white text-indigo-700 hover:bg-indigo-50`
export const field = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100'
export const iconButton = `flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition disabled:cursor-not-allowed disabled:opacity-50 ${focus}`
