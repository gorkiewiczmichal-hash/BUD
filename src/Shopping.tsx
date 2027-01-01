import { useState } from 'react'
import type { P } from './App'
import { errorText } from './api'
import { newItem, today } from './form'
import { addDays, needBy, orderBy } from './plan'
import { BUY, type Buy, type BuyStatus } from './types'
import { day, Dialog, Field, Plus } from './ui'

const NEXT: Record<BuyStatus, [BuyStatus, string] | null> = { do_kupienia: ['zamowione', 'Zamówione'], zamowione: ['dostarczone', 'Dostarczone'], dostarczone: null }

export function Shopping(p: P) {
  const { api, data, act } = p, now = today(), [edit, setEdit] = useState<Buy | null>(null), [busy, setBusy] = useState('')
  const key = (b: Buy) => (b.status === 'do_kupienia' ? orderBy(b, data.stages) : needBy(b, data.stages)) ?? '9'
  const text = (b: Buy): [string, boolean?] => {
    const n = needBy(b, data.stages), o = orderBy(b, data.stages)
    if (b.status === 'dostarczone') return ['na miejscu']
    if (!n || !o) return ['bez terminu, wybierz etap z datą albo wpisz datę']
    if (b.status === 'zamowione') return n < now ? [`miało być na ${day(n)}`, true] : [`potrzebne na ${day(n)}`]
    return o < now ? [`termin zamówienia minął ${day(o)}, potrzebne na ${day(n)}`, true] : [`zamów najpóźniej do ${day(o)}, potrzebne na ${day(n)}`, o <= addDays(now, 7)]
  }
  return <>
    <div className="row"><button className="primary" onClick={() => setEdit({ id: '', name: '', quantity: '', room_id: null, stage_id: null, need_by: null, lead_days: 14, status: 'do_kupienia', notes: '' })}><Plus /> Dodaj do listy</button></div>
    {!data.shopping.length && <p className="empty">Dopisz rzeczy, na które trzeba czekać, np. drzwi, kuchnię czy płytki. Aplikacja policzy, do kiedy je zamówić.</p>}
    {(Object.keys(BUY) as BuyStatus[]).map((st) => { const list = data.shopping.filter((b) => b.status === st).sort((a, b) => key(a).localeCompare(key(b)) || a.name.localeCompare(b.name, 'pl')); return !!list.length && <section key={st}><h2>{BUY[st]}</h2><ul className="entries">{list.map((b) => { const [t, bad] = text(b), nx = NEXT[st]; return <li key={b.id}>
      <button onClick={() => setEdit(b)}><span><b>{b.name}{b.quantity && `, ${b.quantity}`}</b><small className={bad ? 'over' : ''}>{t}</small><small>{data.rooms.find((r) => r.id === b.room_id)?.name ?? 'Cały dom'}</small></span></button>
      {nx && <button disabled={!!busy} onClick={async () => { setBusy(b.id); await act(() => api.upsert('shopping', { ...b, status: nx[0] })); setBusy('') }}>{nx[1]}</button>}</li> })}</ul></section> })}
    {edit && <BuyDialog key={edit.id} {...p} b={edit} onClose={() => setEdit(null)} />}
  </>
}

function BuyDialog({ api, data, reload, addCost, b, onClose }: P & { b: Buy; onClose: () => void }) {
  const [v, setV] = useState({ ...b, lead: String(b.lead_days) }), [err, setErr] = useState(''), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false)
  const lead = Number(v.lead || 0), cur = { ...v, lead_days: Number.isInteger(lead) && lead >= 0 ? lead : 0 }, o = orderBy(cur, data.stages), stage = data.stages.find((s) => s.id === v.stage_id)
  const run = async (f: () => Promise<void>, after?: () => void) => { setBusy(true); try { await f(); await reload(); onClose(); after?.() } catch (e) { setErr(errorText(e)); setBusy(false) } }
  const save = (after?: () => void) => {
    if (!v.name.trim()) return setErr('Wpisz, co trzeba kupić.')
    if (!(Number.isInteger(lead) && lead >= 0 && lead <= 1000)) return setErr('Czas dostawy podaj w pełnych dniach.')
    run(() => api.upsert('shopping', { id: b.id || crypto.randomUUID(), name: v.name.trim(), quantity: v.quantity.trim(), room_id: v.room_id, stage_id: v.stage_id, need_by: v.need_by, lead_days: lead, status: v.status, notes: v.notes }), after)
  }
  return <Dialog title={b.name || 'Nowy zakup'} onClose={onClose} foot={<>{b.id && <button className={ask ? 'danger' : 'quiet'} disabled={busy} onClick={() => (ask ? run(() => api.remove('shopping', b.id)) : setAsk(true))}>{ask ? 'Na pewno usuń' : 'Usuń'}</button>}<span className="grow" /><button className="primary" disabled={busy} onClick={() => save()}>Zapisz</button></>}>
    {err && <p className="error" role="alert">{err}</p>}
    <div className="grid"><Field label="Co kupić"><input id="b-name" value={v.name} autoFocus={!b.id} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
      <Field label="Ilość"><input id="b-q" value={v.quantity} placeholder="np. 7 szt." onChange={(e) => setV({ ...v, quantity: e.target.value })} /></Field>
      <Field label="Pomieszczenie"><select id="b-room" value={v.room_id ?? ''} onChange={(e) => setV({ ...v, room_id: e.target.value || null })}><option value="">Cały dom</option>{data.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      <Field label="Status"><select id="b-st" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as BuyStatus })}>{Object.entries(BUY).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field>
      <Field label="Potrzebne na etap"><select id="b-stage" value={v.stage_id ?? ''} onChange={(e) => setV({ ...v, stage_id: e.target.value || null })}><option value="">Nie wybrano</option>{data.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      <Field label="Albo na dzień"><input id="b-need" type="date" value={v.need_by ?? ''} onChange={(e) => setV({ ...v, need_by: e.target.value || null })} /></Field>
      <Field label="Czas dostawy, dni"><input id="b-lead" inputMode="numeric" value={v.lead} onChange={(e) => setV({ ...v, lead: e.target.value })} /></Field>
      <Field label="Notatki" wide><textarea id="b-notes" rows={3} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field></div>
    <p>{o ? <>Zamów najpóźniej do <strong>{day(o)}</strong>.</> : stage ? 'Ten etap nie ma jeszcze daty. Ustaw ją w harmonogramie albo wpisz dzień.' : 'Wybierz etap albo dzień, a termin zamówienia policzy się sam.'}</p>
    {b.id && <p><button type="button" disabled={busy} onClick={() => save(() => addCost({ items: [{ ...newItem(v.room_id ?? ''), description: v.name.trim(), stage_id: v.stage_id ?? '' }] }))}>Zapisz i dodaj koszt tego zakupu</button></p>}
  </Dialog>
}
