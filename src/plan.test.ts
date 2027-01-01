import { expect, it } from 'vitest'
import { addDays, bestOffer, diff, endOf, offerTotal, orderBy, schedule, tooEarly, waitsFor } from './plan'
import type { Quote, Stage } from './types'

const st = (id: string, o: Partial<Stage> = {}): Stage => ({ id, name: id, sort: 0, budget: null, start_date: null, days: 5, dry_days: 0, depends_on: [], done: false, ...o })
it('liczy daty także przez zmianę czasu i lata', () => {
  expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
  expect(addDays('2027-03-27', 2)).toBe('2027-03-29')
  expect(diff('2027-03-27', '2027-03-29')).toBe(2)
  expect(endOf(st('a', { start_date: '2027-01-01', days: 1 }))).toBe('2027-01-01')
})
it('następny etap czeka na koniec pracy i schnięcie', () => {
  const r = schedule([st('c', { depends_on: ['a', 'b'] }), st('a', { dry_days: 10 }), st('b', { days: 7 })], '2027-01-01')
  expect(r.map((s) => s.start_date)).toEqual(['2027-01-16', '2027-01-01', '2027-01-01'])
})
it('przesuwa tylko kolidujące i nie rusza ukończonych', () => {
  const s = [st('a', { start_date: '2027-01-01' }), st('b', { start_date: '2027-01-03', depends_on: ['a'] }), st('c', { start_date: '2027-01-04', depends_on: ['b'] }), st('d', { start_date: '2027-02-01', depends_on: ['a'] }), st('e', { start_date: '2027-01-02', depends_on: ['a'], done: true })]
  expect(tooEarly(s[1], s)).toBe('2027-01-06')
  expect(schedule(s, null).map((x) => x.start_date)).toEqual(['2027-01-01', '2027-01-06', '2027-01-11', '2027-02-01', '2027-01-02'])
})
it('wykrywa koło i nie zawiesza się na nim', () => {
  const s = [st('a', { depends_on: ['b'] }), st('b', { depends_on: ['a'] })]
  expect(waitsFor('a', 'b', s)).toBe(true)
  expect(schedule(s, '2027-01-01')).toHaveLength(2)
})
it('termin zamówienia liczy od etapu albo własnej daty', () => {
  const b = { id: '', name: '', quantity: '', room_id: null, stage_id: 'a', need_by: null, lead_days: 14, status: 'do_kupienia' as const, notes: '' }
  expect(orderBy(b, [st('a', { start_date: '2027-02-15' })])).toBe('2027-02-01')
  expect(orderBy({ ...b, need_by: '2027-01-20' }, [])).toBe('2027-01-06')
  expect(orderBy(b, [st('a')])).toBeNull()
})
it('najtańsza oferta musi obejmować cały zakres', () => {
  const q: Quote = { id: '', name: '', chosen: null, created_at: '', updated_at: '', lines: [{ id: '1', name: '' }, { id: '2', name: '' }], offers: [{ id: 'tania', contractor: '', notes: '', prices: { 1: 10 } }, { id: 'pelna', contractor: '', notes: '', prices: { 1: 20.1, 2: 0 } }] }
  expect(bestOffer(q)).toBe('pelna')
  expect(offerTotal(q, q.offers[1])).toEqual({ total: 2010, missing: [] })
})
