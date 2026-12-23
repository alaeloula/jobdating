import { describe, expect, it } from 'vitest'
import { recruiterContacts, recruiterJob, recruiterName } from './recruiter'

const none = { name: null, email: null, phone: null, job_title: null }

/** Recruteur aux informations facultatives (T-67) : toujours un texte, jamais la même information deux fois. */
describe('Recruteur affiché', () => {
  it.each([
    [{ name: 'Sara Fictive', email: 's@example.test', phone: '06', job_title: 'RH' }, 'Sara Fictive', ['s@example.test', '06'], 'RH'],
    [{ ...none, email: 's@example.test', phone: '06', job_title: 'RH' }, 's@example.test', ['06'], 'RH'],
    [{ ...none, phone: '06', job_title: 'RH' }, '06', [], 'RH'],
    [{ ...none, job_title: 'RH' }, 'RH', [], null],
    [{ ...none, name: '', phone: '06' }, '06', [], null],
    [none, 'Recruteur', [], null],
  ])('%o', (r, name, contacts, job) => {
    expect(recruiterName(r)).toBe(name)
    expect(recruiterContacts(r)).toEqual(contacts)
    expect(recruiterJob(r)).toBe(job)
  })
})
