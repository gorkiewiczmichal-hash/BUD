// Przykładowe dane i zapis w pamięci: wersja pokazowa oraz testy.
import type { Api } from './api'
import { schedule } from './plan'
import type { Data, Doc, DocType, Kind, SaveDoc } from './types'

const STAGES = ['Projekt instalacji i układ pomieszczeń', 'Instalacje podtynkowe', 'Tynki', 'Izolacja podłóg i ogrzewanie', 'Wylewki', 'Poddasze i zabudowy g-k', 'Płytki i hydroizolacja', 'Malowanie', 'Podłogi', 'Drzwi wewnętrzne', 'Biały montaż, kuchnia, oświetlenie', 'Odbiór i formalności']
const CATS = ['Elektryka', 'Wod.-kan.', 'Ogrzewanie', 'Wentylacja', 'Tynki i gładzie', 'Wylewki i izolacje', 'Zabudowa g-k', 'Płytki', 'Podłogi', 'Malowanie', 'Drzwi', 'Armatura i ceramika', 'Kuchnia i AGD', 'Oświetlenie', 'Meble', 'Inne']
const SB: Record<number, number> = { 1: 62000, 2: 34000, 3: 48000, 4: 16000, 6: 45000, 8: 30000, 10: 60000 }

export function demoData(): Data {
  const d: Data = {
    version: 2, settings: { id: 1, total_budget: 360000, reserve_pct: 10, last_download_at: null },
    members: [{ user_id: 'u1', name: 'Ja' }, { user_id: 'u2', name: 'Żona' }],
    rooms: ([['salon', 'Salon', 0, 34, 42000], ['kuchnia', 'Kuchnia', 0, 14, 52000], ['hol', 'Hol', 0, 11, 9000], ['lazd', 'Łazienka dół', 0, 5, 19000], ['syp', 'Sypialnia', 1, 16, 14000], ['pok1', 'Pokój 1', 1, 13, 10000], ['pok2', 'Pokój 2', 1, 12, 10000], ['lazg', 'Łazienka góra', 1, 9, 36000]] as const)
      .map(([id, name, floor, area_m2, budget], sort) => ({ id, name, floor, area_m2, budget, sort, height_m: floor ? 2.6 : 2.75, notes: id === 'lazg' ? 'Odpływ liniowy przy oknie. Grzejnik drabinkowy na prawo od drzwi.' : '' })),
    stages: STAGES.map((name, i) => ({ id: 's' + i, name, sort: i + 1, budget: SB[i] ?? null, start_date: i < 2 ? ['2026-09-21', '2026-10-24'][i] : null, days: [14, 30, 12, 8, 3, 18, 21, 12, 8, 3, 21, 10][i], dry_days: i === 2 ? 14 : i === 4 ? 42 : 0, depends_on: i ? ['s' + (i - 1)] : [], done: i < 2 })),
    categories: CATS.map((name, i) => ({ id: 'c' + i, name, sort: i + 1, budget: null })),
    contractors: [
      { id: 'elek', name: 'Elektro-Wat', kind: 'wykonawca', phone: '555 010 101', notes: 'Gwarancja 3 lata na robociznę' },
      { id: 'tynk', name: 'Tynki Kowalik', kind: 'wykonawca', phone: '555 010 202', notes: '' },
      { id: 'hydr', name: 'Hydro-Term', kind: 'wykonawca', phone: '555 010 303', notes: '' },
      { id: 'mark', name: 'Market budowlany', kind: 'sklep', phone: '', notes: '' },
      { id: 'plyt', name: 'Salon płytek', kind: 'sklep', phone: '555 010 404', notes: '' }],
    documents: [], items: [], splits: [], payments: [], photos: [],
    photo_categories: ['Instalacja elektryczna', 'Hydraulika', 'Gaz', 'Rekuperacja'].map((name, i) => ({ id: 'p' + i, name, sort: i + 1 })),
    shopping: [
      { id: 'b1', name: 'Drzwi wewnętrzne', quantity: '7 szt.', room_id: null, stage_id: 's9', need_by: null, lead_days: 56, status: 'do_kupienia', notes: 'Wymiary po podłogach' },
      { id: 'b2', name: 'Odpływ liniowy', quantity: '1 szt.', room_id: 'lazg', stage_id: 's4', need_by: null, lead_days: 14, status: 'zamowione', notes: '' },
      { id: 'b3', name: 'Styropian podłogowy', quantity: '110 m²', room_id: null, stage_id: 's3', need_by: null, lead_days: 21, status: 'do_kupienia', notes: '' },
      { id: 'b4', name: 'Panele', quantity: '78 m²', room_id: null, stage_id: 's8', need_by: null, lead_days: 21, status: 'do_kupienia', notes: '' }],
    quotes: [{ id: 'q1', name: 'Płytkarz, obie łazienki', chosen: null, created_at: '2026-12-28', updated_at: '2026-12-28', lines: [{ id: 'l1', name: 'Układanie gresu' }, { id: 'l2', name: 'Układanie glazury' }, { id: 'l3', name: 'Hydroizolacja' }],
      offers: [{ id: 'o1', contractor: 'Glazura Plus', prices: { l1: 5200, l2: 7800, l3: 1900 }, notes: 'Termin od kwietnia' }, { id: 'o2', contractor: 'Płytki Marek', prices: { l1: 4900, l2: 7100, l3: null }, notes: 'Hydroizolacja poza ofertą' }, { id: 'o3', contractor: 'Art-Kafel', prices: { l1: 5400, l2: 7200, l3: 1700 }, notes: '' }] }],
    defects: [
      { id: 'u1', description: 'Krzywy narożnik przy oknie', room_id: 'salon', contractor_id: 'tynk', due_date: '2027-01-07', status: 'otwarta', created_at: '2026-12-22' },
      { id: 'u2', description: 'Puszka zatynkowana', room_id: 'pok1', contractor_id: 'tynk', due_date: null, status: 'poprawiona', created_at: '2026-12-22' }],
  }
  d.stages = schedule(d.stages, '2026-12-07')
  let n = 0
  const add = (type: DocType, date: string, contractor: string | null, number: string,
    items: [string, number, Kind, number, number, Record<string, number>][], pays: [number, string | null, string | null, string?][]) => {
    const id = 'd' + ++n
    d.documents.push({ id, type, number, doc_date: date, contractor_id: contractor, refund_of: null, notes: '', created_by: n % 3 ? 'u1' : 'u2', created_at: date, updated_at: date })
    items.forEach(([description, amount, kind, cat, stage, split], i) => {
      const iid = id + 'i' + i, plan = type === 'plan'
      d.items.push({ id: iid, document_id: id, sort: i, description, quantity: null, unit: '', budget: plan ? amount : null, offer: null, amount: plan ? null : amount, vat_rate: null, kind, category_id: 'c' + cat, stage_id: 's' + stage, split_mode: Object.keys(split).length > 1 ? 'manual' : 'single' })
      for (const [r, a] of Object.entries(split)) d.splits.push({ item_id: iid, room_id: r === 'dom' ? null : r, amount: a })
    })
    pays.forEach(([amount, due_date, paid_date, note], i) => d.payments.push({ id: id + 'p' + i, document_id: id, amount, due_date, paid_date, note: note ?? '' }))
  }
  add('plan', '2026-12-20', null, '', [['Drzwi wewnętrzne, 7 sztuk', 14700, 'material', 10, 9, { dom: 14700 }], ['Panele i podkład', 16800, 'material', 8, 8, { salon: 8200, syp: 3400, pok1: 2700, pok2: 2500 }]], [])
  add('plan', '2026-12-18', null, '', [['Meble kuchenne z montażem', 38000, 'material', 12, 10, { kuchnia: 38000 }], ['Sprzęt AGD', 14500, 'material', 12, 10, { kuchnia: 14500 }]], [])
  add('faktura', '2026-12-15', 'plyt', 'FV 812/12', [['Gres 60×60', 7420, 'material', 7, 6, { lazg: 4120, kuchnia: 3300 }], ['Glazura', 3980, 'material', 7, 6, { lazg: 2530, lazd: 1450 }], ['Klej i fuga', 1160, 'material', 7, 6, { lazg: 620, lazd: 240, kuchnia: 300 }]], [[12560, '2026-12-15', '2026-12-15']])
  add('umowa', '2026-12-01', 'hydr', 'Umowa 14/2026', [['Ogrzewanie podłogowe', 27500, 'robocizna', 2, 3, { dom: 27500 }], ['Podejścia wod.-kan.', 9800, 'robocizna', 1, 1, { lazg: 4300, lazd: 2900, kuchnia: 2600 }]], [[12000, '2026-12-01', '2026-12-01', 'Zaliczka'], [15000, '2027-01-15', null, 'Po próbie ciśnieniowej'], [10300, '2027-02-10', null, 'Końcowa']])
  add('zwrot', '2026-11-28', 'mark', 'KOR 77', [['Zwrot nadmiaru peszli', -214.5, 'material', 0, 1, { dom: -214.5 }]], [[-214.5, null, '2026-11-28']])
  add('umowa', '2026-11-20', 'tynk', '', [['Tynki gipsowe z materiałem', 31900, 'robocizna', 4, 2, { dom: 31900 }]], [[8000, '2026-11-20', '2026-11-20', 'Zaliczka'], [23900, '2027-01-08', null, 'Po odbiorze']])
  add('umowa', '2026-10-25', 'elek', 'Umowa 3', [['Instalacja elektryczna, robocizna', 24600, 'robocizna', 0, 1, { dom: 24600 }]], [[10000, null, '2026-10-25', 'Zaliczka'], [14600, null, '2026-11-18', 'Końcowa']])
  add('paragon', '2026-10-24', 'mark', '', [['Przewody i puszki', 6843.2, 'material', 0, 1, { dom: 6843.2 }], ['Otwornica', 189, 'narzedzia', 15, 1, { dom: 189 }]], [[7032.2, null, '2026-10-24']])
  return d
}

export function demoApi(): Api {
  const d = demoData(), urls = new Map<string, string>()
  const drop = (id: string) => {
    const items = d.items.filter((i) => i.document_id === id).map((i) => i.id)
    d.splits = d.splits.filter((s) => !items.includes(s.item_id))
    d.items = d.items.filter((i) => i.document_id !== id)
    d.payments = d.payments.filter((p) => p.document_id !== id)
  }
  return {
    demo: true,
    load: async () => { for (const t of ['rooms', 'stages', 'categories', 'photo_categories'] as const) (d[t] as { sort: number }[]).sort((a, b) => a.sort - b.sort); return structuredClone(d) },
    async saveDoc(s: SaveDoc) {
      const old = d.documents.find((x) => x.id === s.id), { items, payments, ...head } = s
      const now = new Date().toISOString()
      const row: Doc = { ...head, created_by: old?.created_by ?? 'u1', created_at: old?.created_at ?? now, updated_at: now }
      drop(s.id)
      d.documents = [row, ...d.documents.filter((x) => x.id !== s.id)].sort((a, b) => b.doc_date.localeCompare(a.doc_date))
      for (const { splits, ...i } of items) { d.items.push({ ...i, document_id: s.id }); for (const x of splits) d.splits.push({ ...x, item_id: i.id }) }
      for (const p of payments) d.payments.push({ ...p, document_id: s.id })
    },
    async removeDoc(id) { drop(id); d.photos = d.photos.filter((p) => p.document_id !== id); d.documents = d.documents.filter((x) => x.id !== id) },
    async upsert(t, row) { const a = d[t] as { id: string }[], i = a.findIndex((x) => x.id === row.id); if (i < 0) a.push(row as never); else a[i] = { ...a[i], ...row } as never },
    async remove(t, id) {
      const used = t === 'rooms' ? [...d.splits, ...d.shopping, ...d.defects, ...d.photos].some((s) => s.room_id === id) : t === 'photo_categories' ? d.photos.some((p) => p.category_id === id) : t === 'shopping' || t === 'quotes' || t === 'defects' ? false : t === 'contractors' ? d.documents.some((x) => x.contractor_id === id) : d.items.some((i) => (t === 'stages' ? i.stage_id : i.category_id) === id)
      if (used) throw Object.assign(new Error('fk'), { code: '23503' })
      d[t] = (d[t] as { id: string }[]).filter((x) => x.id !== id) as never
    },
    async mergeCategory(from, to) { for (const i of d.items) if (i.category_id === from) i.category_id = to; d.categories = d.categories.filter((c) => c.id !== from) },
    async saveSettings(p) { Object.assign(d.settings, p) },
    async removeDefect(id) { d.defects = d.defects.filter((x) => x.id !== id); d.photos = d.photos.filter((p) => p.defect_id !== id) },
    async saveQuote(q, isNew) { const now = new Date().toISOString(), row = { ...q, updated_at: now }; d.quotes = isNew ? [{ ...row, created_at: now }, ...d.quotes] : d.quotes.map((x) => (x.id === q.id ? row : x)) },
    async addPhoto(owner, blob) { const id = crypto.randomUUID(); urls.set(id, URL.createObjectURL(blob)); d.photos.push({ id, document_id: null, defect_id: null, room_id: null, stage_id: null, wall: '', caption: '', category_id: null, folder: null, ...owner, public_id: id, created_at: new Date().toISOString() }) },
    async updatePhoto(id, o) { d.photos = d.photos.map((p) => (p.id === id ? { ...p, ...o } : p)) },
    async placePhotos() {},
    async photoUrls(ids) { return Object.fromEntries(ids.map((i) => [i, { thumb: urls.get(i)!, full: urls.get(i)! }])) },
    async removePhoto(id) { d.photos = d.photos.filter((p) => p.id !== id) },
  }
}
