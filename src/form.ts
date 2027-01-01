// Logika formularza kosztu, bez wyglądu.
import { allocate, docTotals, gr, itemValue, parseMoney, zl } from './calc'
import type { Data, DocType, Kind, SaveDoc, SplitMode } from './types'

export interface DraftItem { id: string; description: string; amount: string; budget: string; offer: string; quantity: string; unit: string; vat: string; kind: Kind; category_id: string; stage_id: string; mode: SplitMode; rooms: { id: string; amount: string }[] } // id '' = cały dom
export interface DraftPay { id: string; amount: string; due: string; paid: string; note: string }
export interface Draft { id: string; expected: string | null; type: DocType; number: string; date: string; contractor: string; refund_of: string; notes: string; paidNow: boolean; items: DraftItem[]; payments: DraftPay[] }

const uid = () => crypto.randomUUID()
export const today = () => new Date().toLocaleDateString('sv')
const str = (g: number | null) => (g == null ? '' : String(zl(g)).replace('.', ','))
export const newItem = (room = '', like?: DraftItem): DraftItem => ({ id: uid(), description: '', amount: '', budget: '', offer: '', quantity: '', unit: '', vat: '', kind: like?.kind ?? 'material', category_id: like?.category_id ?? '', stage_id: like?.stage_id ?? '', mode: 'single', rooms: [{ id: room, amount: '' }] })
export const newPay = (): DraftPay => ({ id: uid(), amount: '', due: '', paid: '', note: '' })
export const newDraft = (room = ''): Draft => ({ id: uid(), expected: null, type: 'paragon', number: '', date: today(), contractor: '', refund_of: '', notes: '', paidNow: true, items: [newItem(room)], payments: [] })

export function toDraft(d: Data, id: string): Draft {
  const x = d.documents.find((v) => v.id === id)!, sign = x.type === 'zwrot' ? -1 : 1, t = docTotals(d).get(id)!
  const pays = d.payments.filter((p) => p.document_id === id)
  const paidNow = x.type !== 'plan' && pays.length === 1 && !!pays[0].paid_date && t.paid === t.value && pays[0].paid_date === x.doc_date && !pays[0].note
  return {
    id, expected: x.updated_at, type: x.type, number: x.number, date: x.doc_date, contractor: d.contractors.find((c) => c.id === x.contractor_id)?.name ?? '', refund_of: x.refund_of ?? '', notes: x.notes, paidNow,
    items: d.items.filter((i) => i.document_id === id).map((i) => ({
      id: i.id, description: i.description, amount: i.amount == null ? '' : str(gr(i.amount) * sign), budget: i.budget == null ? '' : str(gr(i.budget)), offer: i.offer == null ? '' : str(gr(i.offer)),
      quantity: i.quantity == null ? '' : String(i.quantity).replace('.', ','), unit: i.unit, vat: i.vat_rate == null ? '' : String(i.vat_rate), kind: i.kind, category_id: i.category_id ?? '', stage_id: i.stage_id ?? '', mode: i.split_mode,
      rooms: d.splits.filter((s) => s.item_id === i.id).map((s) => ({ id: s.room_id ?? '', amount: str(gr(s.amount) * sign) })),
    })),
    payments: pays.map((p) => ({ id: p.id, amount: str(gr(p.amount) * sign), due: p.due_date ?? '', paid: p.paid_date ?? '', note: p.note })),
  }
}

/** Kwota pozycji w groszach, zawsze dodatnia; null = brak, NaN = błąd. */
export const draftValue = (t: DocType, i: DraftItem) => (t === 'plan' ? parseMoney(i.offer) ?? parseMoney(i.budget) : parseMoney(i.amount))
export const draftTotal = (x: Draft) => x.items.reduce((a, i) => a + (draftValue(x.type, i) || 0), 0)

export function splitOf(d: Data, type: DocType, i: DraftItem): number[] {
  const v = draftValue(type, i) || 0
  if (i.mode === 'manual') return i.rooms.map((r) => parseMoney(r.amount) ?? 0)
  if (i.mode === 'area') return allocate(v, i.rooms.map((r) => d.rooms.find((x) => x.id === r.id)?.area_m2 ?? 0))
  return allocate(v, i.rooms.map(() => 1))
}

/** Zwraca gotowy wpis albo zdanie, co poprawić. */
export function toSave(d: Data, x: Draft, contractor_id: string | null): SaveDoc | string {
  const sign = x.type === 'zwrot' ? -1 : 1
  if (!x.date) return 'Podaj datę.'
  const items: SaveDoc['items'] = []
  for (const [n, i] of x.items.entries()) {
    const who = i.description.trim() ? `„${i.description.trim()}”` : `pozycja ${n + 1}`
    if (!i.description.trim()) return 'Wpisz, za co jest ten koszt.'
    const nums = [i.amount, i.budget, i.offer].map(parseMoney), v = draftValue(x.type, i)
    if (nums.some((a) => a != null && !(a >= 0))) return `Sprawdź kwotę: ${who}. Wpisz ją np. tak: 1234,56.`
    if (v == null) return `Wpisz kwotę: ${who}.`
    const q = i.quantity.trim() ? Number(i.quantity.replace(',', '.')) : null
    if (q != null && !(q > 0)) return `Sprawdź ilość: ${who}.`
    if (new Set(i.rooms.map((r) => r.id)).size < i.rooms.length) return `To samo pomieszczenie jest wybrane dwa razy: ${who}.`
    if (i.mode === 'area') { const r = i.rooms.find((r) => !d.rooms.find((y) => y.id === r.id)?.area_m2); if (r) return `Do podziału według m² brakuje metrażu: ${d.rooms.find((y) => y.id === r.id)?.name ?? 'Cały dom'}.` }
    const parts = splitOf(d, x.type, i), s = parts.reduce((a, b) => a + b, 0)
    if (!(s === v) || parts.some((p) => p < 0)) return `Podział na pomieszczenia musi dać ${str(v)} zł, a daje ${Number.isNaN(s) ? 'błędną kwotę' : str(s) + ' zł'}: ${who}.`
    const sg = (a: number | null, k = sign) => (a == null ? null : a ? zl(a * k) : 0)
    items.push({ id: i.id, sort: n, description: i.description.trim(), quantity: q, unit: i.unit.trim(), budget: sg(nums[1], 1), offer: sg(nums[2], 1), amount: x.type === 'plan' ? null : sg(nums[0]), vat_rate: i.vat ? Number(i.vat) : null, kind: i.kind, category_id: i.category_id || null, stage_id: i.stage_id || null, split_mode: i.rooms.length === 1 ? 'single' : i.mode, splits: i.rooms.map((r, k) => ({ room_id: r.id || null, amount: sg(parts[k])! })) })
  }
  const total = draftTotal(x), payments: SaveDoc['payments'] = []
  if (x.type !== 'plan') {
    if (x.paidNow) { if (total) payments.push({ id: x.payments[0]?.id ?? uid(), amount: zl(total * sign), due_date: null, paid_date: x.date, note: '' }) }
    else for (const p of x.payments) {
      const a = parseMoney(p.amount)
      if (!a || !(a > 0)) return 'Sprawdź kwoty płatności.'
      payments.push({ id: p.id, amount: zl(a * sign), due_date: p.due || null, paid_date: p.paid || null, note: p.note.trim() })
    }
  }
  return { id: x.id, type: x.type, number: x.number.trim(), doc_date: x.date, contractor_id, refund_of: x.type === 'zwrot' ? x.refund_of || null : null, notes: x.notes.trim(), items, payments }
}

/** Zmiana planu w zakup: kwota przechodzi z oferty albo budżetu. */
export const changeType = (x: Draft, type: DocType): Draft => ({
  ...x, type, paidNow: type === 'umowa' ? false : x.type === 'plan' || x.type === 'umowa' ? !x.payments.length : x.paidNow,
  items: x.type === 'plan' && type !== 'plan' ? x.items.map((i) => ({ ...i, amount: i.amount || i.offer || i.budget })) : type === 'plan' ? x.items.map((i) => ({ ...i, budget: i.budget || i.amount })) : x.items,
})

/** Ten sam dokument, z jedną płatnością oznaczoną jako zapłacona. */
export function markPaid(d: Data, docId: string, payId: string): SaveDoc {
  const x = d.documents.find((v) => v.id === docId)!
  const { created_at, created_by, updated_at, ...head } = x
  return { ...head,
    items: d.items.filter((i) => i.document_id === docId).map(({ document_id, ...i }) => ({ ...i, splits: d.splits.filter((s) => s.item_id === i.id).map(({ room_id, amount }) => ({ room_id, amount })) })),
    payments: d.payments.filter((p) => p.document_id === docId).map(({ document_id, ...p }) => (p.id === payId ? { ...p, paid_date: today() } : p)) }
}
export { itemValue }
