#!/usr/bin/env node
/**
 * Lanceur du test de bout en bout (T-34, plan v1.2, § 3) : `npm run e2e`.
 * Prépare un environnement ISOLÉ (conteneur e2e, base jobdating_e2e, stockage et dépendances propres),
 * vérifie l'isolation AVANT toute remise à zéro, démarre l'API (8100) et Vite (5174), lance Playwright,
 * puis arrête TOUJOURS ce qu'il a démarré. Ne touche jamais au MySQL de développement ni à ses volumes.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const frontend = resolve(here, '..')
const root = resolve(frontend, '..')
const backend = join(root, 'backend')
/** Verrou : port réservé tenu ouvert pendant toute l'exécution (exclusif et libéré par le système à l'arrêt). */
const LOCK_PORT = 8199
const API_PORT = 8100
const VITE_PORT = 5174
const API_CONTAINER = 'jobdating-e2e-api'
const COMPOSE_E2E = ['compose', '-f', join(root, 'docker-compose.e2e.yml')]
const isWindows = process.platform === 'win32'

const owned = { lock: null, api: false, vite: null }

function log(message) {
  console.log(`[e2e] ${message}`)
}

function fail(message) {
  const error = new Error(message)
  error.e2e = true
  throw error
}

/** Commande synchrone ; `input` éventuel sur l'entrée standard. Échec → arrêt. */
function run(command, args, { input, env, quiet = false } = {}) {
  const result = spawnSync(command, args, { cwd: root, input, env: { ...process.env, ...env }, stdio: input ? ['pipe', quiet ? 'pipe' : 'inherit', 'inherit'] : ['ignore', quiet ? 'pipe' : 'inherit', 'inherit'], shell: false, encoding: 'utf8' })
  if (result.status !== 0) fail(`Échec : ${command} ${args.join(' ')}`)
  return result.stdout ?? ''
}

function e2e(args, env) {
  return run('docker', [...COMPOSE_E2E, 'run', '--rm', '-T', ...args], { env })
}

// 1. Verrou : le système d'exploitation n'accorde le port qu'à un seul processus et le libère si celui-ci
// s'arrête (même brutalement). Aucun verrou abandonné à reprendre (revue du code T-34, constat 1).
function takeLock() {
  return new Promise((ok, ko) => {
    const server = createServer()
    server.once('error', () => ko(Object.assign(new Error(`Une autre exécution du test est en cours (port de verrou ${LOCK_PORT} occupé).`), { e2e: true })))
    server.listen({ port: LOCK_PORT, host: '127.0.0.1', exclusive: true }, () => {
      server.unref()
      owned.lock = server
      ok()
    })
  })
}

// 2. Heure du Maroc : pas de démarrage entre 23:30 et 23:59 (décision 8). E2E_NOW : simulation de contrôle.
function moroccoTime(now) {
  const parts = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit', year: 'numeric', month: '2-digit', day: '2-digit', hourCycle: 'h23' }).formatToParts(now)
  const get = (type) => parts.find((p) => p.type === type)?.value ?? '00'
  return { hour: Number(get('hour')), minute: Number(get('minute')), date: `${get('year')}-${get('month')}-${get('day')}` }
}

function checkHour() {
  const now = process.env.E2E_NOW ? new Date(process.env.E2E_NOW) : new Date()
  const { hour, minute, date } = moroccoTime(now)
  if (hour === 23 && minute >= 30) fail(`Il est ${hour}:${String(minute).padStart(2, '0')} au Maroc : le parcours du jour J pourrait franchir minuit. Relancez après minuit.`)
  return date
}

function portFree(port) {
  return new Promise((ok) => {
    const server = createServer()
    server.once('error', () => ok(false))
    server.once('listening', () => server.close(() => ok(true)))
    server.listen(port, '127.0.0.1')
  })
}

/** Attente STRICTEMENT bornée : chaque requête est annulée au plus tard à l'échéance (revue du code T-34, constat 4). */
async function waitFor(url, label, timeoutMs = 120_000) {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(Math.max(1, Math.min(5_000, end - Date.now()))) })
      if (response.ok) return
    } catch {
      // pas encore prêt, ou requête annulée
    }
    await new Promise((r) => setTimeout(r, Math.max(0, Math.min(1_000, end - Date.now()))))
  }
  fail(`${label} ne répond pas dans le délai (${url}).`)
}

/** Volumes e2e recréés vides : une suppression impossible arrête tout, sauf un volume simplement absent (constat 3). */
function removeE2eVolumes() {
  for (const volume of ['jobdating-e2e_e2e-storage', 'jobdating-e2e_e2e-cache']) {
    const present = spawnSync('docker', ['volume', 'inspect', volume], { stdio: 'ignore' }).status === 0
    if (!present) continue
    // Conteneurs e2e arrêtés qui retiendraient le volume (jamais ceux du développement).
    const holders = spawnSync('docker', ['ps', '-aq', '--filter', `volume=${volume}`, '--filter', 'label=com.docker.compose.project=jobdating-e2e'], { encoding: 'utf8' }).stdout.trim()
    if (holders) spawnSync('docker', ['rm', '-f', ...holders.split(/\s+/)], { stdio: 'ignore' })
    const removed = spawnSync('docker', ['volume', 'rm', volume], { encoding: 'utf8' })
    if (removed.status !== 0) fail(`Impossible de vider le volume ${volume} : ${removed.stderr.trim()}`)
  }
}

/**
 * Navigateur réellement démarrable, dans le MÊME mode que le scénario (headless par défaut : « Headless
 * Shell »), avant toute préparation (contre-revue du code T-34, constat 1). Aucun chemin codé en dur.
 */
async function checkBrowser() {
  const { chromium } = await import('@playwright/test')
  try {
    const browser = await chromium.launch()
    await browser.close()
  } catch {
    fail('Chromium de Playwright absent ou incomplet : lancez « npx playwright install chromium » dans frontend/.')
  }
}

function stopVite() {
  const child = owned.vite
  owned.vite = null
  if (!child || child.exitCode !== null) return
  if (isWindows) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  else {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      child.kill('SIGTERM')
    }
  }
}

// 10. Nettoyage dans tous les cas : seulement ce que cette exécution a créé.
function cleanup() {
  stopVite()
  if (owned.api) {
    spawnSync('docker', ['rm', '-f', API_CONTAINER], { stdio: 'ignore' })
    owned.api = false
  }
  if (owned.lock) {
    owned.lock.close()
    owned.lock = null
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    log(`Interruption (${signal}) : nettoyage.`)
    cleanup()
    process.exit(130)
  })
}

async function main() {
  await takeLock()
  const seedDate = checkHour()
  await checkBrowser()

  // 3. Prérequis.
  if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) fail('Docker ne répond pas : démarrez Docker Desktop.')
  for (const file of [join(backend, '.env.e2e'), join(root, 'docker', 'e2e', 'empty.env'), join(root, 'docker-compose.e2e.yml')]) {
    if (!existsSync(file)) fail(`Fichier requis absent : ${file}`)
  }
  for (const port of [API_PORT, VITE_PORT]) {
    if (!(await portFree(port))) fail(`Le port ${port} est déjà utilisé : arrêtez le programme qui l'occupe (aucun serveur existant n'est réutilisé).`)
  }
  // Points de montage du conteneur (poste neuf ou CI) : un .env VIDE est créé seulement s'il n'existe pas.
  if (!existsSync(join(backend, '.env'))) writeFileSync(join(backend, '.env'), '')
  mkdirSync(join(backend, 'vendor'), { recursive: true })

  // 4. MySQL de développement (démarré si besoin, jamais recréé) ; base et compte dédiés (administrateur).
  log('MySQL…')
  run('docker', ['compose', 'up', '-d', '--wait', 'mysql'])
  run('docker', ['compose', 'exec', '-T', 'mysql', 'mysql', '-uroot', '-proot'], { input: readFileSync(join(root, 'docker', 'mysql', 'init', '03-base-e2e.sql'), 'utf8') })

  // 5. Dépendances PHP dans le conteneur isolé (décision 10), volume e2e-vendor seulement.
  log('Dépendances PHP (volume e2e)…')
  run('docker', [...COMPOSE_E2E, 'build', 'e2e'])
  e2e(['e2e', 'sh', '-c', 'composer install --no-scripts --no-interaction --prefer-dist --no-progress && php artisan package:discover'], { E2E_VENDOR_MODE: 'rw' })

  // 5 bis. Stockage et cache e2e recréés vides (seulement ces deux volumes), puis contrôle d'isolation.
  log('Stockage e2e et contrôle d’isolation…')
  removeE2eVolumes()
  e2e(['e2e', 'sh', '-c', 'mkdir -p storage/app/private storage/app/public storage/framework/cache storage/framework/sessions storage/framework/views storage/logs && touch storage/.e2e-volume && php artisan package:discover >/dev/null && php artisan e2e:check'])

  // 6. Base remise à zéro et remplie (données fictives) — seulement après le contrôle.
  log('Base jobdating_e2e…')
  e2e(['e2e', 'sh', '-c', 'php artisan e2e:check && php artisan migrate:fresh --seed --seeder=E2eSeeder --force'])

  // 7. API dans le conteneur isolé, sans rechargement (environnement transmis tel quel).
  log(`API sur ${API_PORT}…`)
  spawnSync('docker', ['rm', '-f', API_CONTAINER], { stdio: 'ignore' })
  run('docker', [...COMPOSE_E2E, 'run', '-d', '--name', API_CONTAINER, '-p', `127.0.0.1:${API_PORT}:${API_PORT}`, 'e2e', 'php', 'artisan', 'serve', '--host=0.0.0.0', `--port=${API_PORT}`, '--no-reload'], { quiet: true })
  owned.api = true
  await waitFor(`http://127.0.0.1:${API_PORT}/up`, 'L’API e2e')

  // 8. Vite avec la cible du proxy dans SON environnement.
  log(`Vite sur ${VITE_PORT}…`)
  owned.vite = spawn(isWindows ? 'npx.cmd' : 'npx', ['vite', '--port', String(VITE_PORT), '--strictPort', '--host', 'localhost'], {
    cwd: frontend,
    env: { ...process.env, E2E_API_TARGET: `http://127.0.0.1:${API_PORT}` },
    stdio: 'ignore',
    detached: !isWindows,
    shell: isWindows,
  })
  await waitFor(`http://localhost:${VITE_PORT}/`, 'Vite')

  // 9. Playwright.
  log('Playwright (375 px)…')
  const result = spawnSync(isWindows ? 'npx.cmd' : 'npx', ['playwright', 'test', ...process.argv.slice(2)], { cwd: frontend, stdio: 'inherit', env: { ...process.env, E2E_SEED_DATE: seedDate }, shell: isWindows })
  return result.status ?? 1
}

let code = 1
try {
  code = await main()
} catch (error) {
  console.error(`[e2e] ${error.e2e ? error.message : error.stack}`)
  code = 1
} finally {
  cleanup()
}
process.exit(code)
