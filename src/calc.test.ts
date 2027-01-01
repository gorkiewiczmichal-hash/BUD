import { describe, expect, it } from 'vitest'
import { allocate, applyFilters, docTotals, groupRows, parseMoney, sum, summary, toRows, type Dim } from './calc'
import { demoData } from './demo'
import type { Data } from './types'

const base = (o: Partial<Data>): Data => ({ version: 2, settings: { id: 1, total_budget: 1000, reserve_pct: 10, last_download_at: null }, members: [], rooms: [], stages: [], categories: [], contractors: [], documents: [], items: [], splits: [], payments: [], shopping: [], quotes: [], defects: [], photo_categories: [], photos: [], ...o })
const doc = (id: string, type: any) => ({ id, type, number: '', doc_date: '2027-01-01', contractor_id: null, refund_of: null, notes: '', created_by: null, created_at: '', updated_at: '' })
const item = (id: string, document_id: string, o: any) => ({ id, document_id, sort: 0, description: id, quantity: null, unit: '', budget: null, offer: null, amount: null, vat_rate: null, kind: 'material' as const, category_id: null, stage_id: null, split_mode: 'single' as const, ...o })
const pay = (document_id: string, amount: number, paid = true) => ({ id: document_id + amount, document_id, amount, due_date: null, paid_date: paid ? '2027-01-01' : null, note: '' })

describe('kwoty', () => {
  it('czyta polski zapis', () => {
    expect(parseMoney('1 234,56 zł')).toBe(123456)
    expect(parseMoney('0,1')).toBe(10)
    expect(parseMoney('')).toBeNull()
    expect(parseMoney('12,345')).toBeNaN()
    expect(parseMoney('abc')).toBeNaN()
  })
  it('podział nie gubi groszy, także przy zwrotach i zerowych wagach', () => {
    expect(allocate(1000, [1, 1, 1])).toEqual([334, 333, 333])
    expect(allocate(-1000, [1, 1, 1])).toEqual([-334, -333, -333])
    expect(allocate(5, [0, 0])).toEqual([3, 2])
    for (const t of [1, 99, 100001]) expect(allocate(t, [3.7, 12.25, 0.4, 8]).reduce((a, b) => a + b)).toBe(t)
  })
})

describe('zakupy', () => {
  const d = base({
    documents: [doc('f', 'faktura'), doc('p', 'plan'), doc('z', 'zwrot')],
    items: [item('a', 'f', { amount: 100, budget: 80 }), item('b', 'f', { amount: 200 }), item('c', 'p', { budget: 50, offer: 60 }), item('r', 'z', { amount: -20 })],
    splits: [{ item_id: 'a', room_id: 'k', amount: 33.33 }, { item_id: 'a', room_id: null, amount: 66.67 }, { item_id: 'b', room_id: 'k', amount: 200 }, { item_id: 'c', room_id: 'k', amount: 60 }, { item_id: 'r', room_id: 'k', amount: -20 }],
    payments: [pay('f', 100), pay('f', 50, false), pay('z', -20)],
  })
  const rows = toRows(d)
  it('dzieli częściową wpłatę i liczy prognozę z oferty', () => {
    expect(summary(d, rows)).toEqual({ zaplacone: 8000, zamowione: 20000, plan: 6000, forecast: 34000, budget: 100000, reserve: 10000, free: 56000 })
    expect(docTotals(d).get('f')).toEqual({ value: 30000, paid: 10000, left: 20000 })
  })
  it('nadpłata zwiększa wydatki, ale nie tworzy ujemnego długu', () => {
    const o = base({ documents: [doc('f', 'faktura')], items: [item('a', 'f', { amount: 100 })], splits: [{ item_id: 'a', room_id: null, amount: 100 }], payments: [pay('f', 120)] })
    expect(toRows(o).map((r) => [r.status, r.value])).toEqual([['zaplacone', 12000]])
  })
  it('łączy filtry', () => {
    expect(sum(applyFilters(rows, { room: 'k', status: 'plan' }))).toBe(6000)
    expect(sum(applyFilters(rows, { room: '-' }))).toBe(6667)
  })
})

it('każde grupowanie danych przykładowych daje tę samą sumę', () => {
  const rows = toRows(demoData()), total = sum(rows)
  expect(total).toBeGreaterThan(0)
  for (const d of ['room', 'stage', 'category', 'kind', 'contractor', 'status'] as Dim[]) expect(groupRows(rows, d).reduce((a, g) => a + g.value, 0)).toBe(total)
})
