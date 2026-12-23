import { readFile } from 'node:fs/promises'
import { expect, test, type Page, type Response } from '@playwright/test'

/**
 * Parcours entreprise du jour J, de bout en bout, à 375 px (CDC 6.5 et 11.1 ; plan T-34 v1.2, § 5).
 * Application RÉELLE (API, base jobdating_e2e, session Sanctum) ; données FICTIVES (E2eSeeder).
 * Sélecteurs par rôle et nom accessible ; aucune pause fixe.
 */
const USERNAME = 'e2e-entreprise'
const PASSWORD = 'E2e-JobDating-2026!'

/** Date du Maroc (AAAA-MM-JJ). */
function moroccoDate(): string {
  return new Intl.DateTimeFormat('fr-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

/** Écritures refusées car le jour J est fini : seulement si la date a réellement changé (décision 8). */
function watchClosing(page: Page): void {
  page.on('response', async (response: Response) => {
    if (response.status() !== 409 || !response.url().includes('/api/v1/me/passages')) return
    const body = await response.text().catch(() => '')
    if (body.includes('passage_closed') && process.env.E2E_SEED_DATE && moroccoDate() !== process.env.E2E_SEED_DATE) {
      throw new Error('Jour J terminé pendant le test (minuit franchi) : relancer « npm run e2e ».')
    }
  })
}

const bottomNav = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' })

async function openLearner(page: Page, name: string): Promise<void> {
  await bottomNav(page).getByRole('link', { name: 'Apprenants' }).click()
  const search = page.getByRole('searchbox')
  await search.fill(name)
  // Téléphone : la carte de l'apprenant est un bouton qui ouvre la fiche en pleine page.
  await page.getByRole('button', { name: `Voir la fiche de ${name}` }).click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

async function startInterview(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Démarrer l’entretien' }).click()
  await expect(page.getByRole('heading', { name: 'Entretien en cours' })).toBeVisible()
  // Téléphone : bascule « CV | Évaluation » ; la grille est affichée par défaut.
}

/** La sauvegarde automatique a confirmé tous les choix (avant de quitter ou de finaliser). */
async function saved(page: Page): Promise<void> {
  await expect(page.getByText(/Enregistré automatiquement/).first()).toBeVisible()
}

test('parcours entreprise du jour J sur téléphone', async ({ page }) => {
  watchClosing(page)

  await test.step('1. Connexion → accueil de l’événement', async () => {
    await page.goto('/login')
    await page.getByRole('button', { name: 'Entreprise' }).click()
    await page.getByRole('textbox', { name: /nom d.utilisateur/ }).fill(USERNAME)
    await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD)
    await page.getByRole('button', { name: 'Se connecter' }).click()
    await expect(page.getByRole('heading', { name: 'Bonjour, Entreprise E2E' })).toBeVisible()
    const main = page.getByRole('main')
    await expect(main.getByText(/JobDating E2E/).first()).toBeVisible()
    await expect(main.getByText(/Étage 1/).first()).toBeVisible()
    await expect(page.getByRole('link', { name: /Rechercher un apprenant/ })).toBeVisible()
  })

  await test.step('2. Recherche → fiche → CV réellement servi (PDF)', async () => {
    const pdf = page.waitForResponse((r) => r.url().includes('/cv-files/') && r.request().method() === 'GET')
    await openLearner(page, 'Prénom E2E Un')
    const response = await pdf
    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toContain('application/pdf')
    expect((await response.body()).subarray(0, 5).toString()).toBe('%PDF-')
    const preview = page.getByRole('region', { name: 'Aperçu du CV de Prénom E2E Un' })
    await expect(preview.locator('canvas')).toBeVisible()
    await expect(preview.getByText('CV fictif E2E')).toBeAttached()
  })

  await test.step('3. Démarrer → grille (sauvegarde automatique) → Terminer', async () => {
    await startInterview(page)
    await page.getByRole('button', { name: /^Adéquat/ }).click()
    await page.getByRole('radio', { name: 'Stage de pré-embauche' }).click()
    // T-67 : appréciation et points cités repliés dans « Plus de détails ».
    await page.getByRole('button', { name: /^Plus de détails/ }).click()
    await page.getByRole('button', { name: /^3 sur 4 : Claire et structurée/ }).click()
    await page.getByRole('textbox', { name: 'Commentaire' }).fill('Échange fictif de bout en bout.')
    await page.getByRole('textbox', { name: 'Commentaire' }).blur()
    await saved(page)
    await page.getByRole('button', { name: 'Terminer l’entretien' }).click()
    await expect(page.getByText('Entretien avec Prénom E2E Un terminé.')).toBeVisible()
  })

  await test.step('4. Mes passages → Modifier → Enregistrer les modifications', async () => {
    await bottomNav(page).getByRole('link', { name: /^Mes passages/ }).click()
    const rows = page.getByRole('list', { name: 'Passages' })
    await expect(rows.getByRole('listitem')).toHaveCount(1)
    await expect(rows.getByText(/Adéquat · Stage de pré-embauche/)).toBeVisible()
    await rows.getByRole('link', { name: 'Modifier : Prénom E2E Un' }).click()
    await expect(page.getByRole('heading', { name: 'Modifier l’évaluation' })).toBeVisible()
    // T-67 : après rechargement, le niveau relu sur le serveur est dans « Plus de détails », replié à l'ouverture.
    await page.reload()
    await expect(page.getByRole('button', { name: /^Plus de détails 1 renseigné/ })).toHaveAttribute('aria-expanded', 'false')
    await page.getByRole('button', { name: /^Plus de détails/ }).click()
    await expect(page.getByRole('button', { name: /^3 sur 4 : Claire et structurée/ })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: /^À l’étude/ }).click()
    // T-65 : un seul choix ; « Autre » et son texte, puis enregistrement AVANT la fin du délai de frappe.
    await page.getByRole('radio', { name: 'Autre' }).click()
    await expect(page.getByRole('radio', { name: 'Stage de pré-embauche' })).toHaveAttribute('aria-checked', 'false')
    await page.getByRole('textbox', { name: 'Précisez (facultatif)' }).fill('Mission E2E fictive')
    await page.getByRole('button', { name: 'Enregistrer les modifications' }).click()
    await expect(page.getByText('Évaluation de Prénom E2E Un enregistrée.')).toBeVisible()
    await expect(page.getByRole('list', { name: 'Passages' }).getByText(/À l’étude · Autre : Mission E2E fictive/)).toBeVisible()
  })

  await test.step('5. Interruption puis « Compléter »', async () => {
    await openLearner(page, 'Prénom E2E Deux')
    await startInterview(page)
    await page.getByRole('button', { name: /^Non adéquat/ }).click()
    await saved(page)
    await bottomNav(page).getByRole('link', { name: /^Mes passages/ }).click()
    await expect(bottomNav(page).getByRole('link', { name: /Mes passages\s*, 1 à évaluer/ })).toBeVisible()
    await page.getByRole('link', { name: 'Compléter : Prénom E2E Deux' }).click()
    await expect(page.getByRole('button', { name: /^Non adéquat/ })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Terminer l’entretien' }).click()
    await expect(page.getByText('Entretien avec Prénom E2E Deux terminé.')).toBeVisible()
  })

  await test.step('6. Annulation d’un passage', async () => {
    await openLearner(page, 'Prénom E2E Trois')
    await startInterview(page)
    await page.getByRole('button', { name: 'Autres actions' }).click()
    await page.getByRole('menuitem', { name: 'Annuler ce passage' }).click()
    await page.getByRole('button', { name: 'Confirmer l’annulation' }).click()
    await expect(page.getByText('Passage avec Prénom E2E Trois annulé : il ne compte plus.')).toBeVisible()
    await bottomNav(page).getByRole('link', { name: /^Mes passages/ }).click()
    await expect(page.getByRole('list', { name: 'Passages' }).getByRole('listitem')).toHaveCount(2)
    await expect(page.getByText('Prénom E2E Trois')).toHaveCount(0)
  })

  await test.step('6 bis. Export CSV de « Mes passages » (T-61)', async () => {
    await page.getByRole('button', { name: 'Exporter' }).click()
    const download = page.waitForEvent('download')
    await page.getByRole('menuitem', { name: /CSV/ }).click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/^jobdating-mes-passages-\d{8}-\d{4}\.csv$/)
    await expect(page.getByRole('status')).toContainText('Fichier enregistré')
    const text = await readFile(await file.path(), 'utf8')
    const lines = text.replace(/^﻿/, '').trim().split(/\r?\n/)
    expect(lines[0]).toBe('"Export : Mes passages – liste des passages"')
    expect(lines[1]).toContain('JobDating E2E')
    expect(lines[2]).toMatch(/^"Généré le \d{2}\/\d{2}\/\d{4} à \d{2}:\d{2} \(heure du Maroc\) par /)
    expect(lines[3]).toBe('')
    expect(lines[4]).toBe('Nom;Prénom;Filière;Campus;"Date et heure";"Rencontre n°";Statut;"Suite envisagée";Opportunités')
    // Lignes = passages affichés (le passage annulé n'y figure pas).
    const rows = lines.slice(5)
    expect(rows).toHaveLength(2)
    expect(rows.join('\n')).toContain('E2E Un')
    expect(rows.find((r) => r.includes('E2E Un'))).toContain('Autre : Mission E2E fictive')
    expect(rows.join('\n')).toContain('E2E Deux')
    expect(rows.join('\n')).not.toContain('E2E Trois')
  })

  await test.step('7. Tableau de bord et vue par apprenant', async () => {
    await page.getByRole('button', { name: 'Vue par apprenant' }).click()
    await expect(page.getByRole('list', { name: 'Apprenants rencontrés' }).getByRole('listitem')).toHaveCount(2)
    await bottomNav(page).getByRole('link', { name: 'Accueil' }).click()
    const day = page.getByRole('region', { name: 'Votre journée' })
    await expect(day.getByText('passages', { exact: true })).toBeVisible()
    await expect(day).toContainText('2passages')
    await expect(day).toContainText('2apprenants rencontrés')
    await expect(day).toContainText('0à évaluer')
    await expect(page.getByRole('region', { name: 'Derniers passages' }).getByRole('listitem')).toHaveCount(2)
  })

  await test.step('8. Vérification côté serveur (session du navigateur)', async () => {
    const summary = await page.evaluate(async () => {
      const response = await fetch('/api/v1/me/passages/summary', { headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, credentials: 'include' })
      return { status: response.status, body: await response.json() }
    })
    expect(summary.status).toBe(200)
    expect(summary.body.counts).toEqual({ passages: 2, learners: 2, to_evaluate: 0 })
    expect(summary.body.phase).toBe('day')
  })

  await test.step('9. « Mon compte » puis déconnexion', async () => {
    await page.getByRole('link', { name: 'Mon compte' }).click()
    await expect(page.getByRole('heading', { name: 'Mon profil' })).toBeVisible()
    await page.getByRole('button', { name: 'Se déconnecter' }).click()
    await expect(page).toHaveURL(/\/login/)
  })
})
