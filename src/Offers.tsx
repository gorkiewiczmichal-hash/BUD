import { useState } from 'react'
import type { P } from './App'
import { errorText } from './api'
import { gr, parseMoney, zl } from './calc'
import { newItem } from './form'
import { bestOffer, offerTotal } from './plan'
import type { Quote } from './types'
import { Dialog, Field, money, money0, Plus, X } from './ui'

const cash = (g: number) => (g % 100 ? money(g) : money0(g))
const uid = () => crypto.randomUUID()
export function Offers(p: P) {
  const { data } = p, [edit, setEdit] = useState<{ q: Quote; isNew: boolean } | null>(null)
  const blank = (): Quote => ({ id: uid(), name: '', lines: [{ id: uid(), name: '' }], offers: [{ id: uid(), contractor: '', prices: {}, notes: '' }, { id: uid(), contractor: '', prices: {}, notes: '' }], chosen: null, created_at: '', updated_at: '' })
  const accept = (q: Quote) => { const o = q.offers.find((x) => x.id === q.chosen)!; p.addCost({ type: 'umowa', paidNow: false, contractor: o.contractor, items: q.lines.filter((l) => o.prices[l.id] != null).map((l) => ({ ...newItem(), description: l.name, kind: 'robocizna', amount: String(o.prices[l.id]).replace('.', ',') })) }) }
  return <>
    <div className="row"><button className="primary" onClick={() => setEdit({ q: blank(), isNew: true })}><Plus /> Nowe porównanie</button></div>
    {!data.quotes.length && <p className="empty">Wypisz zakres prac i wpisz ceny od kilku wykonawców. Zobaczysz, która oferta jest najtańsza i czego w niej brakuje.</p>}
    {data.quotes.map((q) => { const best = bestOffer(q), chosen = q.offers.find((o) => o.id === q.chosen); return <section key={q.id}><h2>{q.name}</h2>
      <div className="scroll"><table><thead><tr><th>Zakres</th>{q.offers.map((o) => <th key={o.id}>{o.contractor}{o.id === q.chosen && <small>wybrana</small>}</th>)}</tr></thead>
        <tbody>{q.lines.map((l) => <tr key={l.id}><th>{l.name}</th>{q.offers.map((o) => <td key={o.id}>{o.prices[l.id] == null ? <span className="over">brak</span> : cash(gr(o.prices[l.id]))}</td>)}</tr>)}</tbody>
        <tfoot><tr><th>Razem</th>{q.offers.map((o) => { const t = offerTotal(q, o); return <td key={o.id}><strong>{cash(t.total)}</strong><small className={t.missing.length ? 'over' : ''}>{t.missing.length ? 'niepełna' : o.id === best ? 'najtańsza pełna' : ''}</small></td> })}</tr>
          {q.offers.some((o) => o.notes) && <tr><th>Uwagi</th>{q.offers.map((o) => <td key={o.id}><small>{o.notes}</small></td>)}</tr>}</tfoot></table></div>
      <div className="row"><button onClick={() => setEdit({ q, isNew: false })}>Edytuj</button>{chosen && <button onClick={() => accept(q)}>Utwórz umowę: {chosen.contractor}</button>}</div></section> })}
    {edit && <QuoteDialog key={edit.q.id} {...p} {...edit} onClose={() => setEdit(null)} />}
  </>
}

function QuoteDialog({ api, data, reload, q, isNew, onClose }: P & { q: Quote; isNew: boolean; onClose: () => void }) {
  const [v, setV] = useState({ ...q, offers: q.offers.map((o) => ({ ...o, prices: Object.fromEntries(Object.entries(o.prices).map(([k, x]) => [k, x == null ? '' : String(x).replace('.', ',')])) as Record<string, string> })) })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false)
  const offer = (id: string, f: object) => setV({ ...v, offers: v.offers.map((o) => (o.id === id ? { ...o, ...f } : o)) })
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); await reload(); onClose() } catch (e) { setErr(errorText(e)); setBusy(false) } }
  const save = () => {
    const lines = v.lines.map((l) => ({ ...l, name: l.name.trim() })).filter((l) => l.name), offers = v.offers.filter((o) => o.contractor.trim())
    if (!v.name.trim()) return setErr('Wpisz, czego dotyczy porównanie.')
    if (!lines.length) return setErr('Dodaj co najmniej jedną pozycję zakresu.')
    if (v.offers.some((o) => !o.contractor.trim() && Object.values(o.prices).some(Boolean))) return setErr('Wpisz nazwę wykonawcy przy każdej ofercie z cenami.')
    if (v.lines.some((l) => !l.name.trim() && v.offers.some((o) => o.prices[l.id]))) return setErr('Nazwij każdą pozycję, która ma ceny.')
    const out = offers.map((o) => ({ id: o.id, contractor: o.contractor.trim(), notes: o.notes.trim(), prices: Object.fromEntries(lines.map((l) => { const m = parseMoney(o.prices[l.id] ?? ''); return [l.id, m == null ? null : zl(m)] })) }))
    if (out.some((o) => Object.values(o.prices).some((x) => x != null && !(x >= 0)))) return setErr('Sprawdź ceny. Wpisz je np. tak: 1234,56.')
    run(() => api.saveQuote({ ...q, name: v.name.trim(), lines, offers: out, chosen: out.some((o) => o.id === v.chosen) ? v.chosen : null }, isNew))
  }
  return <Dialog title={isNew ? 'Nowe porównanie' : 'Edycja porównania'} onClose={onClose} foot={<>{!isNew && <button className={ask ? 'danger' : 'quiet'} disabled={busy} onClick={() => (ask ? run(() => api.remove('quotes', q.id)) : setAsk(true))}>{ask ? 'Na pewno usuń' : 'Usuń'}</button>}<span className="grow" /><button className="primary" disabled={busy} onClick={save}>Zapisz</button></>}>
    {err && <p className="error" role="alert">{err}</p>}
    <Field label="Czego dotyczy"><input id="q-name" value={v.name} placeholder="np. Tynki w całym domu" onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
    <h2>Zakres prac</h2>
    {v.lines.map((l, n) => <div className="names" key={l.id}><input className="grow" aria-label={`Pozycja zakresu ${n + 1}`} value={l.name} onChange={(e) => setV({ ...v, lines: v.lines.map((x) => (x.id === l.id ? { ...x, name: e.target.value } : x)) })} /><button className="icon" aria-label={`Usuń pozycję ${n + 1}`} onClick={() => setV({ ...v, lines: v.lines.filter((x) => x.id !== l.id) })}><X /></button></div>)}
    <button onClick={() => setV({ ...v, lines: [...v.lines, { id: uid(), name: '' }] })}><Plus /> Pozycja</button>
    <h2>Oferty</h2><datalist id="q-cons">{data.contractors.map((c) => <option key={c.id} value={c.name} />)}</datalist>
    {v.offers.map((o, n) => <div className="split" key={o.id}><div className="names"><input className="grow" list="q-cons" aria-label={`Wykonawca ${n + 1}`} placeholder="Wykonawca" value={o.contractor} onChange={(e) => offer(o.id, { contractor: e.target.value })} /><button className="icon" aria-label={`Usuń ofertę ${n + 1}`} onClick={() => setV({ ...v, offers: v.offers.filter((x) => x.id !== o.id) })}><X /></button></div>
      {v.lines.map((l, k) => <label className="price" key={l.id}><span>{l.name || `Pozycja ${k + 1}`}</span><input inputMode="decimal" placeholder="brak" value={o.prices[l.id] ?? ''} onChange={(e) => offer(o.id, { prices: { ...o.prices, [l.id]: e.target.value } })} /></label>)}
      <p>Razem: <strong>{money(v.lines.reduce((a, l) => a + (parseMoney(o.prices[l.id] ?? '') || 0), 0))}</strong></p>
      <Field label="Uwagi"><input value={o.notes} onChange={(e) => offer(o.id, { notes: e.target.value })} /></Field>
      <label className="check"><input type="checkbox" checked={v.chosen === o.id} onChange={(e) => setV({ ...v, chosen: e.target.checked ? o.id : null })} /> Wybieram tę ofertę</label></div>)}
    <div className="row"><button onClick={() => setV({ ...v, offers: [...v.offers, { id: uid(), contractor: '', prices: {}, notes: '' }] })}><Plus /> Kolejna oferta</button></div>
  </Dialog>
}
