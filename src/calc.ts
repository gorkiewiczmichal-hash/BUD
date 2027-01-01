// Wszystkie obliczenia w groszach (liczby całkowite), żeby sumy zawsze się zgadzały.
import type { Data, Doc, DocType, Item, Kind, Status } from './types'

export const gr = (zl: number | null | undefined) => Math.round((zl ?? 0) * 100)
export const zl = (grosze: number) => grosze / 100

/** "1 234,56" -> 123456; puste -> null; niepoprawne -> NaN */
export function parseMoney(s: string): number | null {
  const t = s.replace(/[\s\u00a0\u202f]|zł/g, '').replace(',', '.')
  if (!t) return null
  return /^-?\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : NaN
}

/** Dzieli kwotę według wag tak, że suma części jest dokładnie równa kwocie. */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  if (!weights.length) return []
  const w = sum > 0 ? weights : weights.map(() => 1)
  const s = sum > 0 ? sum : weights.length
  const sign = total < 0 ? -1 : 1, abs = Math.abs(total)
  const raw = w.map((x) => (abs * x) / s)
  const out = raw.map(Math.floor)
  let left = abs - out.reduce((a, b) => a + b, 0)
  const order = raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (let k = 0; left > 0; k++, left--) out[order[k % order.length][1]]++
  return out.map((x) => (x ? x * sign : 0))
}

export const itemValue = (type: DocType, i: Pick<Item, 'amount' | 'offer' | 'budget'>) =>
  type === 'plan' ? gr(i.offer ?? i.budget) : gr(i.amount)

export interface Row {
  doc: Doc; item: Item; room: string | null; status: Status; value: number
  stage: string | null; category: string | null; kind: Kind; contractor: string | null
}

export interface DocTotals { value: number; paid: number; left: number }
export function docTotals(d: Data): Map<string, DocTotals> {
  const m = new Map<string, DocTotals>(d.documents.map((x) => [x.id, { value: 0, paid: 0, left: 0 }]))
  const types = new Map(d.documents.map((x) => [x.id, x.type]))
  for (const i of d.items) { const t = m.get(i.document_id); if (t) t.value += itemValue(types.get(i.document_id)!, i) }
  for (const p of d.payments) { const t = m.get(p.document_id); if (t && p.paid_date) t.paid += gr(p.amount) }
  for (const t of m.values()) t.left = Math.abs(t.paid) >= Math.abs(t.value) ? 0 : t.value - t.paid
  return m
}

/**
 * Rozkłada zakupy na najmniejsze części: pozycja × pomieszczenie × status.
 * Zakup opłacony częściowo daje część „zapłacone” i część „zamówione”,
 * więc każde grupowanie i filtr sumuje się do tej samej kwoty.
 */
export function toRows(d: Data): Row[] {
  const totals = docTotals(d), items = new Map<string, Item[]>(), splits = new Map<string, { room_id: string | null; amount: number }[]>()
  for (const i of d.items) items.set(i.document_id, [...(items.get(i.document_id) ?? []), i])
  for (const s of d.splits) splits.set(s.item_id, [...(splits.get(s.item_id) ?? []), s])
  const rows: Row[] = []
  for (const doc of d.documents) {
    const parts = (items.get(doc.id) ?? []).flatMap((item) => (splits.get(item.id) ?? []).map((s) => ({ item, room: s.room_id, value: gr(s.amount) })))
    const t = totals.get(doc.id)!, w = parts.map((p) => Math.abs(p.value))
    const paid = allocate(t.paid, w)
    const full = Math.abs(t.paid) >= Math.abs(t.value)
    parts.forEach(({ item, room, value }, k) => {
      const push = (status: Status, v: number) => rows.push({ doc, item, room, status, value: v, stage: item.stage_id, category: item.category_id, kind: item.kind, contractor: doc.contractor_id })
      if (doc.type === 'plan') return push('plan', value)
      if (paid[k] || (full && !value)) push('zaplacone', paid[k])
      if (!full && value - paid[k]) push('zamowione', value - paid[k])
    })
  }
  return rows
}

export const sum = (rows: { value: number }[]) => rows.reduce((a, r) => a + r.value, 0)
export const byStatus = (rows: Row[]) => {
  const o: Record<Status, number> = { zaplacone: 0, zamowione: 0, plan: 0 }
  for (const r of rows) o[r.status] += r.value
  return o
}

export type Dim = 'room' | 'stage' | 'category' | 'kind' | 'contractor' | 'status'
export type Filters = Partial<Record<Dim, string>> // '' / brak = wszystko, '-' = bez przypisania
export const keyOf = (r: Row, d: Dim) => r[d] ?? '-'
export const applyFilters = (rows: Row[], f: Filters, q = '') => {
  const s = q.trim().toLocaleLowerCase('pl')
  return rows.filter((r) => (Object.keys(f) as Dim[]).every((d) => !f[d] || keyOf(r, d) === f[d]) &&
    (!s || `${r.item.description} ${r.doc.number} ${r.doc.notes}`.toLocaleLowerCase('pl').includes(s)))
}
export function groupRows(rows: Row[], d: Dim) {
  const m = new Map<string, Row[]>()
  for (const r of rows) { const k = keyOf(r, d); const g = m.get(k); g ? g.push(r) : m.set(k, [r]) }
  return [...m].map(([key, rows]) => ({ key, rows, value: sum(rows) })).sort((a, b) => b.value - a.value)
}

export function summary(d: Data, rows: Row[]) {
  const s = byStatus(rows), forecast = s.zaplacone + s.zamowione + s.plan
  const budget = d.settings.total_budget == null ? null : gr(d.settings.total_budget)
  const reserve = budget == null ? 0 : Math.round((budget * d.settings.reserve_pct) / 100)
  return { ...s, forecast, budget, reserve, free: budget == null ? null : budget - reserve - forecast }
}
export const nextSort = (a: { sort: number }[]) => Math.max(0, ...a.map((x) => x.sort)) + 1
