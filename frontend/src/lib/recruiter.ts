/** Informations d'un recruteur : toutes facultatives, au moins une existe (T-67, DECISIONS 22/12). */
export interface RecruiterInfo {
  name: string | null
  email: string | null
  phone: string | null
  job_title: string | null
}

/** Nom affiché : à défaut l'e-mail, puis le téléphone, puis la fonction (même ordre que le serveur). */
export function recruiterName(r: RecruiterInfo): string {
  return r.name || r.email || r.phone || r.job_title || 'Recruteur'
}

/** E-mail et téléphone, sans répéter celui qui sert déjà de nom. */
export function recruiterContacts(r: RecruiterInfo): string[] {
  const shown = recruiterName(r)
  return [r.email, r.phone].filter((v): v is string => Boolean(v) && v !== shown)
}

/** Fonction, sauf si elle sert déjà de nom. */
export function recruiterJob(r: RecruiterInfo): string | null {
  return r.job_title && r.job_title !== recruiterName(r) ? r.job_title : null
}
