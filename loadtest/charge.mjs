// Test de charge du jour J (T-51). Participants SIMULÉS, données fictives, sans dépendance.
//
//   CHARGE_MOT_DE_PASSE=… node charge.mjs <scénario> [fichier de résultats]
//
//   arrivee-3min      tous se connectent en 3 minutes, une seule adresse IP (Wi-Fi de l'école)
//   arrivee-1min      tous dans la même minute, une seule adresse IP
//   arrivee-1min-ips  tous dans la même minute, une adresse par personne (réseau mobile)
//   journee           5 minutes de rythme soutenu, puis pointe : 80 entretiens démarrés en 30 secondes
//
// Passe par l'entrée du tunnel Cloudflare (hôte et CF-Connecting-IP) : même chemin que les vrais visiteurs.
import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'

const [scenario, output] = process.argv.slice(2)
const PORT = Number(process.env.CHARGE_PORT ?? 8080)
const HOST = 'charge.test'
const PASSWORD = process.env.CHARGE_MOT_DE_PASSE ?? ''
const DAY_SECONDS = Number(process.env.CHARGE_DUREE ?? 300)
const LEARNERS = 224
const COMPANIES = 40
const PHONES = 2
const SCHOOL_IP = '203.0.113.10' // plage de documentation, jamais routée

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const between = (a, b) => a + Math.random() * (b - a)
const pick = (list) => list[Math.floor(Math.random() * list.length)]
const agent = new http.Agent({ keepAlive: true, maxSockets: Infinity })

// ------------------------------------------------------------------ Mesures
const samples = new Map()
let phase = 'préparation'
const failures = []
/** Requêtes de plus de 1,5 s, regroupées par seconde de départ : montre un gel ponctuel ou une lenteur continue. */
const slow = new Map()
const origin = Date.now()
function record(label, ms, status) {
  const key = `${phase}|${label}`
  if (!samples.has(key)) samples.set(key, { times: [], statuses: {} })
  const s = samples.get(key)
  if (status === 429) {
    s.statuses[429] = (s.statuses[429] ?? 0) + 1 // compté à part : refus voulu, sa durée ne mesure rien
    return
  }
  s.times.push(ms)
  if (ms > 1500) {
    const at = `${phase} ${Math.round((Date.now() - origin - ms) / 1000)} s`
    slow.set(at, [...(slow.get(at) ?? []), `${label} ${Math.round(ms)}`])
  }
  s.statuses[status] = (s.statuses[status] ?? 0) + 1
}

// ------------------------------------------------------------------ Client HTTP avec cookies
class Client {
  constructor(ip) {
    this.ip = ip
    this.cookies = new Map()
  }

  request(label, method, path, body, { raw = false } = {}) {
    const payload = body === undefined ? undefined : JSON.stringify(body)
    const headers = {
      Host: HOST, Accept: raw ? '*/*' : 'application/json', 'X-Requested-With': 'XMLHttpRequest', Origin: `https://${HOST}`, Referer: `https://${HOST}/`,
      'CF-Connecting-IP': this.ip, Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
    }
    if (payload !== undefined) Object.assign(headers, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) })
    if (method !== 'GET' && this.cookies.has('JOBDATING-XSRF')) headers['X-XSRF-TOKEN'] = decodeURIComponent(this.cookies.get('JOBDATING-XSRF'))
    const started = performance.now()
    return new Promise((resolve) => {
      const end = (status, data, headersIn = {}) => {
        record(label, performance.now() - started, status)
        if (status === 0 || status >= 500) failures.push(`${phase} ${label} ${status} ${String(data).slice(0, 120)}`)
        resolve({ status, data, retryAfter: Number(headersIn['retry-after'] ?? 0) })
      }
      const req = http.request({ host: '127.0.0.1', port: PORT, method, path, headers, agent, timeout: 60_000 }, (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('error', (e) => end(0, e.message))
        res.on('end', () => {
          for (const line of res.headers['set-cookie'] ?? []) {
            const [pair] = line.split(';')
            const at = pair.indexOf('=')
            this.cookies.set(pair.slice(0, at), pair.slice(at + 1))
          }
          const buffer = Buffer.concat(chunks)
          let data = buffer
          if (!raw) {
            try {
              data = buffer.length ? JSON.parse(buffer.toString('utf8')) : null
            } catch {
              data = buffer.toString('utf8')
            }
          }
          end(res.statusCode, data, res.headers)
        })
      })
      req.on('timeout', () => req.destroy(new Error('délai de 60 s dépassé')))
      req.on('error', (e) => end(0, e.message))
      req.end(payload)
    })
  }

  get(label, path, options) {
    return this.request(label, 'GET', `/api/v1${path}`, undefined, options)
  }

  post(label, path, body = {}) {
    return this.request(label, 'POST', `/api/v1${path}`, body)
  }

  /** Comme l'écran : jeton, connexion, compte. Refus 429 : attente annoncée, puis nouvel essai. */
  async login(identifier) {
    const started = performance.now()
    let waits = 0
    await this.request('jeton', 'GET', '/sanctum/csrf-cookie')
    for (;;) {
      const r = await this.post('connexion', '/login', { identifier, password: PASSWORD })
      if (r.status === 200) break
      if (r.status === 0 || r.status >= 500) {
        await sleep(between(2000, 4000)) // erreur comptée dans `failures` ; la personne réessaie
        continue
      }
      if (r.status !== 429) throw new Error(`connexion refusée (${r.status}) ${JSON.stringify(r.data).slice(0, 200)}`)
      waits += 1
      await sleep((Math.max(1, r.retryAfter) + between(0, 5)) * 1000)
    }
    await this.get('compte', '/me')
    return { seconds: (performance.now() - started) / 1000, waits }
  }
}

// ------------------------------------------------------------------ Participants
const people = [
  ...Array.from({ length: LEARNERS }, (_, i) => ({ kind: 'learner', id: `apprenant${i + 1}@charge.test` })),
  ...Array.from({ length: COMPANIES * PHONES }, (_, i) => ({ kind: 'company', id: `entreprise${(i % COMPANIES) + 1}`, company: i % COMPANIES, phone: Math.floor(i / COMPANIES) })),
  ...Array.from({ length: 7 }, (_, i) => ({ kind: 'staff', role: 'cme', id: `cme${i + 1}@charge.test` })),
  { kind: 'staff', role: 'admin', id: 'admin@charge.test' },
  { kind: 'staff', role: 'direction', id: 'direction@charge.test' },
]
const ipOf = (n) => `198.18.${Math.floor(n / 250)}.${(n % 250) + 1}` // plage réservée aux essais de performance

async function home(p) {
  const bell = p.client.get('cloche', '/notifications/unread-count')
  if (p.kind === 'learner') await Promise.all([bell, p.client.get('ma journée', '/me/learner-event')])
  else if (p.kind === 'company') await Promise.all([bell, p.client.get('accueil entreprise', '/me/company-event'), p.client.get('résumé passages', '/me/passages/summary')])
  else await Promise.all([bell, p.client.get('statistiques', '/stats/overview'), p.client.get('filtres statistiques', '/stats/options')])
}

/** Cloche (T-41) : chaque écran ouvert relit son nombre de non lues toutes les 60 s ; première lecture avant `first`. */
async function bellLoop(p, until, first = 60_000) {
  for (let wait = between(0, first); Date.now() + wait < until; wait = 60_000) {
    await sleep(wait)
    await p.client.get('cloche', '/notifications/unread-count')
  }
}

async function learnerLoop(p, until, pause) {
  await sleep(between(0, pause * 1000))
  while (Date.now() < until) {
    await p.client.get('ma journée', '/me/learner-event')
    if (Math.random() < 0.5) await p.client.get('mes passages (apprenant)', '/me/learner-passages')
    if (Math.random() < 0.15) await p.client.get('mon CV', '/me/cv')
    await sleep(between(0.5, 1.5) * pause * 1000)
  }
}

const expected = new Map() // passage → dernier contenu dont l'enregistrement a été confirmé
let duplicates = 0
let doubleSends = 0

async function interview(p, learner, { think }) {
  const attempt = { learner_id: learner, attempt_id: randomUUID(), new_meeting: true }
  // Un envoi sur dix est doublé (double appui, réseau instable) : un seul passage doit exister.
  const double = Math.random() < 0.1
  const answers = await Promise.all([p.client.post('démarrer un entretien', '/me/passages', attempt), ...(double ? [p.client.post('démarrer un entretien', '/me/passages', attempt)] : [])])
  const ids = new Set(answers.filter((a) => a.status < 300).map((a) => a.data.data.id))
  if (double) doubleSends += 1
  if (ids.size > 1) duplicates += 1
  const id = [...ids][0]
  if (id === undefined) return
  const state = { client: p.client, values: {} }
  expected.set(id, state)
  const steps = [{ outcome: pick(['retenu', 'a_l_etude', 'non_retenu']) }, { level_technical: 1 + Math.floor(Math.random() * 4) }, { level_communication: 1 + Math.floor(Math.random() * 4) }, { comment: `Commentaire fictif ${randomUUID()}` }]
  for (const step of steps) {
    await sleep(between(0.5, 1.5) * think * 1000)
    const r = await p.client.request('enregistrer une évaluation', 'PATCH', `/api/v1/me/passages/${id}/evaluation`, { save_id: randomUUID(), ...step })
    if (r.status === 200) Object.assign(state.values, step)
  }
  const done = await p.client.post('terminer un entretien', `/me/passages/${id}/finish`)
  state.finished = done.status === 200
}

async function companyLoop(p, until, learnerIds) {
  await sleep(between(0, 20_000))
  let n = p.company * PHONES + p.phone
  const options = p.client.get('grille d’évaluation', '/me/evaluation-options')
  await options
  while (Date.now() < until) {
    await p.client.get('liste des apprenants', '/me/event-learners')
    await sleep(between(1000, 3000))
    await p.client.get('recherche d’un apprenant', `/me/event-learners?search=${encodeURIComponent(`Fictif ${1 + Math.floor(Math.random() * LEARNERS)}`)}`)
    n = (n + COMPANIES * PHONES + 1) % learnerIds.length
    const learner = learnerIds[n]
    await p.client.get('fiche d’un apprenant', `/me/event-learners/${learner}`)
    const link = await p.client.post('lien du CV', `/me/event-learners/${learner}/cv/link`)
    if (link.status === 200) {
      const url = new URL(link.data.url, `https://${HOST}`)
      const cv = await p.client.request('fichier du CV', 'GET', url.pathname + url.search, undefined, { raw: true })
      if (cv.status === 200 && cv.data.length < 900_000) failures.push(`CV incomplet : ${cv.data.length} octets`)
    }
    await sleep(between(2000, 5000))
    await interview(p, learner, { think: 12 })
    await Promise.all([p.client.get('mes passages (entreprise)', '/me/passages'), p.client.get('résumé passages', '/me/passages/summary')])
    await sleep(between(3000, 8000))
  }
}

/** Annonces à tous envoyées pendant l'essai, titre unique : expéditeur et réponses reçues. */
const announcements = []

async function announce(p, times = 1) {
  const message = { attempt_id: randomUUID(), type: 'annonce', title: `Annonce fictive ${randomUUID()}`, body: 'Message fictif', target: 'all' }
  const answers = await Promise.all(Array.from({ length: times }, () => p.client.post('envoyer une annonce', '/notifications', message)))
  announcements.push({ sender: p, title: message.title, answers })
}

async function staffLoop(p, until, index) {
  await sleep(between(0, 30_000))
  let round = 0
  while (Date.now() < until) {
    const started = Date.now()
    const screen = (index + round) % 3
    if (screen === 0) await Promise.all([p.client.get('statistiques', '/stats/overview'), p.client.get('filtres statistiques', '/stats/options')])
    if (screen === 1) await p.client.get('suivi des passages', '/follow-ups')
    if (screen === 2) await Promise.all([p.client.get('statistiques par entreprise', '/stats/companies'), p.client.get('statistiques par apprenant', '/stats/learners')])
    if (p.role !== 'direction') await p.client.post('recherche apprenants (CME)', '/learners/search', {})
    await p.client.get('conventions', '/conventions')
    // Une annonce à tous, envoyée deux fois en même temps : un seul message doit partir (T-41).
    if (round === 1 && p.role === 'admin') await announce(p, 2)
    if (round === 1 && index % 3 === 0) await p.client.get('export Excel', `/stats/export?format=xlsx&current_event_id=${p.eventId}`, { raw: true })
    round += 1
    await sleep(Math.max(1000, 60_000 - (Date.now() - started)))
  }
}

/** Lignes d'une liste paginée plus récentes que `top` ; une réponse invalide est une ERREUR. */
async function newer(p, label, path, top) {
  const found = []
  for (let before = null; ;) {
    const r = await p.client.get(label, before === null ? path : `${path}?before=${before}`)
    if (r.status !== 200 || !Array.isArray(r.data?.data)) {
      failures.push(`annonce : réponse invalide pour ${p.id} (${r.status})`)
      return found
    }
    const fresh = r.data.data.filter((row) => row.id > top)
    found.push(...fresh)
    before = r.data.next_before ?? null
    if (before === null || fresh.length < r.data.data.length) return found
  }
}

/** Avant les envois : dernier numéro et nombre de non lues de chaque compte. */
async function markInbox(p) {
  const [list, bell] = await Promise.all([p.client.get('liste des notifications', '/notifications'), p.client.get('cloche', '/notifications/unread-count')])
  p.inbox = { top: list.data?.data?.[0]?.id ?? 0, unread: bell.data?.unread }
  if (p.role === 'admin') p.sentTop = (await p.client.get('messages envoyés', '/notifications/sent')).data?.data?.[0]?.id ?? 0
}

/** Chaque annonce : un seul message, UNE fois chez chaque compte, jamais chez l'expéditeur, et RIEN d'autre. Tout écart est une ERREUR. */
async function verifyMessages() {
  const accounts = people.filter((p) => !(p.phone > 0))
  const check = (ok, text) => { if (!ok) failures.push(`annonce : ${text}`) }
  const doubled = announcements.filter((a) => a.answers.length === 2).length
  check(doubled === 1 && announcements.length === 9, `${announcements.length} annonces dont ${doubled} doublée(s) au lieu de 9 dont 1`)
  const admin = people.find((p) => p.role === 'admin')
  const sent = await newer(admin, 'messages envoyés', '/notifications/sent', admin.sentTop)
  check(sent.length === announcements.length, `${sent.length} messages enregistrés au lieu de ${announcements.length}`)
  for (const { title, answers } of announcements) {
    const statuses = answers.map((a) => a.status).sort().join()
    check(statuses === (answers.length === 2 ? '200,201' : '201'), `réponses ${statuses}`)
    const ids = new Set(answers.map((a) => a.data?.data?.id))
    const mine = sent.filter((m) => m.title === title)
    check(mine.length === 1 && ids.size === 1 && ids.has(mine[0]?.id), `${mine.length} message(s) enregistré(s), numéros reçus ${[...ids].join(', ')}`)
    check(mine[0]?.recipients_count === accounts.length - 1, `${mine[0]?.recipients_count} destinataires au lieu de ${accounts.length - 1}`)
  }
  let wrong = 0
  await Promise.all(accounts.map(async (p) => {
    const [inbox, bell] = await Promise.all([newer(p, 'liste des notifications', '/notifications', p.inbox.top), p.client.get('cloche', '/notifications/unread-count')])
    const titles = announcements.filter((a) => a.sender !== p).map((a) => a.title).sort()
    if (inbox.map((n) => n.title).sort().join() !== titles.join() || bell.data?.unread !== p.inbox.unread + titles.length) wrong += 1
  }))
  check(wrong === 0, `${wrong} compte(s) avec une annonce absente, en double ou en trop`)
  return { annonces: announcements.length, comptes_verifies: accounts.length, comptes_incorrects: wrong }
}

/** Relit chaque passage créé : contenu égal au dernier enregistrement CONFIRMÉ. */
async function verify() {
  phase = 'vérification'
  let wrong = 0
  const all = [...expected]
  for (let i = 0; i < all.length; i += 8) {
    await Promise.all(all.slice(i, i + 8).map(async ([id, state]) => {
      const r = await state.client.get('relecture', `/me/passages/${id}`)
      const e = r.data?.data?.evaluation ?? {}
      const value = (v) => (v && typeof v === 'object' ? v.value : v)
      const same = Object.entries(state.values).every(([k, v]) => value(e[k]) === v)
      if (r.status !== 200 || !same || !state.finished) {
        wrong += 1
        if (wrong <= 3) failures.push(`passage ${id} : attendu ${JSON.stringify(state.values)}, terminé ${state.finished}, lu ${JSON.stringify(e).slice(0, 300)}`)
      }
    }))
  }
  return { crees: all.length, incorrects: wrong, doublesEnvois: doubleSends, doublons: duplicates }
}

function report(extra) {
  const q = (t, p) => t[Math.min(t.length - 1, Math.ceil(t.length * p) - 1)]
  const rows = [...samples].map(([key, s]) => {
    const [ph, label] = key.split('|')
    const t = s.times.sort((a, b) => a - b)
    return { phase: ph, action: label, nombre: t.length, median: Math.round(q(t, 0.5) ?? 0), p95: Math.round(q(t, 0.95) ?? 0), max: Math.round(t.at(-1) ?? 0), statuts: s.statuses }
  })
  const result = { scenario, ...extra, erreurs: failures.length, exemples: failures.slice(0, 8), lentes: Object.fromEntries([...slow].map(([k, v]) => [k, `${v.length} : ${v.slice(0, 5).join(', ')}`])), lignes: rows }
  if (output) writeFileSync(output, JSON.stringify(result, null, 1))
  const { lignes, ...head } = result
  console.log(JSON.stringify(head, null, 1))
  for (const r of rows.sort((a, b) => a.phase.localeCompare(b.phase) || b.p95 - a.p95)) {
    console.log(`${r.phase.padEnd(12)} ${r.action.padEnd(32)} n=${String(r.nombre).padStart(5)}  méd=${String(r.median).padStart(6)}  p95=${String(r.p95).padStart(6)}  max=${String(r.max).padStart(6)} ms  ${JSON.stringify(r.statuts)}`)
  }
}

// ------------------------------------------------------------------ Scénarios
if (PASSWORD === '') throw new Error('CHARGE_MOT_DE_PASSE manquant')
const ARRIVALS = { 'arrivee-3min': [180, true], 'arrivee-1min': [60, true], 'arrivee-1min-ips': [60, false] }
if (ARRIVALS[scenario]) {
  const [seconds, single] = ARRIVALS[scenario]
  phase = 'arrivée'
  const shuffled = people.map((p, i) => ({ ...p, client: new Client(single ? SCHOOL_IP : ipOf(i)) })).sort(() => Math.random() - 0.5)
  const entries = await Promise.all(shuffled.map(async (p, i) => {
    await sleep((i / shuffled.length) * seconds * 1000)
    const entry = await p.client.login(p.id)
    await home(p)
    return entry
  }))
  const t = entries.map((e) => e.seconds).sort((a, b) => a - b)
  report({ personnes: t.length, refusees_au_moins_une_fois: entries.filter((e) => e.waits > 0).length, entree_mediane_s: +t[Math.floor(t.length / 2)].toFixed(1), entree_p95_s: +t[Math.floor(t.length * 0.95)].toFixed(1), entree_max_s: +t.at(-1).toFixed(1) })
} else if (scenario === 'journee') {
  people.forEach((p, i) => { p.client = new Client(ipOf(i)) })
  const queue = [...people]
  await Promise.all(Array.from({ length: 6 }, async () => { for (let p = queue.shift(); p; p = queue.shift()) await p.client.login(p.id) }))
  const accounts = people.filter((p) => !(p.phone > 0))
  await Promise.all(Array.from({ length: 6 }, async () => { for (let p = accounts.shift(); p; p = accounts.shift()) await markInbox(p) }))
  const companies = people.filter((p) => p.kind === 'company')
  const learners = people.filter((p) => p.kind === 'learner')
  const staff = people.filter((p) => p.kind === 'staff')
  const first = await companies[0].client.get('liste des apprenants', '/me/event-learners')
  const pages = first.data.meta.last_page
  const learnerIds = first.data.data.map((l) => l.id)
  for (let page = 2; page <= pages; page++) learnerIds.push(...(await companies[0].client.get('liste des apprenants', `/me/event-learners?page=${page}`)).data.data.map((l) => l.id))
  const eventId = (await staff[0].client.get('conventions', '/conventions')).data.event.id
  staff.forEach((p) => { p.eventId = eventId })

  phase = 'journée'
  let until = Date.now() + DAY_SECONDS * 1000
  await Promise.all([...learners.map((p) => learnerLoop(p, until, 40)), ...companies.map((p) => companyLoop(p, until, learnerIds)), ...staff.map((p, i) => staffLoop(p, until, i)), ...people.map((p) => bellLoop(p, until))])

  phase = 'pointe'
  until = Date.now() + 30_000
  await Promise.all([
    ...companies.map(async (p, i) => {
      await sleep(between(0, 30_000))
      await p.client.get('fiche d’un apprenant', `/me/event-learners/${learnerIds[(i * 2 + 1) % learnerIds.length]}`)
      await interview(p, learnerIds[(i * 2 + 1) % learnerIds.length], { think: 1.5 })
    }),
    ...learners.map((p) => learnerLoop(p, until, 10)),
    ...staff.map((p) => home(p)),
    // Huit annonces à tous au même instant : les envois passent l'un après l'autre.
    ...staff.filter((p) => p.role !== 'direction').map((p) => announce(p)),
    ...people.map((p) => bellLoop(p, until, 29_000)),
  ])
  report({ passages: await verify(), annonces: await verifyMessages() })
} else {
  throw new Error('scénario inconnu : arrivee-3min, arrivee-1min, arrivee-1min-ips, journee')
}
agent.destroy()
