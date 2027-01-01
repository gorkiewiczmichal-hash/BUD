import writeExcelFile from 'write-excel-file/browser'
import { docTotals, groupRows, zl, type Row } from './calc'
import { DOC_TYPES, KINDS, STATUSES, type Data } from './types'

const today = () => new Date().toLocaleDateString('sv')
function save(blob: Blob, name: string) {
  if (self !== top) throw new Error('W podglądzie pobieranie plików nie działa. Zadziała w opublikowanej aplikacji.')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
export function sheets(d: Data, rows: Row[]) {
  const nm = (a: { id: string; name: string }[]) => { const m = new Map(a.map((x) => [x.id, x.name])); return (id: string | null, none = '') => (id && m.get(id)) || none }
  const room = nm(d.rooms), stage = nm(d.stages), cat = nm(d.categories), con = nm(d.contractors)
  const head = (h: string[]) => h.map((value) => ({ value, fontWeight: 'bold' as const }))
  const txt = (v: string) => ({ type: String, value: v }), num = (v: number) => ({ type: Number, value: zl(v), format: '#,##0.00' })
  const cols = (w: number[]) => w.map((width) => ({ width })), tot = docTotals(d), ids = new Set(rows.map((r) => r.doc.id))
  const payments = d.payments.filter((p) => ids.has(p.document_id)), docs = new Map(d.documents.map((x) => [x.id, x]))
  return [
    { sheet: 'Koszty', stickyRowsCount: 1, columns: cols([12, 10, 16, 24, 34, 20, 30, 20, 13, 22, 14]), data: [
      head(['Data', 'Rodzaj wpisu', 'Numer', 'Wykonawca lub sklep', 'Opis', 'Pomieszczenie', 'Etap', 'Kategoria', 'Rodzaj', 'Status', 'Kwota brutto']),
      ...rows.map((r) => [txt(r.doc.doc_date), txt(DOC_TYPES[r.doc.type]), txt(r.doc.number), txt(con(r.contractor)), txt(r.item.description), txt(room(r.room, 'Cały dom')), txt(stage(r.stage)), txt(cat(r.category)), txt(KINDS[r.kind]), txt(STATUSES[r.status]), num(r.value)])] },
    { sheet: 'Pomieszczenia', stickyRowsCount: 1, columns: cols([24, 16]), data: [head(['Pomieszczenie', 'Kwota brutto']), ...groupRows(rows, 'room').map((g) => [txt(room(g.key === '-' ? null : g.key, 'Cały dom')), num(g.value)])] },
    { sheet: 'Płatności', stickyRowsCount: 1, columns: cols([26, 18, 14, 12, 12, 26, 18]), data: [head(['Wykonawca lub sklep', 'Numer', 'Kwota', 'Termin', 'Zapłacono', 'Opis', 'Zostało w dokumencie']),
      ...payments.map((p) => { const x = docs.get(p.document_id)!; return [txt(con(x.contractor_id)), txt(x.number), num(Math.round(p.amount * 100)), txt(p.due_date ?? ''), txt(p.paid_date ?? ''), txt(p.note), num(tot.get(x.id)!.left)] })] },
  ]
}
export const exportExcel = async (d: Data, rows: Row[]) => save(await writeExcelFile(sheets(d, rows) as never).toBlob(), `koszty-${today()}.xlsx`)
export const exportBackup = (d: Data) => save(new Blob([JSON.stringify(d)], { type: 'application/json' }), `kopia-wykanczanie-${today()}.json`)
